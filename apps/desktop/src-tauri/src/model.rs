//! The on-device model for note suggestions: downloaded only when the practitioner
//! chooses to, into the app's data folder, with pause, resume, cancel and remove.
//! Hugging Face (and the download servers it redirects to) is the only place this
//! feature ever contacts, and nothing is sent to it but the file request.

use serde::Serialize;
use sha2::{Digest, Sha256};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU8, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager, Runtime, State};

/// A model file: where it comes from and what it must be.
pub struct ModelSpec {
    pub url: &'static str,
    pub file_name: &'static str,
    pub bytes: u64,
    /// Lower-case hex SHA-256 of the whole file.
    pub sha256: &'static str,
}

/// Gemma 4 E2B, Q4_K_M (Apache 2.0), pinned to one revision so the checksum holds.
pub const GEMMA: ModelSpec = ModelSpec {
    url: "https://huggingface.co/unsloth/gemma-4-E2B-it-GGUF/resolve/0314792d7f1f7e229411f620751375812bb9faf2/gemma-4-E2B-it-Q4_K_M.gguf",
    file_name: "gemma-4-E2B-it-Q4_K_M.gguf",
    bytes: 3_106_738_272,
    sha256: "740185b21d22ceb83a11c3aa62ad5842ef32c70f6096d756bbee85a1e4ec34b8",
};

/// Room left over on the disk after the download, so it never fills the disk.
pub const SPARE_BYTES: u64 = 500 * 1024 * 1024;
const PROGRESS_EVERY: Duration = Duration::from_millis(250);
/// How often a download waiting on the network looks for pause or cancel.
const CONTROL_EVERY: Duration = Duration::from_secs(1);
/// A connection that sends nothing for this long counts as dropped.
const STALL_LIMIT: Duration = Duration::from_secs(30);
const EVENT: &str = "kineo://model-status";

const RUN: u8 = 0;
const PAUSE: u8 = 1;
const CANCEL: u8 = 2;

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase", tag = "reason")]
pub enum Failure {
    /// The connection dropped or the host refused. The part already downloaded is kept.
    Network,
    /// The disk needs `needed` more bytes free before the download can go on.
    NoSpace { needed: u64 },
    /// The finished file didn't match its checksum, so it was deleted.
    Damaged,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase", tag = "state")]
pub enum ModelStatus {
    Absent,
    #[serde(rename_all = "camelCase")]
    Downloading {
        done: u64,
        total: u64,
    },
    #[serde(rename_all = "camelCase")]
    Paused {
        done: u64,
        total: u64,
    },
    Verifying,
    #[serde(rename_all = "camelCase")]
    Ready {
        bytes: u64,
    },
    #[serde(rename_all = "camelCase")]
    Failed {
        failure: Failure,
        done: u64,
        total: u64,
    },
}

#[derive(Debug, PartialEq, Eq)]
pub enum Outcome {
    Ready,
    Paused,
    Cancelled,
}

fn part_path(dir: &Path, spec: &ModelSpec) -> PathBuf {
    dir.join(format!("{}.part", spec.file_name))
}

pub fn model_path(dir: &Path, spec: &ModelSpec) -> PathBuf {
    dir.join(spec.file_name)
}

/// What's on disk: the finished model, a part from a download that was paused or
/// interrupted (also by quitting the app), or nothing.
pub fn status_on_disk(dir: &Path, spec: &ModelSpec) -> ModelStatus {
    if model_path(dir, spec).is_file() {
        return ModelStatus::Ready { bytes: spec.bytes };
    }
    match std::fs::metadata(part_path(dir, spec)) {
        Ok(meta) => ModelStatus::Paused {
            done: meta.len(),
            total: spec.bytes,
        },
        Err(_) => ModelStatus::Absent,
    }
}

/// How many more bytes must be freed before downloading the rest, or 0 if there's room.
pub fn space_needed(available: u64, spec: &ModelSpec, done: u64) -> u64 {
    (spec.bytes.saturating_sub(done) + SPARE_BYTES).saturating_sub(available)
}

fn sha256_hex(path: &Path) -> std::io::Result<String> {
    let mut file = std::fs::File::open(path)?;
    let mut hasher = Sha256::new();
    let mut buffer = vec![0; 1024 * 1024];
    loop {
        let read = file.read(&mut buffer)?;
        if read == 0 {
            break;
        }
        hasher.update(&buffer[..read]);
    }
    Ok(hasher
        .finalize()
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect())
}

/// Downloads `spec` into `dir`, carrying on from a part file if there is one, then
/// checks it and moves it into place. `control` pauses or cancels between chunks;
/// `report` hears progress at most every 250 ms. `available` is the disk's free space.
pub async fn download(
    client: &reqwest::Client,
    spec: &ModelSpec,
    dir: &Path,
    available: u64,
    control: &AtomicU8,
    mut report: impl FnMut(ModelStatus),
) -> Result<Outcome, (Failure, u64)> {
    let final_path = model_path(dir, spec);
    if final_path.is_file() {
        return Ok(Outcome::Ready);
    }
    let part = part_path(dir, spec);
    std::fs::create_dir_all(dir).map_err(|_| (Failure::Network, 0))?;
    let mut done = std::fs::metadata(&part).map(|m| m.len()).unwrap_or(0);
    let needed = space_needed(available, spec, done);
    if needed > 0 {
        return Err((Failure::NoSpace { needed }, done));
    }

    if done < spec.bytes {
        let mut request = client.get(spec.url);
        if done > 0 {
            request = request.header(reqwest::header::RANGE, format!("bytes={done}-"));
        }
        let mut response = request.send().await.map_err(|_| (Failure::Network, done))?;
        let append = match response.status().as_u16() {
            206 => true,
            200 => false,
            _ => return Err((Failure::Network, done)),
        };
        if !append {
            done = 0;
        }
        let mut file = std::fs::OpenOptions::new()
            .create(true)
            .write(true)
            .append(append)
            .truncate(!append)
            .open(&part)
            .map_err(|_| (Failure::Network, done))?;
        let mut last_report = Instant::now();
        report(ModelStatus::Downloading {
            done,
            total: spec.bytes,
        });
        loop {
            match control.load(Ordering::SeqCst) {
                PAUSE => {
                    file.flush().ok();
                    return Ok(Outcome::Paused);
                }
                CANCEL => {
                    drop(file);
                    std::fs::remove_file(&part).ok();
                    return Ok(Outcome::Cancelled);
                }
                _ => {}
            }
            let waited = Instant::now();
            let next = loop {
                match tokio::time::timeout(CONTROL_EVERY, response.chunk()).await {
                    Ok(next) => break next.map_err(|_| (Failure::Network, done))?,
                    // Nothing yet: give up on a stall, else look at pause and cancel again.
                    Err(_) if waited.elapsed() >= STALL_LIMIT => {
                        return Err((Failure::Network, done));
                    }
                    Err(_) if control.load(Ordering::SeqCst) != RUN => {
                        break Some(Default::default());
                    }
                    Err(_) => {}
                }
            };
            let Some(chunk) = next else {
                break;
            };
            file.write_all(&chunk)
                .map_err(|_| (Failure::Network, done))?;
            done += chunk.len() as u64;
            if last_report.elapsed() >= PROGRESS_EVERY {
                report(ModelStatus::Downloading {
                    done,
                    total: spec.bytes,
                });
                last_report = Instant::now();
            }
        }
        file.flush().map_err(|_| (Failure::Network, done))?;
        if done < spec.bytes {
            // The host closed the connection early: keep what arrived and resume later.
            return Err((Failure::Network, done));
        }
    }

    report(ModelStatus::Verifying);
    let check_path = part.clone();
    let hash = tauri::async_runtime::spawn_blocking(move || sha256_hex(&check_path))
        .await
        .map_err(|_| (Failure::Damaged, 0))?
        .unwrap_or_default();
    if control.load(Ordering::SeqCst) == CANCEL {
        std::fs::remove_file(&part).ok();
        return Ok(Outcome::Cancelled);
    }
    if hash != spec.sha256 {
        std::fs::remove_file(&part).ok();
        return Err((Failure::Damaged, 0));
    }
    std::fs::rename(&part, &final_path).map_err(|_| (Failure::Network, done))?;
    Ok(Outcome::Ready)
}

/// The free space on the disk that holds `dir`, or 0 if it can't be read.
fn available_space(dir: &Path) -> u64 {
    let Ok(disks) = sysinfo::Disks::new_with_refreshed_list() else {
        return 0;
    };
    disks
        .iter()
        .filter(|disk| dir.starts_with(disk.mount_point()))
        .max_by_key(|disk| disk.mount_point().as_os_str().len())
        .map(|disk| disk.available_space())
        .unwrap_or(0)
}

/// The download's state, shared by the commands below.
#[derive(Default)]
pub struct ModelState {
    /// While a download runs (or has just failed), its status; otherwise None and the
    /// disk is the truth.
    live: Mutex<Option<ModelStatus>>,
    control: Arc<AtomicU8>,
}

fn models_dir<R: Runtime>(app: &AppHandle<R>) -> Result<PathBuf, String> {
    app.path()
        .app_data_dir()
        .map(|dir| dir.join("models"))
        .map_err(|_| "Couldn't find the app's data folder.".to_string())
}

fn current<R: Runtime>(app: &AppHandle<R>, state: &ModelState) -> Result<ModelStatus, String> {
    if let Some(live) = state.live.lock().map_err(|_| "busy")?.clone() {
        return Ok(live);
    }
    Ok(status_on_disk(&models_dir(app)?, &GEMMA))
}

fn set<R: Runtime>(app: &AppHandle<R>, state: &ModelState, live: Option<ModelStatus>) {
    if let Ok(mut slot) = state.live.lock() {
        *slot = live;
    }
    if let Ok(status) = current(app, state) {
        let _ = app.emit(EVENT, status);
    }
}

fn is_running(status: &ModelStatus) -> bool {
    matches!(
        status,
        ModelStatus::Downloading { .. } | ModelStatus::Verifying
    )
}

#[tauri::command]
pub fn model_status<R: Runtime>(
    app: AppHandle<R>,
    state: State<'_, ModelState>,
) -> Result<ModelStatus, String> {
    current(&app, &state)
}

/// This computer's total memory in bytes, so Settings can say when it's too small.
#[tauri::command]
pub fn model_machine_memory() -> Result<u64, String> {
    let mut system = sysinfo::System::new().map_err(|_| "Couldn't read this computer's memory.")?;
    system.refresh_memory();
    Ok(system.total_memory())
}

/// Starts or resumes the download in the background. Progress arrives as
/// `kineo://model-status` events.
#[tauri::command]
pub fn model_download<R: Runtime>(
    app: AppHandle<R>,
    state: State<'_, ModelState>,
    client: State<'_, reqwest::Client>,
) -> Result<(), String> {
    let status = current(&app, &state)?;
    if is_running(&status) || matches!(status, ModelStatus::Ready { .. }) {
        return Ok(());
    }
    let dir = models_dir(&app)?;
    let done = match status {
        ModelStatus::Paused { done, .. } | ModelStatus::Failed { done, .. } => done,
        _ => 0,
    };
    state.control.store(RUN, Ordering::SeqCst);
    set(
        &app,
        &state,
        Some(ModelStatus::Downloading {
            done,
            total: GEMMA.bytes,
        }),
    );
    let client = client.inner().clone();
    tauri::async_runtime::spawn(async move {
        let state = app.state::<ModelState>();
        let available = available_space(&dir);
        let result = download(&client, &GEMMA, &dir, available, &state.control, |status| {
            set(&app, &state, Some(status));
        })
        .await;
        let live = match result {
            Ok(_) => None,
            Err((failure, done)) => Some(ModelStatus::Failed {
                failure,
                done,
                total: GEMMA.bytes,
            }),
        };
        set(&app, &state, live);
    });
    Ok(())
}

#[tauri::command]
pub fn model_pause(state: State<'_, ModelState>) {
    state.control.store(PAUSE, Ordering::SeqCst);
}

/// Stops the download and deletes what was downloaded so far.
#[tauri::command]
pub fn model_cancel<R: Runtime>(
    app: AppHandle<R>,
    state: State<'_, ModelState>,
) -> Result<(), String> {
    if is_running(&current(&app, &state)?) {
        // The download deletes its own part file when it sees this.
        state.control.store(CANCEL, Ordering::SeqCst);
        return Ok(());
    }
    std::fs::remove_file(part_path(&models_dir(&app)?, &GEMMA)).ok();
    set(&app, &state, None);
    Ok(())
}

/// Deletes the downloaded model to free its space.
#[tauri::command]
pub fn model_remove<R: Runtime>(
    app: AppHandle<R>,
    state: State<'_, ModelState>,
) -> Result<(), String> {
    if is_running(&current(&app, &state)?) {
        return Err("Wait for the download to stop, then try again.".to_string());
    }
    let dir = models_dir(&app)?;
    for path in [model_path(&dir, &GEMMA), part_path(&dir, &GEMMA)] {
        match std::fs::remove_file(&path) {
            Ok(()) => {}
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
            Err(_) => return Err("Couldn't remove the model. Try again.".to_string()),
        }
    }
    set(&app, &state, None);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use wiremock::matchers::{header, method};
    use wiremock::{Mock, MockServer, ResponseTemplate};

    const BODY: &[u8] = b"made-up model bytes for tests only";

    fn spec(url: &'static str, sha256: &'static str) -> ModelSpec {
        ModelSpec {
            url,
            file_name: "test.gguf",
            bytes: BODY.len() as u64,
            sha256,
        }
    }

    fn body_sha() -> &'static str {
        let mut hasher = Sha256::new();
        hasher.update(BODY);
        let hex: String = hasher
            .finalize()
            .iter()
            .map(|b| format!("{b:02x}"))
            .collect();
        Box::leak(hex.into_boxed_str())
    }

    fn leak(text: String) -> &'static str {
        Box::leak(text.into_boxed_str())
    }

    fn temp_dir(name: &str) -> PathBuf {
        let dir =
            std::env::temp_dir().join(format!("kineo-model-test-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        dir
    }

    #[tokio::test]
    async fn downloads_checks_and_moves_into_place() {
        let server = MockServer::start().await;
        Mock::given(method("GET"))
            .respond_with(ResponseTemplate::new(200).set_body_bytes(BODY))
            .mount(&server)
            .await;
        let spec = spec(leak(format!("{}/m", server.uri())), body_sha());
        let dir = temp_dir("full");
        let mut seen = Vec::new();
        let result = download(
            &reqwest::Client::new(),
            &spec,
            &dir,
            u64::MAX,
            &AtomicU8::new(RUN),
            |s| seen.push(s),
        )
        .await;
        assert_eq!(result, Ok(Outcome::Ready));
        assert_eq!(std::fs::read(model_path(&dir, &spec)).unwrap(), BODY);
        assert!(seen.contains(&ModelStatus::Verifying));
        assert_eq!(
            status_on_disk(&dir, &spec),
            ModelStatus::Ready { bytes: spec.bytes }
        );
    }

    #[tokio::test]
    async fn resumes_from_the_part_file() {
        let server = MockServer::start().await;
        Mock::given(method("GET"))
            .and(header("range", "bytes=10-"))
            .respond_with(ResponseTemplate::new(206).set_body_bytes(&BODY[10..]))
            .mount(&server)
            .await;
        let spec = spec(leak(format!("{}/m", server.uri())), body_sha());
        let dir = temp_dir("resume");
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(part_path(&dir, &spec), &BODY[..10]).unwrap();
        assert_eq!(
            status_on_disk(&dir, &spec),
            ModelStatus::Paused {
                done: 10,
                total: spec.bytes
            }
        );
        let result = download(
            &reqwest::Client::new(),
            &spec,
            &dir,
            u64::MAX,
            &AtomicU8::new(RUN),
            |_| {},
        )
        .await;
        assert_eq!(result, Ok(Outcome::Ready));
        assert_eq!(std::fs::read(model_path(&dir, &spec)).unwrap(), BODY);
    }

    #[tokio::test]
    async fn starts_over_when_the_host_ignores_the_range() {
        let server = MockServer::start().await;
        Mock::given(method("GET"))
            .respond_with(ResponseTemplate::new(200).set_body_bytes(BODY))
            .mount(&server)
            .await;
        let spec = spec(leak(format!("{}/m", server.uri())), body_sha());
        let dir = temp_dir("restart");
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(part_path(&dir, &spec), b"stale").unwrap();
        let result = download(
            &reqwest::Client::new(),
            &spec,
            &dir,
            u64::MAX,
            &AtomicU8::new(RUN),
            |_| {},
        )
        .await;
        assert_eq!(result, Ok(Outcome::Ready));
        assert_eq!(std::fs::read(model_path(&dir, &spec)).unwrap(), BODY);
    }

    #[tokio::test]
    async fn deletes_a_file_that_fails_its_checksum() {
        let server = MockServer::start().await;
        Mock::given(method("GET"))
            .respond_with(ResponseTemplate::new(200).set_body_bytes(BODY))
            .mount(&server)
            .await;
        let spec = spec(leak(format!("{}/m", server.uri())), "0000");
        let dir = temp_dir("damaged");
        let result = download(
            &reqwest::Client::new(),
            &spec,
            &dir,
            u64::MAX,
            &AtomicU8::new(RUN),
            |_| {},
        )
        .await;
        assert_eq!(result, Err((Failure::Damaged, 0)));
        assert_eq!(status_on_disk(&dir, &spec), ModelStatus::Absent);
    }

    #[tokio::test]
    async fn refuses_without_enough_space_before_any_request() {
        let spec = spec("http://127.0.0.1:9/never", body_sha());
        let dir = temp_dir("space");
        let result = download(
            &reqwest::Client::new(),
            &spec,
            &dir,
            100,
            &AtomicU8::new(RUN),
            |_| {},
        )
        .await;
        let needed = spec.bytes + SPARE_BYTES - 100;
        assert_eq!(result, Err((Failure::NoSpace { needed }, 0)));
    }

    #[tokio::test]
    async fn pause_keeps_the_part_and_cancel_deletes_it() {
        let server = MockServer::start().await;
        Mock::given(method("GET"))
            .respond_with(ResponseTemplate::new(200).set_body_bytes(BODY))
            .mount(&server)
            .await;
        let spec = spec(leak(format!("{}/m", server.uri())), body_sha());
        let dir = temp_dir("pause");
        let paused = download(
            &reqwest::Client::new(),
            &spec,
            &dir,
            u64::MAX,
            &AtomicU8::new(PAUSE),
            |_| {},
        )
        .await;
        assert_eq!(paused, Ok(Outcome::Paused));
        assert!(part_path(&dir, &spec).is_file());
        let cancelled = download(
            &reqwest::Client::new(),
            &spec,
            &dir,
            u64::MAX,
            &AtomicU8::new(CANCEL),
            |_| {},
        )
        .await;
        assert_eq!(cancelled, Ok(Outcome::Cancelled));
        assert_eq!(status_on_disk(&dir, &spec), ModelStatus::Absent);
    }

    #[tokio::test]
    async fn a_refused_request_keeps_what_was_downloaded() {
        let server = MockServer::start().await;
        Mock::given(method("GET"))
            .respond_with(ResponseTemplate::new(503))
            .mount(&server)
            .await;
        let spec = spec(leak(format!("{}/m", server.uri())), body_sha());
        let dir = temp_dir("refused");
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(part_path(&dir, &spec), &BODY[..5]).unwrap();
        let result = download(
            &reqwest::Client::new(),
            &spec,
            &dir,
            u64::MAX,
            &AtomicU8::new(RUN),
            |_| {},
        )
        .await;
        assert_eq!(result, Err((Failure::Network, 5)));
        assert!(part_path(&dir, &spec).is_file());
    }

    #[test]
    fn space_needed_counts_what_is_left_plus_spare() {
        let spec = spec("http://x", "0");
        assert_eq!(space_needed(u64::MAX, &spec, 0), 0);
        assert_eq!(space_needed(0, &spec, spec.bytes), SPARE_BYTES);
    }

    #[test]
    fn status_serializes_for_the_page() {
        let json = serde_json::to_value(ModelStatus::Failed {
            failure: Failure::NoSpace { needed: 5 },
            done: 1,
            total: 2,
        })
        .unwrap();
        assert_eq!(
            json,
            serde_json::json!({"state": "failed", "failure": {"reason": "noSpace", "needed": 5}, "done": 1, "total": 2})
        );
    }
}
