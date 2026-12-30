//! Keeps penumbra up to date. New versions are taken from its GitHub releases,
//! downloaded while the app runs, and installed on "restart now" or when the
//! app closes. The updater plugin only accepts files signed with the key that
//! belongs to `pubkey` in tauri.conf.json.

use std::sync::Mutex;

use serde::Serialize;
use tauri::{utils::config::BundleType, utils::platform::bundle_type, AppHandle, Manager, State};
use tauri_plugin_updater::{Update, UpdaterExt};

/// A version that is downloaded and waits to be installed.
struct Ready {
    update: Update,
    file: Vec<u8>,
    /// Install it when the app closes; otherwise only when asked to.
    on_exit: bool,
}

#[derive(Default)]
pub struct Waiting(Mutex<Option<Ready>>);

#[derive(Serialize)]
pub struct Found {
    version: String,
}

/// Looks for a newer version and downloads it. `None`: this one is the latest.
#[tauri::command]
pub async fn update_fetch(app: AppHandle, waiting: State<'_, Waiting>, on_exit: bool) -> Result<Option<Found>, String> {
    let text = |e: tauri_plugin_updater::Error| e.to_string();
    let Some(update) = app.updater().map_err(text)?.check().await.map_err(text)? else {
        return Ok(None);
    };
    let version = update.version.clone();
    if let Some(r) = waiting.0.lock().unwrap().as_mut().filter(|r| r.update.version == version) {
        r.on_exit = on_exit;
        return Ok(Some(Found { version }));
    }
    let file = update.download(|_, _| {}, || {}).await.map_err(text)?;
    *waiting.0.lock().unwrap() = Some(Ready { update, file, on_exit });
    Ok(Some(Found { version }))
}

/// Installs what was downloaded and opens penumbra again.
#[tauri::command]
pub fn update_install(app: AppHandle, waiting: State<'_, Waiting>) -> Result<(), String> {
    let guard = waiting.0.lock().unwrap();
    let ready = guard.as_ref().ok_or("nothing is waiting to be installed")?;
    crate::leave_no_effects();
    // On Windows the installer takes over here: it closes penumbra and starts the new one.
    ready.update.install(&ready.file).map_err(|e| e.to_string())?;
    app.restart()
}

/// The app is closing: install what is waiting and leave it closed.
pub fn install_on_exit(app: &AppHandle) {
    // An .msi asks for admin rights, which nobody expects after closing a window.
    if !matches!(bundle_type(), Some(BundleType::Nsis)) || shutting_down() {
        return;
    }
    let ready = app.state::<Waiting>().0.lock().unwrap().take();
    if let Some(r) = ready.filter(|r| r.on_exit) {
        let _ = r.update.restart_after_install(false).install(&r.file);
    }
}

/// Windows itself is closing: it would cut the installer off halfway.
#[cfg(windows)]
fn shutting_down() -> bool {
    #[link(name = "user32")]
    extern "system" {
        fn GetSystemMetrics(index: i32) -> i32;
    }
    const SM_SHUTTINGDOWN: i32 = 0x2000;
    unsafe { GetSystemMetrics(SM_SHUTTINGDOWN) != 0 }
}

#[cfg(not(windows))]
fn shutting_down() -> bool {
    false
}
