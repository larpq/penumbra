// In-app keyboard shortcuts. Media keys also work while the window is focused,
// and the SDK hands the system media controls (media session) the track.
import { cycleRepeat, livePosition, next, nudgeVolume, player, previous, seek, toggleMute, togglePlay, toggleShuffle } from "./player";
import { goBack, goTop } from "./nav";
import { settings } from "./settings";
import { toggleLook } from "./visuals/switch";
import { full, toggleFull, toggleMini } from "./window";

export const SHORTCUTS: [string, string][] = [
  ["space", "play / pause"],
  ["ctrl →", "next track"],
  ["ctrl ←", "previous track"],
  ["ctrl ↑ / ctrl ↓", "volume up / down"],
  ["→ / ←", "seek (step set in playback)"],
  ["m", "mute"],
  ["s", "shuffle"],
  ["r", "repeat"],
  ["ctrl k  or  /", "search"],
  ["alt ←  or  backspace", "back"],
  ["f11", "fullscreen (esc leaves it too)"],
  ["ctrl m", "mini player"],
  ["v", "visuals on / off"],
];

export function installShortcuts() {
  window.addEventListener("keydown", (e) => {
    const el = e.target as HTMLElement;
    const typing = el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el.isContentEditable;
    const mod = e.ctrlKey || e.metaKey;

    switch (e.key) {
      case "MediaPlayPause":
        e.preventDefault();
        return togglePlay();
      case "MediaTrackNext":
        return next();
      case "MediaTrackPrevious":
        return previous();
      case "F11":
        e.preventDefault();
        if (!e.repeat) toggleFull();
        return;
    }
    if (mod && e.key.toLowerCase() === "m") {
      e.preventDefault();
      toggleMini();
      return;
    }
    if (mod && e.key.toLowerCase() === "k") {
      e.preventDefault();
      goTop({ page: "search" });
      setTimeout(() => document.querySelector<HTMLInputElement>(".search input")?.focus(), 30);
      return;
    }
    if (typing) {
      if (e.key === "Escape") el.blur();
      return;
    }
    if (e.key === "Escape" && full.get().on) return void toggleFull(false);
    if (e.altKey && e.key === "ArrowLeft") return goBack();

    switch (e.key) {
      case " ":
        if (el instanceof HTMLButtonElement) return; // let space click a focused button
        e.preventDefault();
        return togglePlay();
      case "ArrowRight":
        e.preventDefault();
        return mod ? next() : seek(livePosition() + settings.get().seek_step);
      case "ArrowLeft":
        e.preventDefault();
        return mod ? previous() : seek(livePosition() - settings.get().seek_step);
      case "ArrowUp":
        if (mod) {
          e.preventDefault();
          nudgeVolume(settings.get().volume_step);
        }
        return;
      case "ArrowDown":
        if (mod) {
          e.preventDefault();
          nudgeVolume(-settings.get().volume_step);
        }
        return;
      case "Backspace":
        return goBack();
      case "/":
        e.preventDefault();
        goTop({ page: "search" });
        setTimeout(() => document.querySelector<HTMLInputElement>(".search input")?.focus(), 30);
        return;
    }
    if (mod || e.altKey) return;
    switch (e.key.toLowerCase()) {
      case "m":
        return toggleMute();
      case "s":
        return player.get().track && toggleShuffle();
      case "r":
        return player.get().track && cycleRepeat();
      case "v":
        return toggleLook();
    }
  });
}
