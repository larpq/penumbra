// Sleep timer: pause after a number of minutes, or when the current song ends.
import { livePosition, pause, player } from "./player";
import { createStore } from "./store";
import { toast } from "./toast";

export const sleep = createStore<{ until: number | null; endOfTrack: boolean }>({ until: null, endOfTrack: false });
let timer = 0;
let unsub: (() => void) | null = null;

export function sleepIn(minutes: number) {
  cancelSleep();
  sleep.set({ until: Date.now() + minutes * 60_000, endOfTrack: false });
  timer = window.setTimeout(fire, minutes * 60_000);
  toast(`sleep timer: pausing in ${minutes} min`, "good");
}

export function sleepAfterTrack() {
  cancelSleep();
  sleep.set({ until: null, endOfTrack: true });
  const uri = player.get().track?.uri;
  // Re-arm whenever position or state changes; fire just before the song ends.
  const arm = () => {
    clearTimeout(timer);
    const s = player.get();
    if (s.track?.uri !== uri) return fire(); // skipped ahead: stop now
    if (s.paused || !s.duration) return;
    timer = window.setTimeout(fire, Math.max(0, s.duration - livePosition() - 600));
  };
  unsub = player.sub(arm);
  arm();
  toast("sleep timer: pausing after this song", "good");
}

function fire() {
  cancelSleep();
  pause();
  toast("sleep timer: paused", "info");
}

export function cancelSleep() {
  clearTimeout(timer);
  unsub?.();
  unsub = null;
  sleep.set({ until: null, endOfTrack: false });
}
