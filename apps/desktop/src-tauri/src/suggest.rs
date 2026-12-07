//! Note suggestions from the downloaded model (src/model.rs), run inside the app with
//! llama.cpp: no local server, no network. The model is loaded only when the page asks
//! for a suggestion and freed after a few idle minutes. Prompts and replies hold note
//! text, so nothing here logs them, not even in errors.

use crate::model::{self, GEMMA};
use serde::Serialize;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Manager, Runtime, State};

/// Memory that must be free before loading: the bench peaked at 3.4 GB.
pub const MEMORY_NEEDED: u64 = 3_500 * 1024 * 1024;
/// The model is freed after this long without a request.
pub const IDLE_UNLOAD: Duration = Duration::from_secs(5 * 60);
/// A suggestion finishes a sentence, so it never needs more than this.
pub const MAX_TOKENS: usize = 40;
const CONTEXT_TOKENS: u32 = 4096;

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum SuggestError {
    /// Turn suggestions on only after the model has downloaded.
    NotDownloaded,
    /// Not enough free memory to load the model right now; try again later.
    LowMemory,
    /// The model wouldn't load or run (a damaged file, a crash in llama.cpp).
    Failed,
}

/// Something that finishes a prompt. The real one is llama.cpp; tests use a fake.
pub trait Engine: Send {
    /// Generates up to `max_tokens`, stopping early when `keep_going` says to.
    fn complete(
        &mut self,
        prompt: &str,
        max_tokens: usize,
        keep_going: &dyn Fn() -> bool,
    ) -> Result<String, SuggestError>;
}

pub type Loader = dyn Fn(&Path) -> Result<Box<dyn Engine>, SuggestError> + Send + Sync;

/// The loaded model (if any) and the request it is working on.
pub struct Suggester {
    engine: Mutex<Option<Box<dyn Engine>>>,
    /// The newest request's id. A running request stops once this changes.
    current: AtomicU64,
    last_used: Mutex<Instant>,
    loader: Box<Loader>,
}

impl Suggester {
    pub fn new(loader: Box<Loader>) -> Self {
        Self {
            engine: Mutex::new(None),
            current: AtomicU64::new(0),
            last_used: Mutex::new(Instant::now()),
            loader,
        }
    }

    fn touch(&self) {
        if let Ok(mut last) = self.last_used.lock() {
            *last = Instant::now();
        }
    }

    #[cfg(test)]
    pub fn is_loaded(&self) -> bool {
        self.engine.lock().map(|e| e.is_some()).unwrap_or(false)
    }

    /// Loads the model at `path` unless it's loaded already. Blocks while loading.
    pub fn load(&self, path: &Path, free_memory: u64) -> Result<(), SuggestError> {
        let mut engine = self.engine.lock().map_err(|_| SuggestError::Failed)?;
        self.touch();
        if engine.is_some() {
            return Ok(());
        }
        if !path.is_file() {
            return Err(SuggestError::NotDownloaded);
        }
        if free_memory < MEMORY_NEEDED {
            return Err(SuggestError::LowMemory);
        }
        *engine = Some((self.loader)(path)?);
        Ok(())
    }

    /// Finishes `prompt` for request `id`, loading the model first if needed. Returns
    /// None when a newer request or a cancel took over. Blocks while it runs.
    pub fn suggest(
        &self,
        path: &Path,
        free_memory: u64,
        prompt: &str,
        id: u64,
    ) -> Result<Option<String>, SuggestError> {
        // Claim the slot first, so the request now running stops and frees the lock.
        self.current.store(id, Ordering::SeqCst);
        self.load(path, free_memory)?;
        let mut engine = self.engine.lock().map_err(|_| SuggestError::Failed)?;
        let keep_going = || self.current.load(Ordering::SeqCst) == id;
        if !keep_going() {
            return Ok(None);
        }
        let Some(engine) = engine.as_mut() else {
            return Err(SuggestError::Failed);
        };
        let result = engine.complete(prompt, MAX_TOKENS, &keep_going);
        self.touch();
        match result {
            Ok(text) if keep_going() => Ok(Some(text)),
            Ok(_) => Ok(None),
            Err(error) => Err(error),
        }
    }

    /// Stops request `id` if it's still the newest.
    pub fn cancel(&self, id: u64) {
        let _ = self
            .current
            .compare_exchange(id, 0, Ordering::SeqCst, Ordering::SeqCst);
    }

    /// Frees the model if it has been idle for `idle` and nothing is running.
    pub fn unload_if_idle(&self, idle: Duration) -> bool {
        let quiet = self
            .last_used
            .lock()
            .map(|last| last.elapsed() >= idle)
            .unwrap_or(false);
        if !quiet {
            return false;
        }
        // try_lock: a running request holds the lock, so it is never unloaded mid-way.
        match self.engine.try_lock() {
            Ok(mut engine) if engine.is_some() => {
                *engine = None;
                true
            }
            _ => false,
        }
    }
}

/// The real engine: Gemma through llama.cpp, on the GPU where there is one.
mod llama {
    use super::{CONTEXT_TOKENS, Engine, SuggestError};
    use llama_cpp_2::context::params::LlamaContextParams;
    use llama_cpp_2::llama_backend::LlamaBackend;
    use llama_cpp_2::llama_batch::LlamaBatch;
    use llama_cpp_2::model::LlamaModel;
    use llama_cpp_2::model::params::LlamaModelParams;
    use llama_cpp_2::sampling::LlamaSampler;
    use std::num::NonZeroU32;
    use std::path::Path;
    use std::sync::OnceLock;

    /// llama.cpp can be set up once per process.
    fn backend() -> Result<&'static LlamaBackend, SuggestError> {
        static BACKEND: OnceLock<Option<LlamaBackend>> = OnceLock::new();
        BACKEND
            .get_or_init(|| {
                let mut backend = LlamaBackend::init().ok()?;
                // llama.cpp's own logging is off: it can echo the prompt.
                backend.void_logs();
                Some(backend)
            })
            .as_ref()
            .ok_or(SuggestError::Failed)
    }

    /// Any llama.cpp error, without its text (which can quote the prompt).
    fn failed<E>(_: E) -> SuggestError {
        SuggestError::Failed
    }

    pub struct LlamaEngine {
        model: LlamaModel,
    }

    pub fn load(path: &Path) -> Result<Box<dyn Engine>, SuggestError> {
        // All layers on the GPU (Metal on Macs); llama.cpp caps it at the model's size.
        let params = LlamaModelParams::default().with_n_gpu_layers(1000);
        let model = LlamaModel::load_from_file(backend()?, path, &params)
            .map_err(|_| SuggestError::Failed)?;
        Ok(Box::new(LlamaEngine { model }))
    }

    impl Engine for LlamaEngine {
        fn complete(
            &mut self,
            prompt: &str,
            max_tokens: usize,
            keep_going: &dyn Fn() -> bool,
        ) -> Result<String, SuggestError> {
            let model = &self.model;
            // A fresh context per request: building one is quick next to the model load,
            // and it keeps no earlier note in memory.
            let params = LlamaContextParams::default()
                .with_n_ctx(NonZeroU32::new(CONTEXT_TOKENS))
                .with_n_batch(CONTEXT_TOKENS);
            let mut context = model.new_context(backend()?, params).map_err(failed)?;
            let vocab = model.vocab();
            // Gemma 4's turn format with thinking off. llama.cpp's built-in template
            // engine doesn't know Gemma 4's template, so it's written out here. The note
            // text is tokenized as plain text, so it can't open or close a turn.
            let mut tokens = vocab.tokenize(b"<|turn>user\n", true, true);
            tokens.extend(vocab.tokenize(prompt.as_bytes(), false, false));
            tokens.extend(vocab.tokenize(b"<turn|>\n<|turn>model\n", false, true));
            if tokens.is_empty() || tokens.len() + max_tokens > CONTEXT_TOKENS as usize {
                return Err(SuggestError::Failed);
            }
            let mut batch = LlamaBatch::new(CONTEXT_TOKENS as usize, 1);
            let last = tokens.len() - 1;
            for (index, token) in tokens.iter().enumerate() {
                batch
                    .add(*token, index as i32, &[0], index == last)
                    .map_err(failed)?;
            }
            context.decode(&mut batch).map_err(failed)?;
            let mut sampler = LlamaSampler::greedy();
            let mut bytes = Vec::new();
            let start = tokens.len() as i32;
            for position in (start..).take(max_tokens) {
                if !keep_going() {
                    break;
                }
                let token = sampler.sample(&context, batch.n_tokens() - 1);
                sampler.accept(token);
                if vocab.is_eog(token) {
                    break;
                }
                let piece = vocab.token_to_piece(token, false, None);
                bytes.extend_from_slice(&piece);
                let so_far = String::from_utf8_lossy(&bytes);
                let trimmed = so_far.trim_start();
                // One sentence is all the page shows.
                if trimmed.contains('\n') || trimmed.trim_end().ends_with(['.', '!', '?']) {
                    break;
                }
                batch.clear();
                batch.add(token, position, &[0], true).map_err(failed)?;
                context.decode(&mut batch).map_err(failed)?;
            }
            Ok(String::from_utf8_lossy(&bytes).into_owned())
        }
    }
}

pub type SuggestState = Arc<Suggester>;

/// The suggester the app uses, with llama.cpp behind it.
pub fn state() -> SuggestState {
    Arc::new(Suggester::new(Box::new(llama::load)))
}

/// Frees the model once it has been idle a while. Runs for the life of the app.
pub fn start_idle_unload<R: Runtime>(app: &AppHandle<R>) {
    let suggester = app.state::<SuggestState>().inner().clone();
    tauri::async_runtime::spawn(async move {
        loop {
            tokio::time::sleep(Duration::from_secs(30)).await;
            suggester.unload_if_idle(IDLE_UNLOAD);
        }
    });
}

fn model_file<R: Runtime>(app: &AppHandle<R>) -> Result<PathBuf, SuggestError> {
    app.path()
        .app_data_dir()
        .map(|dir| model::model_path(&dir.join("models"), &GEMMA))
        .map_err(|_| SuggestError::Failed)
}

fn free_memory() -> u64 {
    sysinfo::System::new()
        .map(|mut system| {
            system.refresh_memory();
            system.available_memory()
        })
        .unwrap_or(0)
}

/// Loads the model ahead of the first suggestion, when a note box gets focus.
#[tauri::command]
pub async fn suggest_load<R: Runtime>(
    app: AppHandle<R>,
    state: State<'_, SuggestState>,
) -> Result<(), SuggestError> {
    let path = model_file(&app)?;
    let suggester = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || suggester.load(&path, free_memory()))
        .await
        .map_err(|_| SuggestError::Failed)?
}

/// The rest of the sentence for `prompt` (built by @kineo/shared's
/// buildSuggestionPrompt), or null when a newer request replaced this one.
#[tauri::command]
pub async fn suggest<R: Runtime>(
    app: AppHandle<R>,
    state: State<'_, SuggestState>,
    prompt: String,
    request_id: u64,
) -> Result<Option<String>, SuggestError> {
    let path = model_file(&app)?;
    let suggester = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        suggester.suggest(&path, free_memory(), &prompt, request_id)
    })
    .await
    .map_err(|_| SuggestError::Failed)?
}

#[tauri::command]
pub fn suggest_cancel(state: State<'_, SuggestState>, request_id: u64) {
    state.cancel(request_id);
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::AtomicUsize;

    /// Echoes "done." unless stopped; counts how many times a model was loaded.
    struct Fake;
    impl Engine for Fake {
        fn complete(
            &mut self,
            _prompt: &str,
            _max: usize,
            keep_going: &dyn Fn() -> bool,
        ) -> Result<String, SuggestError> {
            if keep_going() {
                Ok("done.".into())
            } else {
                Ok(String::new())
            }
        }
    }

    fn suggester(loads: Arc<AtomicUsize>) -> Suggester {
        Suggester::new(Box::new(move |_| {
            loads.fetch_add(1, Ordering::SeqCst);
            Ok(Box::new(Fake) as Box<dyn Engine>)
        }))
    }

    fn model_file() -> PathBuf {
        let path =
            std::env::temp_dir().join(format!("kineo-suggest-test-{}.gguf", std::process::id()));
        std::fs::write(&path, b"made-up").unwrap();
        path
    }

    #[test]
    fn loads_once_and_answers() {
        let loads = Arc::new(AtomicUsize::new(0));
        let s = suggester(loads.clone());
        let path = model_file();
        assert_eq!(s.suggest(&path, u64::MAX, "p", 1), Ok(Some("done.".into())));
        assert_eq!(s.suggest(&path, u64::MAX, "p", 2), Ok(Some("done.".into())));
        assert_eq!(loads.load(Ordering::SeqCst), 1);
    }

    #[test]
    fn refuses_without_the_model_or_enough_memory() {
        let s = suggester(Arc::new(AtomicUsize::new(0)));
        let missing = std::env::temp_dir().join("kineo-no-such-model.gguf");
        assert_eq!(s.load(&missing, u64::MAX), Err(SuggestError::NotDownloaded));
        assert_eq!(
            s.load(&model_file(), MEMORY_NEEDED - 1),
            Err(SuggestError::LowMemory)
        );
        assert!(!s.is_loaded());
    }

    #[test]
    fn a_cancelled_or_replaced_request_returns_nothing() {
        let s = suggester(Arc::new(AtomicUsize::new(0)));
        let path = model_file();
        s.load(&path, u64::MAX).unwrap();
        // Request 1 is replaced by 2 before it runs.
        s.current.store(2, Ordering::SeqCst);
        let engine = &mut *s.engine.lock().unwrap();
        let keep_going = || s.current.load(Ordering::SeqCst) == 1;
        assert_eq!(
            engine.as_mut().unwrap().complete("p", 1, &keep_going),
            Ok(String::new())
        );
        s.cancel(2);
        assert_eq!(s.current.load(Ordering::SeqCst), 0);
        // Cancelling an old id leaves a newer request alone.
        s.current.store(3, Ordering::SeqCst);
        s.cancel(2);
        assert_eq!(s.current.load(Ordering::SeqCst), 3);
    }

    #[test]
    fn unloads_only_after_being_idle() {
        let s = suggester(Arc::new(AtomicUsize::new(0)));
        s.load(&model_file(), u64::MAX).unwrap();
        assert!(!s.unload_if_idle(Duration::from_secs(60)));
        assert!(s.is_loaded());
        assert!(s.unload_if_idle(Duration::ZERO));
        assert!(!s.is_loaded());
    }

    #[test]
    fn a_failed_load_reports_failed_and_stays_unloaded() {
        let s = Suggester::new(Box::new(|_| Err(SuggestError::Failed)));
        assert_eq!(
            s.suggest(&model_file(), u64::MAX, "p", 1),
            Err(SuggestError::Failed)
        );
        assert!(!s.is_loaded());
    }

    /// Runs the real model. `KINEO_TEST_MODEL=/path/to/gemma-4-E2B-it-Q4_K_M.gguf
    /// cargo test suggest::tests::real_model -- --ignored --nocapture`
    #[test]
    #[ignore = "needs the 3 GB model file"]
    fn real_model() {
        let path = PathBuf::from(std::env::var("KINEO_TEST_MODEL").expect("KINEO_TEST_MODEL"));
        let s = state();
        let started = Instant::now();
        s.load(&path, u64::MAX).unwrap();
        println!("load: {:?}", started.elapsed());
        // Made-up note text.
        let prompt = "You help a physiotherapist finish the sentence they are typing in the \"Subjective\" section of a SOAP note.\n\nRules:\n- Continue from exactly where the text stops. Reply with only the words to add, at most one sentence.\n- Use only facts already in the text.\n\nText so far:\nL knee pain since a fall at soccer, worse on stairs and";
        for id in 1..=3 {
            let started = Instant::now();
            let reply = s.suggest(&path, u64::MAX, prompt, id).unwrap();
            println!("suggest {id}: {:?} {reply:?}", started.elapsed());
            assert!(reply.is_some_and(|text| !text.trim().is_empty()));
        }
    }
}
