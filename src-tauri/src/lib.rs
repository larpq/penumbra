//! penumbra's native side is deliberately tiny: the window, a one-shot
//! loopback listener that catches Spotify's OAuth redirect, the bridge to
//! Equalizer APO, the ears for the visuals, music files on this computer and
//! the updater. Everything else (Web API, Web Playback SDK) runs in the webview.

use std::io::{Read, Write};
use std::net::TcpListener;
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{Duration, Instant};

use tauri_plugin_opener::OpenerExt;

mod apo;
#[cfg_attr(not(windows), allow(dead_code))] // its only listener so far is on windows
mod beat;
mod files;
mod listen;
mod update;

/// Bumped on every sign-in attempt so an older, abandoned wait gives up the port.
static ATTEMPT: AtomicU64 = AtomicU64::new(0);

const PAGE: &str = "<!doctype html><meta charset=utf-8><title>penumbra</title>\
<body style=\"margin:0;height:100vh;display:grid;place-items:center;background:#000;color:#f2f2f2;\
font:14px system-ui,sans-serif\"><div style=\"text-align:center\">\
<div style=\"font-size:22px;font-weight:600;margin-bottom:6px\">you're signed in</div>\
<div style=\"color:#8e8e93\">you can close this tab and go back to penumbra.</div></div>";

/// Listen on 127.0.0.1:`port`, open `url` (Spotify's authorize page) in the
/// system browser, and return the query string of the `/callback` request.
#[tauri::command]
async fn oauth_login(app: tauri::AppHandle, url: String, port: u16) -> Result<String, String> {
    let me = ATTEMPT.fetch_add(1, Ordering::SeqCst) + 1;
    // A previous attempt may still hold the port for up to one poll tick.
    let mut listener = None;
    for _ in 0..20 {
        match TcpListener::bind(("127.0.0.1", port)) {
            Ok(l) => {
                listener = Some(l);
                break;
            }
            Err(_) => std::thread::sleep(Duration::from_millis(60)),
        }
    }
    let listener = listener.ok_or_else(|| format!("port {port} on 127.0.0.1 is busy, close whatever is using it and try again"))?;
    listener.set_nonblocking(true).map_err(|e| e.to_string())?;
    app.opener().open_url(url, None::<&str>).map_err(|e| e.to_string())?;
    tauri::async_runtime::spawn_blocking(move || wait_for_callback(listener, me))
        .await
        .map_err(|e| e.to_string())?
}

fn wait_for_callback(listener: TcpListener, me: u64) -> Result<String, String> {
    let deadline = Instant::now() + Duration::from_secs(300);
    while Instant::now() < deadline {
        if ATTEMPT.load(Ordering::SeqCst) != me {
            return Err("cancelled".into());
        }
        match listener.accept() {
            Ok((mut stream, _)) => {
                let _ = stream.set_nonblocking(false);
                let _ = stream.set_read_timeout(Some(Duration::from_secs(5)));
                let mut buf = [0u8; 8192];
                let n = stream.read(&mut buf).unwrap_or(0);
                let req = String::from_utf8_lossy(&buf[..n]);
                let path = req.lines().next().and_then(|l| l.split_whitespace().nth(1)).unwrap_or("");
                if let Some(query) = path.strip_prefix("/callback?") {
                    let res = format!(
                        "HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                        PAGE.len(),
                        PAGE
                    );
                    let _ = stream.write_all(res.as_bytes());
                    let _ = stream.flush();
                    return Ok(query.to_string());
                }
                // favicon and anything else
                let _ = stream.write_all(b"HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n");
            }
            Err(e) if e.kind() == std::io::ErrorKind::WouldBlock => std::thread::sleep(Duration::from_millis(80)),
            Err(e) => return Err(e.to_string()),
        }
    }
    Err("sign-in timed out".into())
}

/// Set when effects should only run while penumbra plays: cleared on exit.
static CLEAR_FX_ON_EXIT: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

#[tauri::command]
fn fx_status() -> apo::Status {
    apo::status()
}

#[tauri::command]
fn fx_apply(config: String, reverb: Option<apo::Reverb>, clear_on_exit: bool) -> Result<(), String> {
    let dir = apo::config_dir().ok_or("equalizer apo isn't installed")?;
    CLEAR_FX_ON_EXIT.store(clear_on_exit, Ordering::SeqCst);
    apo::apply_in(&dir, &config, reverb).map_err(|e| format!("couldn't write to {}: {e}", dir.display()))
}

#[tauri::command]
fn fx_remove() -> Result<(), String> {
    let dir = apo::config_dir().ok_or("equalizer apo isn't installed")?;
    apo::remove_in(&dir).map_err(|e| e.to_string())
}

/// Open an https link (setup guides) in the system browser.
#[tauri::command]
fn open_external(app: tauri::AppHandle, url: String) -> Result<(), String> {
    if !url.starts_with("https://") {
        return Err("only https links".into());
    }
    app.opener().open_url(url, None::<&str>).map_err(|e| e.to_string())
}

/// "Only while penumbra plays": don't leave effects on after quitting.
fn leave_no_effects() {
    if CLEAR_FX_ON_EXIT.load(Ordering::SeqCst) {
        if let Some(dir) = apo::config_dir() {
            let _ = apo::apply_in(&dir, "# penumbra closed: effects off\r\n", None);
        }
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default().plugin(tauri_plugin_opener::init());
    // Optional global hotkeys (media keys, ctrl+alt shortcuts) set from the settings page.
    #[cfg(desktop)]
    let builder = builder.plugin(tauri_plugin_global_shortcut::Builder::new().build()).plugin(tauri_plugin_updater::Builder::new().build());
    builder
        .manage(update::Waiting::default())
        .manage(files::Files::default())
        .register_asynchronous_uri_scheme_protocol(files::SCHEME, |ctx, request, responder| {
            let app = ctx.app_handle().clone();
            tauri::async_runtime::spawn_blocking(move || responder.respond(files::serve(&app, &request)));
        })
        .invoke_handler(tauri::generate_handler![
            oauth_login, fx_status, fx_apply, fx_remove, open_external,
            listen::listen_start, listen::listen_stop,
            files::files_folder, files::files_pick, files::files_open, files::files_below, files::files_find, files::files_show, files::files_tags,
            files::mix_all, files::mix_open, files::mix_save, files::mix_delete,
            update::update_fetch, update::update_install,
        ])
        .build(tauri::generate_context!())
        .expect("error while building penumbra")
        .run(|app, event| {
            if let tauri::RunEvent::Exit = event {
                leave_no_effects();
                update::install_on_exit(app);
            }
        });
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::net::TcpStream;

    #[test]
    fn catches_the_callback_and_skips_other_requests() {
        let listener = TcpListener::bind(("127.0.0.1", 0)).unwrap();
        listener.set_nonblocking(true).unwrap();
        let port = listener.local_addr().unwrap().port();
        let me = ATTEMPT.fetch_add(1, Ordering::SeqCst) + 1;
        let waiter = std::thread::spawn(move || wait_for_callback(listener, me));

        let send = |path: &str| {
            let mut s = TcpStream::connect(("127.0.0.1", port)).unwrap();
            write!(s, "GET {path} HTTP/1.1\r\nHost: 127.0.0.1\r\n\r\n").unwrap();
            let mut out = String::new();
            let _ = s.read_to_string(&mut out);
            out
        };
        assert!(send("/favicon.ico").starts_with("HTTP/1.1 404"));
        assert!(send("/callback?code=abc&state=xyz").contains("you're signed in"));
        assert_eq!(waiter.join().unwrap().unwrap(), "code=abc&state=xyz");
    }
}
