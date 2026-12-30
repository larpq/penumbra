import { settings } from "../settings";
import { toast } from "../toast";
import type { LookId } from "./looks";

export const setLook = (look: LookId) => settings.set(look === "off" ? { look } : { look, last_look: look });

/** The v key. */
export function toggleLook() {
  const { look, last_look, eco } = settings.get();
  if (eco) return toast("visuals are off in low-usage mode", "info");
  const next = look === "off" ? last_look : "off";
  setLook(next);
  toast(next === "off" ? "visuals off" : `visuals: ${next}`, next === "off" ? "info" : "good");
}
