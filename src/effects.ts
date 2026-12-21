// Audio effects through Equalizer APO. Spotify plays the audio as usual
// (plays still count on Spotify and Last.fm); APO processes it at the
// sound-driver level from a config file penumbra writes. See src-tauri/src/apo.rs.
import { invoke } from "@tauri-apps/api/core";
import { errText } from "./api";
import { isLocal, player } from "./player";
import { createStore } from "./store";

export const BANDS = [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
export const BAND_LABELS = ["31", "62", "125", "250", "500", "1k", "2k", "4k", "8k", "16k"];

export type Fx = {
  on: boolean;
  bands: number[]; // dB, -12..12, one per BANDS entry
  bass: number; // low-shelf boost, 0..12 dB
  reverb: number; // 0..1 mix
  room: number; // 0..1 size
  width: number; // 0..2, 1 = unchanged
  preamp: number; // dB, -12..0, on top of auto
  auto_preamp: boolean; // keep boosts from clipping
  only_playing: boolean; // effects only while penumbra is the device playing
  preset: string | null;
};
type Shape = Omit<Fx, "on" | "only_playing" | "preset" | "auto_preamp">;

const flat = (): number[] => BANDS.map(() => 0);
const base: Shape = { bands: flat(), bass: 0, reverb: 0, room: 0.5, width: 1, preamp: 0 };
export const PRESETS: [string, Shape][] = [
  ["flat", base],
  ["bass boost", { ...base, bass: 6, bands: [3, 2, 1, 0, 0, 0, 0, 0, 0, 0] }],
  ["deep bass", { ...base, bass: 10, bands: [5, 4, 2, 0, -1, 0, 0, 0, 0, 0] }],
  ["loudness", { ...base, bands: [5, 4, 2, 0, -1, -1, 0, 2, 4, 4] }],
  ["vocal", { ...base, bands: [-2, -2, -1, 0, 2, 4, 4, 3, 1, 0] }],
  ["treble", { ...base, bands: [0, 0, 0, 0, 0, 1, 2, 4, 5, 6] }],
  ["warm", { ...base, bands: [2, 2, 2, 1, 0, 0, -1, -2, -2, -3] }],
  ["night", { ...base, bands: [-4, -3, -2, 0, 0, 1, 1, 0, -1, -2], preamp: -3 }],
  ["small room", { ...base, reverb: 0.18, room: 0.25 }],
  ["concert hall", { ...base, reverb: 0.35, room: 0.85, width: 1.15, bands: [1, 1, 0, 0, 0, 0, 0, 1, 1, 0] }],
  ["wide", { ...base, width: 1.5 }],
];

const KEY = "penumbra.fx";
const CUSTOM = "penumbra.fx.presets";
const DEFAULT: Fx = { ...base, on: false, auto_preamp: true, only_playing: true, preset: "flat" };

function load<T>(key: string, fallback: T): T {
  try {
    return { ...fallback, ...JSON.parse(localStorage.getItem(key) || "null") } as T;
  } catch {
    return fallback;
  }
}

export const fx = createStore<Fx>(load(KEY, DEFAULT));
fx.sub(() => localStorage.setItem(KEY, JSON.stringify(fx.get())));

export const custom = createStore<{ list: [string, Shape][] }>({ list: JSON.parse(localStorage.getItem(CUSTOM) || "[]") });
custom.sub(() => localStorage.setItem(CUSTOM, JSON.stringify(custom.get().list)));

const shapeOf = (f: Fx): Shape => ({ bands: [...f.bands], bass: f.bass, reverb: f.reverb, room: f.room, width: f.width, preamp: f.preamp });
export function usePreset(name: string, shape: Shape) {
  fx.set({ ...shapeOf({ ...DEFAULT, ...shape } as Fx), preset: name });
}
export function savePreset(name: string) {
  name = name.trim().toLowerCase();
  if (!name) return;
  const list = custom.get().list.filter(([n]) => n !== name);
  custom.set({ list: [...list, [name, shapeOf(fx.get())]] });
  fx.set({ preset: name });
}
export function deletePreset(name: string) {
  custom.set({ list: custom.get().list.filter(([n]) => n !== name) });
  if (fx.get().preset === name) fx.set({ preset: null });
}
/** Any manual change detaches from the named preset. */
export function tweak(p: Partial<Shape>) {
  fx.set({ ...p, preset: null });
}

/** Approximate response at `f` Hz, for drawing the curve. */
export function responseAt(f: Fx, hz: number) {
  // Interpolate the graphic EQ on a log axis, like APO does.
  const x = Math.log2(hz);
  const xs = BANDS.map(Math.log2);
  let g = f.bands[0];
  if (x >= xs[xs.length - 1]) g = f.bands[f.bands.length - 1];
  else
    for (let i = 0; i < xs.length - 1; i++)
      if (x >= xs[i] && x <= xs[i + 1]) {
        const t = (x - xs[i]) / (xs[i + 1] - xs[i]);
        const s = t * t * (3 - 2 * t);
        g = f.bands[i] + (f.bands[i + 1] - f.bands[i]) * s;
      }
  const shelf = f.bass / Math.sqrt(1 + (hz / 100) ** 4);
  return g + shelf;
}

function autoPreamp(f: Fx) {
  let peak = 0;
  for (let hz = 20; hz <= 20000; hz *= 1.12) peak = Math.max(peak, responseAt(f, hz));
  const widen = f.width > 1 ? 20 * Math.log10(f.width) : 0;
  return -Math.min(15, peak + widen + (f.reverb > 0 ? 1 : 0));
}

const r1 = (n: number) => Math.round(n * 10) / 10;

/** The Equalizer APO config for these settings. */
export function buildConfig(f: Fx, active: boolean) {
  const lines = ["# written by penumbra. change it in penumbra's effects tab; edits here get overwritten."];
  if (!active) return lines.concat("# effects are off").join("\r\n") + "\r\n";
  const pre = (f.auto_preamp ? autoPreamp(f) : 0) + f.preamp;
  if (pre !== 0) lines.push(`Preamp: ${r1(pre)} dB`);
  if (f.bands.some((b) => b !== 0)) lines.push("GraphicEQ: " + BANDS.map((hz, i) => `${hz} ${r1(f.bands[i])}`).join("; "));
  if (f.bass > 0) lines.push(`Filter: ON LS Fc 100 Hz Gain ${r1(f.bass)} dB`);
  if (Math.abs(f.width - 1) > 0.01) {
    // Mid/side width: each side keeps itself and adds (or removes) some of the other.
    const a = ((1 + f.width) / 2).toFixed(3);
    const b = (1 - f.width) / 2;
    const term = (ch: string) => `${b < 0 ? "-" : "+"}${Math.abs(b).toFixed(3)}*${ch}`;
    lines.push(`Copy: L=${a}*L${term("R")} R=${a}*R${term("L")}`);
  }
  if (f.reverb > 0.005) lines.push("Convolution: penumbra-room.wav");
  return lines.join("\r\n") + "\r\n";
}

// ---- Applying ------------------------------------------------------------

export type ApoStatus = { supported: boolean; installed: boolean; config_dir: string | null; writable: boolean; error: string | null };
export const apo = createStore<{ status: ApoStatus | null; active: boolean; error: string | null }>({ status: null, active: false, error: null });

export async function checkApo() {
  try {
    const status = await invoke<ApoStatus>("fx_status");
    apo.set({ status });
    if (status.installed && status.writable) schedule();
  } catch (e) {
    apo.set({ status: { supported: false, installed: false, config_dir: null, writable: false, error: errText(e) } });
  }
}

let timer = 0;
let lastWritten = "";
let lastIr = "";

function wanted() {
  const f = fx.get();
  if (!f.on) return false;
  if (!f.only_playing) return true;
  const p = player.get();
  return isLocal() && !p.paused;
}

function schedule() {
  clearTimeout(timer);
  timer = window.setTimeout(apply, 120);
}

async function apply() {
  const st = apo.get().status;
  if (!st?.installed || !st.writable) return;
  const f = fx.get();
  const active = wanted();
  const config = buildConfig(f, active);
  const irKey = active && f.reverb > 0.005 ? `${r1(f.room)}:${r1(f.reverb)}` : "";
  if (config === lastWritten && irKey === lastIr) return;
  try {
    await invoke("fx_apply", {
      config,
      reverb: irKey && irKey !== lastIr ? { size: f.room, mix: f.reverb } : null,
      clearOnExit: f.only_playing,
    });
    lastWritten = config;
    lastIr = irKey;
    apo.set({ active, error: null });
  } catch (e) {
    apo.set({ error: errText(e) });
  }
}

export async function removeFromApo() {
  await invoke("fx_remove");
  lastWritten = lastIr = "";
  fx.set({ on: false });
  apo.set({ active: false });
}

export const openExternal = (url: string) => invoke("open_external", { url }).catch(() => {});

/** Start following settings and playback. Call once after sign-in. */
export function installEffects() {
  checkApo();
  fx.sub(schedule);
  let prev = wanted();
  player.sub(() => {
    const w = wanted();
    if (w !== prev) {
      prev = w;
      schedule();
    }
  });
}
