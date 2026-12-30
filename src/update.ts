// New versions of penumbra. The native side (src-tauri/src/update.rs) finds,
// checks and installs them; this decides when to look and tells you about it.
import { getVersion } from "@tauri-apps/api/app";
import { invoke } from "@tauri-apps/api/core";
import { errText } from "./api";
import { openExternal } from "./effects";
import { goTop } from "./nav";
import { settings } from "./settings";
import { createStore } from "./store";
import { toast } from "./toast";

const RELEASES = "https://github.com/larpq/penumbra/releases";
const LAST = "penumbra.version";
const HOUR = 3_600_000;

export const update = createStore<{ state: "idle" | "looking" | "latest" | "ready" | "failed"; current: string; next: string; error: string }>({
  state: "idle", current: "", next: "", error: "",
});

/** Looks for a new version and downloads it in the background. */
export async function lookForUpdate(byHand = false) {
  const before = update.get();
  if (before.state === "looking") return;
  update.set({ state: "looking", error: "" });
  try {
    const found = await invoke<{ version: string } | null>("update_fetch", { onExit: settings.get().auto_update });
    if (!found) return update.set({ state: "latest" });
    update.set({ state: "ready", next: found.version });
    if (found.version !== before.next) toast(`penumbra ${found.version} is ready`, "good", { label: "restart now", run: installUpdate });
  } catch (e) {
    // nobody needs to hear that a check in the background failed, for example without internet
    update.set(byHand ? { state: "failed", error: errText(e) } : { state: before.state });
  }
}

export function installUpdate() {
  invoke("update_install").catch((e) => toast(`couldn't install the update: ${errText(e)}`, "bad"));
}

export function installUpdates() {
  getVersion().then((v) => update.set({ current: v })).catch(() => {});
  if (import.meta.env.DEV) return;
  const look = () => {
    if (settings.get().auto_update) lookForUpdate();
  };
  setTimeout(look, 8000);
  setInterval(look, 6 * HOUR);
}

/** Once per version: say what changed. */
export async function greet() {
  const now = await getVersion().catch(() => "");
  const last = localStorage.getItem(LAST);
  if (!now || last === now) return;
  localStorage.setItem(LAST, now);
  if (last) toast(`updated to ${now}`, "good", { label: "what's new", run: () => openExternal(`${RELEASES}/tag/v${now}`) });
  else if (settings.get().look === "off") toast("new: visuals that hit with the music", "good", { label: "pick a look", run: () => goTop({ page: "settings", tab: "visuals" }) });
}
