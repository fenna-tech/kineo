use tauri::Manager;
use tauri_plugin_deep_link::DeepLinkExt;

mod account;
mod browser;
mod clerk_http;
mod focus;
mod logos;
mod model;
mod pdf;
mod session_store;
mod suggest;
mod sync;
mod updater;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default();
    // Registered first, as the deep-link plugin needs. On Windows and Linux a kineo://
    // link opens a second copy of the app: this closes it, passes the link to the
    // deep-link handler below and brings the running window forward.
    #[cfg(desktop)]
    let builder = builder.plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
        focus::bring_to_front(app);
    }));
    builder
        .plugin(tauri_plugin_opener::init())
        // kineo:// links: "Continue with Google" comes back to the app through one.
        .plugin(tauri_plugin_deep_link::init())
        .plugin(tauri_plugin_powersync::init())
        // Automatic updates from GitHub Releases (src/updater.rs).
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(updater::UpdateState::default())
        // One shared HTTP client for Clerk requests. It keeps no cookies.
        .manage(reqwest::Client::new())
        // The note suggestion model's download (src/model.rs).
        .manage(model::ModelState::default())
        .manage(suggest::state())
        // The local database lives in the app's data folder, which Tauri doesn't create.
        .setup(|app| {
            std::fs::create_dir_all(app.path().app_data_dir()?)?;
            sync::init(app.handle());
            suggest::start_idle_unload(app.handle());
            // Windows and Linux learn about kineo:// links from the app itself (an
            // AppImage or a dev build isn't installed); macOS reads them from Info.plist.
            #[cfg(any(windows, target_os = "linux"))]
            if let Err(error) = app.deep_link().register_all() {
                eprintln!("deep link: couldn't register kineo:// links: {error}");
            }
            // A kineo:// link brings the window to the front; the page's own listener
            // does the sign-in. The link holds a one-time code, so it isn't logged.
            let handle = app.handle().clone();
            app.deep_link().on_open_url(move |event| {
                let links: Vec<String> = event.urls().iter().map(|url| url.to_string()).collect();
                if focus::should_focus(&links) {
                    focus::bring_to_front(&handle);
                }
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            account::account_rpc,
            clerk_http::clerk_request,
            session_store::session_token_load,
            session_store::session_token_save,
            session_store::session_token_clear,
            sync::sync_token_reply,
            sync::sync_connect,
            logos::logo_upload,
            logos::logo_read,
            logos::logo_delete,
            logos::logo_clear_cache,
            browser::open_in_browser,
            browser::open_sign_in_page,
            pdf::save_pdf,
            model::model_status,
            model::model_machine_memory,
            model::model_download,
            model::model_pause,
            model::model_cancel,
            model::model_remove,
            suggest::suggest_load,
            suggest::suggest,
            suggest::suggest_cancel,
            updater::update_download,
            updater::update_install
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
