// Window-level settings: interface zoom, always on top, mini player,
// fullscreen and global hotkeys (work while penumbra is minimized or in the background).
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { getCurrentWindow, LogicalSize, PhysicalPosition } from "@tauri-apps/api/window";
import { register, unregisterAll } from "@tauri-apps/plugin-global-shortcut";
import { errText } from "./api";
import { next, nudgeVolume, previous, togglePlay } from "./player";
import { settings } from "./settings";
import { createStore } from "./store";
import { toast } from "./toast";

export const mini = createStore<{ on: boolean }>({ on: false });
export const full = createStore<{ on: boolean }>({ on: false });
let saved: { w: number; h: number; at: PhysicalPosition; max: boolean; full: boolean } | null = null; // the window to come back to
const MAIN_MIN = new LogicalSize(860, 560);

/** Only the app and nothing else, not even the taskbar. */
export async function toggleFull(on = !full.get().on) {
  if (on && mini.get().on) await toggleMini();
  if (on === full.get().on) return;
  const resized = new Promise((done) => {
    addEventListener("resize", done, { once: true });
    setTimeout(done, 500);
  });
  full.set({ on });
  try {
    await getCurrentWindow().setFullscreen(on);
    await resized;
  } catch (e) {
    full.set({ on: !on });
    toast(`couldn't switch to ${on ? "fullscreen" : "a window"}: ${errText(e)}`, "bad");
  }
}

export async function toggleMini() {
  const win = getCurrentWindow();
  const on = !mini.get().on;
  try {
    if (on) {
      const was = full.get().on;
      if (was) await toggleFull(false);
      const max = await win.isMaximized();
      if (max) await win.unmaximize();
      const f = await win.scaleFactor();
      const size = await win.innerSize();
      saved = { w: size.width / f, h: size.height / f, at: await win.outerPosition(), max, full: was };
      document.documentElement.classList.add("mini");
      await win.setMinSize(new LogicalSize(300, 440));
      await win.setSize(new LogicalSize(340, 640));
    } else {
      await win.setMinSize(MAIN_MIN);
      // A mini player parked in a corner would grow off the screen otherwise.
      if (saved) await win.setPosition(saved.at).catch(() => {});
      await win.setSize(new LogicalSize(saved?.w ?? 1180, saved?.h ?? 740));
      document.documentElement.classList.remove("mini");
      if (saved?.max) await win.toggleMaximize();
    }
    mini.set({ on });
    applyOnTop();
    if (!on && saved?.full) await toggleFull(true);
  } catch (e) {
    document.documentElement.classList.toggle("mini", mini.get().on);
    toast(`couldn't resize the window: ${errText(e)}`, "bad");
  }
}

function applyOnTop() {
  const s = settings.get();
  getCurrentWindow().setAlwaysOnTop(s.on_top || (mini.get().on && s.mini_on_top)).catch(() => {});
}

function applyZoom() {
  getCurrentWebview().setZoom(settings.get().scale).catch(() => {});
}

const GLOBAL: [string, () => unknown][] = [
  ["MediaPlayPause", togglePlay],
  ["MediaTrackNext", next],
  ["MediaTrackPrevious", previous],
  ["CommandOrControl+Alt+Space", togglePlay],
  ["CommandOrControl+Alt+Right", next],
  ["CommandOrControl+Alt+Left", previous],
  ["CommandOrControl+Alt+Up", () => nudgeVolume(settings.get().volume_step)],
  ["CommandOrControl+Alt+Down", () => nudgeVolume(-settings.get().volume_step)],
];
export const GLOBAL_KEYS = ["media keys", "ctrl alt space", "ctrl alt → / ←", "ctrl alt ↑ / ↓"];

async function applyGlobalKeys(announce: boolean) {
  await unregisterAll().catch(() => {});
  if (!settings.get().global_keys) return;
  const taken: string[] = [];
  for (const [key, fn] of GLOBAL) {
    try {
      await register(key, (e) => {
        if (e.state === "Pressed") fn();
      });
    } catch {
      taken.push(key.replace("CommandOrControl+", "ctrl ").replace(/\+/g, " ").toLowerCase());
    }
  }
  if (taken.length) toast(`another app already uses: ${taken.join(", ")}`, "bad");
  else if (announce) toast("global hotkeys on", "good");
}

/** Apply now, then whenever the relevant settings change. */
export function installWindowSettings() {
  let prev = settings.get();
  applyZoom();
  applyOnTop();
  if (prev.global_keys) applyGlobalKeys(false);
  settings.sub(() => {
    const s = settings.get();
    if (s.scale !== prev.scale) applyZoom();
    if (s.on_top !== prev.on_top || s.mini_on_top !== prev.mini_on_top) applyOnTop();
    if (s.global_keys !== prev.global_keys) applyGlobalKeys(true);
    prev = s;
  });
}
