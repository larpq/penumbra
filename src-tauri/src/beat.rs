//! Turns sound into a handful of numbers the visuals can move with: how much
//! bass, body and air there is right now, and when a kick, a clap or a hi-hat
//! lands. Works on a stream, a few milliseconds at a time, and keeps no audio.

/// What the interface gets, once per [`HOP`].
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Pulse {
    /// 0..1 against how loud this band has been lately, so quiet songs move too.
    pub low: f32,
    pub mid: f32,
    pub high: f32,
    /// 0 most of the time; how hard the hit was (0..1] on the step where one lands.
    pub kick: f32,
    pub clap: f32,
    pub hat: f32,
    /// Slow: how full the music has been over the last few seconds, 0..1.
    pub energy: f32,
    /// The bass came back after a break.
    pub drop: bool,
    /// Plain loudness, 0..1. Zero means silence.
    pub level: f32,
}

/// Seconds between pulses.
const HOP: f32 = 0.005;

#[derive(Clone, Copy, Default)]
struct Biquad {
    b: [f32; 3],
    a: [f32; 2],
    z: [f32; 2],
}

impl Biquad {
    fn new(rate: f32, hz: f32, q: f32, high: bool) -> Self {
        let w = 2.0 * std::f32::consts::PI * (hz / rate).min(0.49);
        let (s, c) = w.sin_cos();
        let al = s / (2.0 * q);
        let n = 1.0 / (1.0 + al);
        let k = if high { (1.0 + c) / 2.0 } else { (1.0 - c) / 2.0 };
        let mid = if high { -2.0 * k } else { 2.0 * k };
        Self { b: [k * n, mid * n, k * n], a: [-2.0 * c * n, (1.0 - al) * n], z: [0.0; 2] }
    }
    #[inline]
    fn run(&mut self, x: f32) -> f32 {
        let y = self.b[0] * x + self.z[0];
        self.z[0] = self.b[1] * x - self.a[0] * y + self.z[1];
        self.z[1] = self.b[2] * x - self.a[1] * y;
        y
    }
}

/// One slice of the spectrum: its loudness, and sudden rises in it.
struct Band {
    f: [Biquad; 4],
    sum: f32,
    /// Energy of the last few steps, for a window a little longer than one bass wave.
    win: Vec<f32>,
    at: usize,
    /// Loudest it has been lately.
    top: f32,
    past: [f32; 8],
    /// Running mean and spread of the rises, so the bar for a hit follows the song.
    mean: f32,
    dev: f32,
    rise: f32,
    now: f32,
}

impl Band {
    fn new(rate: f32, lo: f32, hi: Option<f32>, steps: usize) -> Self {
        let q = [0.541, 1.307]; // two of these make a clean fourth-order slope
        let hp = |i: usize| Biquad::new(rate, lo, q[i], true);
        let lp = |i: usize| hi.map_or(Biquad { b: [1.0, 0.0, 0.0], ..Default::default() }, |h| Biquad::new(rate, h, q[i], false));
        Self { f: [hp(0), hp(1), lp(0), lp(1)], sum: 0.0, win: vec![0.0; steps], at: 0, top: 1e-3, past: [0.0; 8], mean: 0.0, dev: 0.0, rise: 0.0, now: 0.0 }
    }
    #[inline]
    fn feed(&mut self, x: f32) {
        let y = self.f.iter_mut().fold(x, |x, f| f.run(x));
        self.sum += y * y;
    }
    fn step(&mut self, n: f32) {
        let k = self.win.len();
        self.win[self.at] = self.sum / n;
        self.at = (self.at + 1) % k;
        self.sum = 0.0;
        let a = (self.win.iter().sum::<f32>() / k as f32).sqrt();
        self.top = (self.top * (1.0 - HOP / 9.0)).max(a).max(2e-4);
        self.now = a / self.top;
        // How far above the quietest of the last 20 to 40 ms.
        let floor = self.past[3..].iter().copied().fold(1.0, f32::min);
        self.rise = (self.now - floor).max(0.0);
        self.past.copy_within(0..7, 1);
        self.past[0] = self.now;
        let c = HOP / 1.4;
        self.dev += ((self.rise - self.mean).abs() - self.dev) * c;
        self.mean += (self.rise - self.mean) * c;
    }
}

/// Waits for a rise to pass the bar, then a moment longer to see how hard it is.
struct Hit {
    gap: f32,
    bar: f32,
    wait: f32,
    since: f32,
    held: f32,
    best: f32,
    armed: bool,
    /// How hard this song usually hits. Much weaker rises are voices and noise.
    usual: f32,
}

impl Hit {
    fn new(gap: f32, bar: f32, wait: f32) -> Self {
        Self { gap, bar, wait, since: 1.0, held: 0.0, best: 0.0, armed: true, usual: bar }
    }
    fn step(&mut self, rise: f32, mean: f32, dev: f32) -> f32 {
        self.since += HOP;
        let bar = (mean + dev * 2.2).max(self.bar);
        if self.best > 0.0 {
            // In the middle of an attack: fire when it stops growing.
            self.held += HOP;
            if rise > self.best && self.held < self.wait {
                self.best = rise;
                return 0.0;
            }
            let s = self.best.max(rise);
            self.best = 0.0;
            self.armed = false;
            self.usual += (s - self.usual) * if s > self.usual { 0.30 } else { 0.06 };
            if s < self.usual * 0.62 {
                return 0.0;
            }
            self.since = 0.0;
            return (s / self.usual * 0.75).clamp(0.1, 1.0);
        }
        if rise < bar * 0.6 {
            self.armed = true;
        }
        if self.armed && rise > bar && self.since > self.gap {
            self.best = rise;
            self.held = 0.0;
        }
        0.0
    }
}

pub struct Analyzer {
    low: Band,
    body: Band,
    mid: Band,
    high: Band,
    kick: Hit,
    clap: Hit,
    hat: Hit,
    n: usize,
    hop: usize,
    sum: f32,
    level: f32,
    top: f32,
    /// Power of everything and of the bass alone: right now, and over the last few seconds.
    now: [f32; 2],
    lately: [f32; 2],
    playing: f32,
    since_hit: f32,
    since_drop: f32,
    out: Vec<Pulse>,
}

impl Analyzer {
    pub fn new(rate: f32) -> Self {
        Self {
            low: Band::new(rate, 28.0, Some(125.0), 3),
            body: Band::new(rate, 130.0, Some(420.0), 2),
            mid: Band::new(rate, 1100.0, Some(5200.0), 2),
            high: Band::new(rate, 7500.0, None, 1),
            kick: Hit::new(0.11, 0.18, 0.012),
            clap: Hit::new(0.10, 0.20, 0.012),
            hat: Hit::new(0.06, 0.20, 0.006),
            n: 0,
            hop: (rate * HOP).round() as usize,
            sum: 0.0,
            level: 0.0,
            top: 1e-3,
            now: [0.0; 2],
            lately: [0.0; 2],
            playing: 0.0,
            since_hit: 1.0,
            since_drop: 99.0,
            out: Vec::with_capacity(8),
        }
    }

    /// Feed mono samples; returns one pulse for every step that got completed.
    pub fn push(&mut self, x: &[f32]) -> &[Pulse] {
        self.out.clear();
        for &s in x {
            self.low.feed(s);
            self.body.feed(s);
            self.mid.feed(s);
            self.high.feed(s);
            self.sum += s * s;
            self.n += 1;
            if self.n == self.hop {
                self.n = 0;
                let p = self.step();
                self.out.push(p);
            }
        }
        &self.out
    }

    fn step(&mut self) -> Pulse {
        let n = self.hop as f32;
        let rms = (self.sum / n).sqrt();
        self.sum = 0.0;
        self.level += (rms - self.level) * if rms > self.level { 0.5 } else { 0.06 };
        for b in [&mut self.low, &mut self.body, &mut self.mid, &mut self.high] {
            b.step(n);
        }
        let silent = self.level < 1e-4;
        // A kick is a rise in the bass; the knock above it helps when a long bass note is already ringing.
        let k = self.low.rise + self.body.rise * 0.35;
        let kick = self.kick.step(k, self.low.mean + self.body.mean * 0.35, self.low.dev + self.body.dev * 0.35);
        let c = self.mid.rise * 0.8 + self.high.rise * 0.2;
        let clap = self.clap.step(c, self.mid.mean, self.mid.dev);
        let hat = self.hat.step(self.high.rise, self.high.mean, self.high.dev);

        // A drop: the bass was gone for a couple of seconds and comes back hard, and it takes over.
        let bass = self.low.win.iter().sum::<f32>() / self.low.win.len() as f32;
        for (i, p) in [rms * rms, bass].into_iter().enumerate() {
            self.now[i] += (p - self.now[i]) * (HOP / 0.045);
            self.lately[i] += (p - self.lately[i]) * (HOP / 1.3);
        }
        self.playing = if silent { 0.0 } else { self.playing + HOP };
        self.since_hit = if kick > 0.0 || clap > 0.0 { 0.0 } else { self.since_hit + HOP };
        self.since_drop += HOP;
        let share = |p: &[f32; 2]| (p[1] / p[0].max(1e-12)).sqrt();
        let drop = self.since_hit < 0.05
            && self.playing > 1.6
            && self.since_drop > 5.0
            && self.now[0] > self.lately[0] * 2.8
            && self.now[1] > self.lately[1] * 8.0
            && share(&self.now) > 0.62;
        if drop {
            self.since_drop = 0.0;
        }
        self.top = (self.top * (1.0 - HOP / 20.0)).max(self.level).max(1e-3);
        let z = |v: f32| if silent { 0.0 } else { v };
        Pulse {
            low: z(self.low.now),
            mid: z(self.mid.now),
            high: z(self.high.now),
            kick: z(kick),
            clap: z(clap),
            hat: z(hat),
            energy: z(((self.lately[0].sqrt() / self.top) * 1.25).min(1.0)),
            drop,
            level: (self.level * 3.0).min(1.0),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const RATE: f32 = 48_000.0;

    /// Noise that is the same on every run.
    struct Noise(u32);
    impl Noise {
        fn next(&mut self) -> f32 {
            self.0 ^= self.0 << 13;
            self.0 ^= self.0 >> 17;
            self.0 ^= self.0 << 5;
            self.0 as f32 / u32::MAX as f32 * 2.0 - 1.0
        }
    }
    /// `at`: seconds since the start of the sound; a falling sine, like a drum machine's kick.
    fn kick(at: f32) -> f32 {
        if at < 0.0 { return 0.0; }
        (2.0 * std::f32::consts::PI * (50.0 * at + 90.0 * 0.03 * (1.0 - (-at / 0.03).exp()))).sin() * (-at / 0.12).exp()
    }
    /// Renders `secs` of sound and collects (time, pulse) for everything that lands.
    fn run(secs: f32, mut sound: impl FnMut(f32) -> f32) -> Vec<(f32, Pulse)> {
        let mut a = Analyzer::new(RATE);
        let x: Vec<f32> = (0..(secs * RATE) as usize).map(|i| sound(i as f32 / RATE)).collect();
        let mut out = vec![];
        for c in x.chunks(480) {
            for p in a.push(c) {
                out.push((out.len() as f32 * HOP + HOP, *p));
            }
        }
        out
    }
    fn times(p: &[(f32, Pulse)], f: impl Fn(&Pulse) -> bool) -> Vec<f32> {
        p.iter().filter(|(_, p)| f(p)).map(|(t, _)| *t).collect()
    }

    #[test]
    fn finds_every_kick_once_and_soon() {
        let p = run(8.0, |t| kick(t % 0.5) * 0.7);
        let got = times(&p, |p| p.kick > 0.0);
        let late: Vec<f32> = got.iter().filter(|t| **t > 1.0).map(|t| t % 0.5).collect();
        assert_eq!(late.len(), 14, "{got:?}");
        assert!(late.iter().all(|t| *t < 0.06), "{late:?}");
    }

    #[test]
    fn tells_claps_from_kicks() {
        let mut n = Noise(7);
        // kicks on the beat, a burst of noise between them
        let p = run(8.0, |t| {
            let c = (t + 0.25) % 0.5;
            kick(t % 0.5) * 0.6 + n.next() * 0.35 * (-c / 0.05).exp()
        });
        let claps: Vec<f32> = times(&p, |p| p.clap > 0.0).into_iter().filter(|t| *t > 1.0).collect();
        let right = claps.iter().filter(|t| (**t + 0.25) % 0.5 < 0.05).count();
        assert!(right >= 13, "{claps:?}");
        assert!(claps.len() - right <= 1, "{claps:?}");
    }

    #[test]
    fn calls_the_drop_when_the_bass_comes_back() {
        let mut n = Noise(3);
        let p = run(16.0, |t| {
            let air = n.next() * 0.03;
            // full, then eight seconds with only air and a quiet chord, then full again
            if t < 4.0 || t > 12.0 { kick(t % 0.4) * 0.8 + air } else { (t * 440.0 * 6.283).sin() * 0.04 + air }
        });
        let drops = times(&p, |p| p.drop);
        assert_eq!(drops.len(), 1, "{drops:?}");
        assert!((12.0..12.1).contains(&drops[0]), "{drops:?}");
    }

    #[test]
    fn stays_still_in_silence_and_moves_for_quiet_songs() {
        assert!(run(2.0, |_| 0.0).iter().all(|(_, p)| *p == Pulse::default()));
        let p = run(6.0, |t| kick(t % 0.5) * 0.02);
        assert!(times(&p, |p| p.kick > 0.0).len() >= 9);
        assert!(p.iter().any(|(t, p)| *t > 3.0 && p.low > 0.8));
    }
}
