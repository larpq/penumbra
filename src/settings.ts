import { createStore } from "./store";
import type { Dye, Ink } from "./visuals/dye";
import { bright, has, LOOKS, type Changed, type LookId } from "./visuals/looks";

export type Accent = "album" | "mono" | "ice" | "violet" | "rose" | "mint" | "amber";

export type Settings = {
  // look
  glass: boolean; // liquid glass surfaces; off = flat oled
  animations: boolean;
  eco: boolean; // low-usage mode: no blur, motion or ambient, slower polling
  dock_magnify: boolean;
  magnetic: boolean;
  spotlight: boolean;
  ambient: boolean;
  accent: Accent; // where glows and the dock get their colour
  strength: number; // 0..1, how strongly that colour shows
  backdrop: number; // 0..1, ambient layer intensity
  drift: boolean; // ambient layer slowly moves
  tilt: boolean; // now-playing cover tilts toward the cursor
  compact: boolean; // denser track lists
  scale: number; // interface zoom
  // visuals (src/visuals)
  look: LookId;
  last_look: LookId; // what the v key switches back on
  look_dye: Partial<Record<LookId, Dye>>; // where each look gets its colour
  look_ink: Partial<Record<LookId, Ink>>; // the colour picked for it
  look_parts: Changed; // which of its effects were switched on or off
  look_power: number; // 0..1, how hard everything hits
  feel_beat: boolean; // follow the sound penumbra is playing (windows)
  beat_delay: number; // ms, for headphones that play late
  flashes: boolean; // bright flashes, off unless asked for
  // sound
  volume_curve: "linear" | "natural";
  volume_step: number; // 0..1 per shortcut press
  // playback
  take_over: boolean; // move playback to penumbra when it starts
  seek_step: number; // ms per arrow press
  refresh: "live" | "balanced" | "saver";
  // window
  on_top: boolean;
  mini_on_top: boolean;
  global_keys: boolean;
  // app
  auto_update: boolean; // fetch new versions in the background
};

const KEY = "penumbra.settings";
export const DEFAULTS: Settings = {
  glass: true,
  animations: true,
  eco: false,
  dock_magnify: true,
  magnetic: true,
  spotlight: true,
  ambient: true,
  accent: "album",
  strength: 0.75,
  backdrop: 0.6,
  drift: true,
  tilt: true,
  compact: false,
  scale: 1,
  look: "off",
  last_look: "hexxed",
  look_dye: {},
  look_ink: {},
  look_parts: {},
  look_power: 0.7,
  feel_beat: true,
  beat_delay: 0,
  flashes: false,
  volume_curve: "natural",
  volume_step: 0.05,
  take_over: false,
  seek_step: 5000,
  refresh: "balanced",
  on_top: false,
  mini_on_top: true,
  global_keys: false,
  auto_update: true,
};

function load(): Settings {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || "{}");
    if (raw.tint === false && !raw.accent) raw.accent = "mono"; // older setting
    delete raw.tint;
    for (const k of ["look", "last_look"]) {
      if (raw[k] === "film") raw[k] = "beast"; // film is gone
      if (raw[k] !== "off" && !(raw[k] in LOOKS)) delete raw[k]; // from a newer version
    }
    return { ...DEFAULTS, ...raw };
  } catch {
    return DEFAULTS;
  }
}

export const settings = createStore<Settings>(load());
settings.sub(() => localStorage.setItem(KEY, JSON.stringify(settings.get())));

/** Settings become classes and variables on <html> so CSS and fx.ts follow them. */
export function applySettingsClasses() {
  const s = settings.get();
  const root = document.documentElement;
  const c = root.classList;
  c.toggle("eco", s.eco);
  c.toggle("no-glass", s.eco || !s.glass);
  c.toggle("no-motion", s.eco || !s.animations);
  c.toggle("no-magnet", s.eco || !s.magnetic);
  c.toggle("no-spot", s.eco || !s.spotlight);
  c.toggle("no-tilt", s.eco || !s.tilt);
  c.toggle("no-drift", s.eco || !s.drift);
  c.toggle("compact", s.compact);
  root.dataset.look = s.eco ? "off" : s.look;
  root.dataset.letters = !s.eco && s.look !== "off" && has(s.look, "letters", s.look_parts) ? s.look : "off";
  root.toggleAttribute("data-day", !s.eco && bright(s.look, s.look_parts));
  root.style.setProperty("--amb", String(0.12 + s.backdrop * 0.5));
}
settings.sub(applySettingsClasses);
