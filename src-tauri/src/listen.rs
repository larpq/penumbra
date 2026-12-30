//! Lets the visuals follow the music. Windows can hand a program the sound of
//! one process tree, so this only ever hears penumbra's own webview, never the
//! rest of the computer. The sound goes straight into [`beat::Analyzer`] and is
//! gone; what reaches the interface is nine numbers, about 66 times a second.

use std::sync::atomic::{AtomicU64, Ordering};

use tauri::ipc::Channel;

use crate::beat::Pulse;

/// low, mid, high, kick, clap, hat, energy, level, drop (see src/visuals/beat.ts)
type Message = [f32; 9];

/// Goes up with every start and stop; a listener quits when it isn't the latest.
static RUN: AtomicU64 = AtomicU64::new(0);

#[tauri::command]
pub fn listen_stop() {
    RUN.fetch_add(1, Ordering::SeqCst);
}

/// Listens until [`listen_stop`] or the next start.
#[tauri::command]
pub async fn listen_start(window: tauri::WebviewWindow, channel: Channel<Message>) -> Result<(), String> {
    let me = RUN.fetch_add(1, Ordering::SeqCst) + 1;
    start(window, channel, me).await
}

#[cfg(not(windows))]
async fn start(_: tauri::WebviewWindow, _: Channel<Message>, _: u64) -> Result<(), String> {
    Err("only on windows for now".into())
}

/// Puts a few pulses into one message: the latest levels, and every hit.
#[cfg_attr(not(windows), allow(dead_code))]
#[derive(Default)]
struct Merge {
    n: u32,
    m: Message,
}

#[cfg_attr(not(windows), allow(dead_code))]
impl Merge {
    const PULSES: u32 = 3;

    fn add(&mut self, p: &Pulse) -> Option<Message> {
        let k = |v: f32| (v * 1000.0).round() / 1000.0;
        let m = &mut self.m;
        (m[0], m[1], m[2]) = (k(p.low), k(p.mid), k(p.high));
        (m[6], m[7]) = (k(p.energy), k(p.level));
        for (i, v) in [(3, p.kick), (4, p.clap), (5, p.hat), (8, p.drop as u8 as f32)] {
            m[i] = m[i].max(k(v));
        }
        self.n += 1;
        (self.n == Self::PULSES).then(|| std::mem::take(self).m)
    }
}

#[cfg(windows)]
use windows_only::start;

#[cfg(windows)]
mod windows_only {
    use std::sync::mpsc;
    use std::time::{Duration, Instant};

    use wasapi::{AudioClient, Direction, SampleType, StreamMode, WaveFormat};

    use super::*;
    use crate::beat::Analyzer;

    const RATE: usize = 48_000;
    /// Two channels of 32 bit floats.
    const FRAME: usize = 8;
    /// Without a sound for this long, listen to the other process.
    const PATIENCE: Duration = Duration::from_secs(6);

    pub async fn start(window: tauri::WebviewWindow, channel: Channel<Message>, me: u64) -> Result<(), String> {
        // The webview's browser process starts the one that plays the sound.
        let (tx, rx) = mpsc::channel();
        window
            .with_webview(move |w| {
                let mut pid = 0u32;
                let _ = unsafe { w.controller().CoreWebView2().and_then(|c| c.BrowserProcessId(&mut pid)) };
                let _ = tx.send(pid);
            })
            .map_err(|e| e.to_string())?;
        let (ready, started) = mpsc::channel();
        std::thread::Builder::new()
            .name("beat".into())
            .spawn(move || {
                let browser = rx.recv_timeout(Duration::from_secs(3)).unwrap_or(0);
                let own = std::process::id();
                let targets = if browser == 0 { [own, own] } else { [browser, own] };
                listen(targets, &channel, me, ready);
            })
            .map_err(|e| e.to_string())?;
        tauri::async_runtime::spawn_blocking(move || started.recv_timeout(Duration::from_secs(8)).unwrap_or_else(|_| Err("no answer from windows' audio service".into())))
            .await
            .map_err(|e| e.to_string())?
    }

    fn listen(targets: [u32; 2], channel: &Channel<Message>, me: u64, ready: mpsc::Sender<Result<(), String>>) {
        let _ = wasapi::initialize_mta();
        let mut turn = 0;
        let mut failed = 0;
        let mut ready = Some(ready);
        while RUN.load(Ordering::SeqCst) == me {
            match capture(targets[turn % 2], channel, me, &mut ready) {
                // it went quiet: the sound may come from the other process
                Ok(()) => (turn, failed) = (turn + 1, 0),
                Err(e) => {
                    if let Some(r) = ready.take() {
                        let _ = r.send(Err(format!("windows 10 2004 or newer is needed ({e})")));
                        return;
                    }
                    // headphones got unplugged, the audio service restarted, ...
                    failed += 1;
                    if failed > 20 {
                        return;
                    }
                    std::thread::sleep(Duration::from_millis(500));
                }
            }
        }
    }

    /// Runs until stopped, or until nothing was heard for a while.
    fn capture(pid: u32, channel: &Channel<Message>, me: u64, ready: &mut Option<mpsc::Sender<Result<(), String>>>) -> Result<(), wasapi::WasapiError> {
        let format = WaveFormat::new(32, 32, SampleType::Float, RATE, 2, None);
        let mut client = AudioClient::new_application_loopback_client(pid, true)?;
        client.initialize_client(&format, Direction::Capture, StreamMode::EventsShared { autoconvert: true, buffer_duration_hns: 0 }, None)?;
        let event = client.set_get_eventhandle()?;
        let source = client.get_audiocaptureclient()?;
        client.start_stream()?;
        if let Some(r) = ready.take() {
            let _ = r.send(Ok(()));
        }

        let mut ears = Analyzer::new(RATE as f32);
        let mut merge = Merge::default();
        let mut bytes = vec![0u8; RATE / 10 * FRAME];
        let mut mono: Vec<f32> = Vec::with_capacity(RATE / 10);
        let mut heard = Instant::now();
        let mut fed = Instant::now();
        while RUN.load(Ordering::SeqCst) == me {
            let quiet = event.wait_for_event(100).is_err();
            mono.clear();
            while source.get_next_packet_size()?.unwrap_or(0) > 0 {
                let (frames, info) = source.read_from_device(&mut bytes)?;
                if frames == 0 {
                    break;
                }
                let silent = info.flags.silent;
                mono.extend(bytes[..frames as usize * FRAME].chunks_exact(FRAME).map(|f| {
                    let at = |i: usize| f32::from_le_bytes([f[i], f[i + 1], f[i + 2], f[i + 3]]);
                    if silent { 0.0 } else { (at(0) + at(4)) * 0.5 }
                }));
            }
            // paused: nothing arrives at all, so let everything settle
            if mono.is_empty() && quiet {
                mono.resize((fed.elapsed().as_secs_f32().min(0.2) * RATE as f32) as usize, 0.0);
            }
            fed = Instant::now();
            for p in ears.push(&mono) {
                if p.level > 0.0 {
                    heard = Instant::now();
                }
                if let Some(m) = merge.add(p) {
                    if channel.send(m).is_err() {
                        return Ok(()); // the page is gone
                    }
                }
            }
            if heard.elapsed() > PATIENCE {
                break;
            }
        }
        let _ = client.stop_stream();
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keeps_every_hit_and_the_latest_levels() {
        let mut m = Merge::default();
        assert!(m.add(&Pulse { low: 0.9, kick: 0.7, drop: true, ..Default::default() }).is_none());
        assert!(m.add(&Pulse { low: 0.5, hat: 0.2, ..Default::default() }).is_none());
        let got = m.add(&Pulse { low: 0.12345, energy: 0.5, ..Default::default() }).unwrap();
        assert_eq!(got, [0.123, 0.0, 0.0, 0.7, 0.0, 0.2, 0.5, 0.0, 1.0]);
        // and starts over
        m.add(&Pulse::default());
        m.add(&Pulse::default());
        assert_eq!(m.add(&Pulse::default()).unwrap(), [0.0; 9]);
    }
}
