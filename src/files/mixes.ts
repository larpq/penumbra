// Playlists made of files. Each is an .m3u8 in penumbra's data folder, so any other
// player can open them. They hold no spotify songs: its rules don't allow mixing
// them with other music (developer policy, section III).
import { invoke } from "@tauri-apps/api/core";
import { errText } from "../api";
import { createStore } from "../store";
import { toast } from "../toast";
import { byName, parent } from "./files";

export type Mix = { id: string; name: string; count: number; first: string[] };
export const mixes = createStore<{ all: Mix[] | null }>({ all: null });
/** The songs a playlist's cover is made of: the first ones of up to four folders. */
export function fronts(songs: string[]) {
  const dirs = new Set<string>();
  return songs.filter((p) => dirs.size < 4 && !dirs.has(parent(p)) && dirs.add(parent(p)));
}
const sorted = (all: Mix[]) => all.sort((a, b) => byName(a.name, b.name));

export const loadMixes = () =>
  invoke<Mix[]>("mix_all").then(
    (all) => mixes.set({ all: sorted(all) }),
    (e) => {
      mixes.set({ all: mixes.get().all ?? [] });
      toast(errText(e), "bad");
    },
  );
export const openMix = (id: string) => invoke<[string, string[]]>("mix_open", { id });

/** Tells whether it worked. */
export async function saveMix(id: string, name: string, songs: string[]) {
  try {
    await invoke("mix_save", { id, name, songs });
  } catch (e) {
    toast(errText(e), "bad");
    return false;
  }
  const mix = { id, name, count: songs.length, first: fronts(songs) };
  mixes.set((s) => ({ all: sorted([...(s.all ?? []).filter((m) => m.id !== id), mix]) }));
  return true;
}

export async function newMix(name: string, songs: string[] = []) {
  const id = crypto.randomUUID();
  return (await saveMix(id, name, songs)) ? id : null;
}

/** Adds what isn't in there yet. */
export async function addTo(mix: Mix, songs: string[]) {
  try {
    const [name, old] = await openMix(mix.id);
    const have = new Set(old);
    const more = [...new Set(songs)].filter((p) => !have.has(p));
    const twice = songs.length - more.length;
    if (!more.length) return toast(songs.length === 1 ? `it's in "${name}" already` : `they're all in "${name}" already`, "info");
    if (await saveMix(mix.id, name, [...old, ...more])) toast(`added ${more.length === 1 ? "a song" : `${more.length} songs`} to "${name}"${twice ? `, ${twice} ${twice === 1 ? "was" : "were"} in it already` : ""}`, "good");
  } catch (e) {
    toast(errText(e), "bad");
  }
}

export async function deleteMix(id: string) {
  try {
    await invoke("mix_delete", { id });
    mixes.set((s) => ({ all: (s.all ?? []).filter((m) => m.id !== id) }));
    return true;
  } catch (e) {
    toast(errText(e), "bad");
    return false;
  }
}
