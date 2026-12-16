//! Automatic updates. The app asks for `latest.json` on the newest published GitHub
//! release (tauri.conf.json, plugins.updater), downloads a newer version in the
//! background and keeps it here until the practitioner chooses to restart. The
//! updater plugin checks each download against the public key in tauri.conf.json,
//! so only builds signed by the release workflow are installed.

use std::sync::Mutex;

use tauri::{AppHandle, State};
use tauri_plugin_updater::{Update, UpdaterExt};

/// A downloaded update, waiting for "Restart to update".
#[derive(Default)]
pub struct UpdateState(Mutex<Option<(Update, Vec<u8>)>>);

/// Looks for a newer version and downloads it. Returns its version once it's ready to
/// install, or `None` when this is the newest version. A version downloaded earlier is
/// kept unless an even newer one has come out since. Development builds never update.
#[tauri::command]
pub async fn update_download(
    app: AppHandle,
    state: State<'_, UpdateState>,
) -> Result<Option<String>, String> {
    if cfg!(debug_assertions) {
        return Ok(None);
    }
    let ready = state
        .0
        .lock()
        .map_err(|_| "update state")?
        .as_ref()
        .map(|(update, _)| update.version.clone());
    let updater = app.updater().map_err(|error| error.to_string())?;
    let Some(update) = updater.check().await.map_err(|error| error.to_string())? else {
        return Ok(ready);
    };
    if ready.as_deref() == Some(update.version.as_str()) {
        return Ok(ready);
    }
    let bytes = update
        .download(|_, _| {}, || {})
        .await
        .map_err(|error| error.to_string())?;
    let version = update.version.clone();
    *state.0.lock().map_err(|_| "update state")? = Some((update, bytes));
    Ok(Some(version))
}

/// Installs the downloaded update and restarts into it. On Windows the installer
/// closes the app itself and opens the new version when it's done.
#[tauri::command]
pub fn update_install(app: AppHandle, state: State<'_, UpdateState>) -> Result<(), String> {
    let Some((update, bytes)) = state.0.lock().map_err(|_| "update state")?.take() else {
        return Err("No update has been downloaded.".into());
    };
    update.install(bytes).map_err(|error| error.to_string())?;
    app.restart()
}
