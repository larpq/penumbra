import { settings } from "../settings";
import { toast } from "../toast";
import type { LookId, Named } from "./looks";
import type { Part } from "./parts";

export const setLook = (look: LookId) => settings.set(look === "off" ? { look } : { look, last_look: look });

/** Switches effects of a look on or off. Without any: back to how it was made. */
export function setParts(look: Named, parts?: Part[], on = true) {
  const { look_parts } = settings.get();
  settings.set({ look_parts: { ...look_parts, [look]: parts && { ...look_parts[look], ...Object.fromEntries(parts.map((p) => [p, on])) } } });
}

/** The v key. */
export function toggleLook() {
  const { look, last_look, eco } = settings.get();
  if (eco) return toast("visuals are off in low-usage mode", "info");
  const next = look === "off" ? last_look : "off";
  setLook(next);
  toast(next === "off" ? "visuals off" : `visuals: ${next}`, next === "off" ? "info" : "good");
}
