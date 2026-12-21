//! Audio effects through Equalizer APO (Windows).
//!
//! Spotify keeps playing the audio itself (so plays still count on Spotify
//! and Last.fm); Equalizer APO processes it at the sound-driver level. All
//! penumbra does is write its own config file, `penumbra.txt`, next to
//! APO's `config.txt` and include it from there. Nothing is captured,
//! recorded or decoded by penumbra.

use serde::{Deserialize, Serialize};
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};

pub const OUR_FILE: &str = "penumbra.txt";
pub const IR_FILE: &str = "penumbra-room.wav";
const INCLUDE: &str = "Include: penumbra.txt";

#[derive(Serialize)]
pub struct Status {
    pub supported: bool,
    pub installed: bool,
    pub config_dir: Option<String>,
    pub writable: bool,
    pub error: Option<String>,
}

#[derive(Deserialize, Clone, Copy)]
pub struct Reverb {
    /// 0..1: small room .. large hall
    pub size: f32,
    /// 0..1: how much reverb against the dry signal
    pub mix: f32,
}

#[cfg(windows)]
pub fn config_dir() -> Option<PathBuf> {
    use winreg::{enums::HKEY_LOCAL_MACHINE, RegKey};
    let from_registry = RegKey::predef(HKEY_LOCAL_MACHINE)
        .open_subkey("SOFTWARE\\EqualizerAPO")
        .ok()
        .and_then(|k| k.get_value::<String, _>("ConfigPath").ok())
        .map(PathBuf::from)
        .filter(|p| p.is_dir());
    from_registry.or_else(|| {
        let pf = std::env::var("ProgramFiles").unwrap_or_else(|_| "C:\\Program Files".into());
        let p = PathBuf::from(pf).join("EqualizerAPO").join("config");
        p.is_dir().then_some(p)
    })
}

#[cfg(not(windows))]
pub fn config_dir() -> Option<PathBuf> {
    None
}

pub fn status() -> Status {
    let supported = cfg!(windows);
    match config_dir() {
        None => Status { supported, installed: false, config_dir: None, writable: false, error: None },
        Some(dir) => {
            // Opening our own file for append changes nothing APO reads.
            let probe = fs::OpenOptions::new().create(true).append(true).open(dir.join(OUR_FILE));
            Status {
                supported,
                installed: true,
                config_dir: Some(dir.display().to_string()),
                writable: probe.is_ok(),
                error: probe.err().map(|e| e.to_string()),
            }
        }
    }
}

/// Write penumbra's config (and the reverb impulse if used) into `dir`,
/// and make sure APO's config.txt includes it.
pub fn apply_in(dir: &Path, config: &str, reverb: Option<Reverb>) -> std::io::Result<()> {
    if let Some(r) = reverb {
        write_atomic(&dir.join(IR_FILE), &room_impulse(r))?;
    }
    write_atomic(&dir.join(OUR_FILE), config.as_bytes())?;
    ensure_include(dir)
}

/// Take penumbra back out of Equalizer APO entirely.
pub fn remove_in(dir: &Path) -> std::io::Result<()> {
    let main = dir.join("config.txt");
    if let Ok(text) = fs::read_to_string(&main) {
        let kept: Vec<&str> = text
            .lines()
            .filter(|l| !l.trim().eq_ignore_ascii_case(INCLUDE) && l.trim() != "# added by penumbra")
            .collect();
        write_atomic(&main, (kept.join("\r\n") + "\r\n").as_bytes())?;
    }
    let _ = fs::remove_file(dir.join(OUR_FILE));
    let _ = fs::remove_file(dir.join(IR_FILE));
    Ok(())
}

fn ensure_include(dir: &Path) -> std::io::Result<()> {
    let main = dir.join("config.txt");
    let text = fs::read(&main).map(|b| String::from_utf8_lossy(&b).into_owned()).unwrap_or_default();
    if text.lines().any(|l| l.trim().eq_ignore_ascii_case(INCLUDE)) {
        return Ok(());
    }
    let mut f = fs::OpenOptions::new().create(true).append(true).open(&main)?;
    let sep = if text.is_empty() || text.ends_with('\n') { "" } else { "\r\n" };
    write!(f, "{sep}# added by penumbra\r\n{INCLUDE}\r\n")
}

/// APO reloads files as soon as they change, so swap them in whole.
fn write_atomic(path: &Path, bytes: &[u8]) -> std::io::Result<()> {
    let tmp = path.with_extension("tmp");
    fs::write(&tmp, bytes)?;
    fs::rename(&tmp, path).or_else(|_| {
        // Some setups refuse renaming over a file APO has open: fall back.
        let r = fs::write(path, bytes);
        let _ = fs::remove_file(&tmp);
        r
    })
}

/// A synthetic room: the dry signal as a unit impulse, then a pre-delay and
/// a decaying, darkening stereo noise tail. Convolution in APO is fully wet,
/// so the dry impulse is what keeps the original sound in the mix.
pub fn room_impulse(r: Reverb) -> Vec<u8> {
    const RATE: u32 = 48_000;
    let size = r.size.clamp(0.0, 1.0);
    let mix = r.mix.clamp(0.0, 1.0);
    let decay = 0.35 + size * 3.0; // seconds to -60 dB
    let predelay = ((0.006 + size * 0.03) * RATE as f32) as usize;
    let len = predelay + (decay * 1.1 * RATE as f32) as usize;

    let mut seed: u32 = 0x9e37_79b9;
    let mut noise = || {
        seed ^= seed << 13;
        seed ^= seed >> 17;
        seed ^= seed << 5;
        (seed as f32 / u32::MAX as f32) * 2.0 - 1.0
    };
    let mut tail = [vec![0f32; len], vec![0f32; len]];
    let mut energy = 0f32;
    for ch in tail.iter_mut() {
        let mut lp = 0f32;
        for (i, s) in ch.iter_mut().enumerate().skip(predelay) {
            let t = (i - predelay) as f32 / RATE as f32;
            // Larger rooms lose highs faster.
            let a = 0.55 - 0.4 * (t / decay).min(1.0) - size * 0.1;
            lp += a.max(0.05) * (noise() - lp);
            *s = lp * (-6.9 * t / decay).exp();
            energy += *s * *s;
        }
    }
    let wet = if energy > 0.0 { mix * 0.8 / (energy / 2.0).sqrt() } else { 0.0 };
    let dry = 1.0 - mix * 0.45;

    // 32-bit float stereo WAV.
    let frames = len as u32;
    let data_len = frames * 2 * 4;
    let mut out = Vec::with_capacity(44 + data_len as usize);
    out.extend_from_slice(b"RIFF");
    out.extend_from_slice(&(36 + data_len).to_le_bytes());
    out.extend_from_slice(b"WAVEfmt ");
    out.extend_from_slice(&16u32.to_le_bytes());
    out.extend_from_slice(&3u16.to_le_bytes()); // IEEE float
    out.extend_from_slice(&2u16.to_le_bytes());
    out.extend_from_slice(&RATE.to_le_bytes());
    out.extend_from_slice(&(RATE * 8).to_le_bytes());
    out.extend_from_slice(&8u16.to_le_bytes());
    out.extend_from_slice(&32u16.to_le_bytes());
    out.extend_from_slice(b"data");
    out.extend_from_slice(&data_len.to_le_bytes());
    for i in 0..len {
        for ch in &tail {
            let s = if i == 0 { dry } else { ch[i] * wet };
            out.extend_from_slice(&s.clamp(-1.0, 1.0).to_le_bytes());
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tmpdir() -> PathBuf {
        let d = std::env::temp_dir().join(format!("penumbra-apo-{}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(&d).unwrap();
        d
    }

    #[test]
    fn includes_once_and_removes_cleanly() {
        let d = tmpdir();
        fs::write(d.join("config.txt"), "Preamp: -3 dB\r\nInclude: example.txt").unwrap();
        apply_in(&d, "GraphicEQ: 31 3", None).unwrap();
        apply_in(&d, "GraphicEQ: 31 4", Some(Reverb { size: 0.5, mix: 0.3 })).unwrap();
        let main = fs::read_to_string(d.join("config.txt")).unwrap();
        assert_eq!(main.matches(INCLUDE).count(), 1);
        assert!(main.starts_with("Preamp: -3 dB\r\nInclude: example.txt\r\n"));
        assert_eq!(fs::read_to_string(d.join(OUR_FILE)).unwrap(), "GraphicEQ: 31 4");
        assert!(d.join(IR_FILE).exists());
        remove_in(&d).unwrap();
        let main = fs::read_to_string(d.join("config.txt")).unwrap();
        assert!(!main.contains("penumbra"));
        assert!(main.contains("Include: example.txt"));
        assert!(!d.join(OUR_FILE).exists());
    }

    #[test]
    fn impulse_is_a_valid_wav_with_dry_first() {
        let w = room_impulse(Reverb { size: 0.4, mix: 0.3 });
        assert_eq!(&w[0..4], b"RIFF");
        assert_eq!(&w[8..12], b"WAVE");
        let dry = f32::from_le_bytes(w[44..48].try_into().unwrap());
        assert!((dry - (1.0 - 0.3 * 0.45)).abs() < 1e-6);
        let peak = w[44..].chunks(4).skip(2).map(|c| f32::from_le_bytes(c.try_into().unwrap()).abs()).fold(0f32, f32::max);
        assert!(peak < 0.2, "tail peak {peak}");
    }
}
