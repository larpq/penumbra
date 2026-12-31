// Music files on this computer: the folder they're in, what's in it, their tags
// and covers. A folder is read when it's opened, and a song's tags and cover when
// its row is on screen, so a huge collection costs nothing until you look at it.
// The desktop side is src-tauri/src/files.rs.
import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { useEffect } from "react";
import { errText } from "../api";
import { createStore } from "../store";
import { toast } from "../toast";
import type { Img, Track } from "../types";

export type Song = { path: string; at: number }; // at: when the file was last changed
export type Listing = { folders: string[]; songs: Song[] };
export type Tags = { title: string | null; artist: string | null; album: string | null; ms: number };

// ---- Paths ------------------------------------------------------------------

const sepOf = (path: string) => (path.includes("\\") ? "\\" : "/");
export const join = (dir: string, name: string) => (/[\\/]$/.test(dir) ? dir + name : dir + sepOf(dir) + name);
export const base = (path: string) => path.split(/[\\/]/).filter(Boolean).pop() ?? path;
export const stem = (path: string) => base(path).replace(/\.[a-z0-9]{1,5}$/i, "");
export const parent = (path: string) => {
  const cut = path.replace(/[\\/][^\\/]*$/, "");
  return /^[a-z]:$/i.test(cut) ? cut + "\\" : cut || "/";
};
export const within = (dir: string, path: string) => path === dir || path.startsWith(/[\\/]$/.test(dir) ? dir : dir + sepOf(dir));
/** The folders from `root` down to `path`, both included. */
export function trail(root: string, path: string) {
  const out = [path];
  while (out[0] !== root && within(root, out[0]) && out.length < 64) out.unshift(parent(out[0]));
  return out[0] === root ? out : [root];
}

/** The way a file explorer sorts: 2 comes before 10, capitals don't matter. */
const order = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
export const byName = (a: string, b: string) => order.compare(a, b);

const OTHERS = /\.(wma|ape|wv|alac|aiff?)$/i;
/** Kinds of files the webview has no decoder for. */
export const playable = (path: string) => !OTHERS.test(path);

// ---- The folder ---------------------------------------------------------------

export type Root = { path: string; there: boolean };
export const root = createStore<{ is: Root | null | undefined }>({ is: undefined }); // undefined: not asked yet

export const findRoot = () => invoke<Root | null>("files_folder").then((is) => root.set({ is: is ?? null }), () => root.set({ is: null }));

export async function pickRoot() {
  try {
    const is = await invoke<Root | null>("files_pick");
    if (is) root.set({ is });
    return is;
  } catch (e) {
    toast(errText(e), "bad");
    return null;
  }
}

// The last few folders, so going back shows them at once while they're read again.
const seen = new Map<string, Listing>();
export const lastSeen = (path: string) => seen.get(path);

export async function openFolder(path: string): Promise<Listing> {
  const r = await invoke<{ folders: string[]; songs: [string, number, number][] }>("files_open", { path });
  const l = { folders: r.folders.sort(byName).map((n) => join(path, n)), songs: r.songs.sort((a, b) => byName(a[0], b[0])).map(([n, , at]) => ({ path: join(path, n), at })) };
  for (const s of l.songs) if (known.get(s.path)?.at !== s.at) known.delete(s.path); // changed since
  seen.delete(path);
  seen.set(path, l);
  if (seen.size > 12) seen.delete(seen.keys().next().value!);
  return l;
}

/** Everything in a folder and the ones inside it, the way you'd go through them. Only paths. */
export async function below(path: string) {
  const all = await invoke<string[]>("files_below", { path });
  // songs of a folder come before the folders inside it
  const dirs = new Map<string, string[]>();
  for (const p of all) {
    const d = parent(p);
    dirs.get(d)?.push(p) ?? dirs.set(d, [p]);
  }
  return [...dirs.keys()].sort(byName).flatMap((d) => dirs.get(d)!.sort(byName)).filter(playable);
}
export const find = (path: string, words: string) => invoke<string[]>("files_find", { path, words }).then((l) => l.sort(byName));
export const reveal = (path: string) => invoke("files_show", { path }).catch((e) => toast(errText(e), "bad"));

// ---- Songs and covers -----------------------------------------------------------

const url = () => convertFileSrc("", "files");
export const songUrl = (path: string) => `${url()}song/${encodeURIComponent(path)}`;
export const coverUrl = (path: string, px: number) => `${url()}cover/${px}/${encodeURIComponent(path)}`;
export const covers = (path: string): Img[] => [640, 300, 96].map((px) => ({ url: coverUrl(path, px), width: px, height: px }));

/** null: there's no such file any more. */
type Known = { tags: Tags | null; at: number };
const known = new Map<string, Known>();
const fresh = createStore<{ n: number }>({ n: 0 });
export const tagsOf = (path: string): Tags | null | undefined => known.get(path)?.tags;

async function fetchTags(paths: string[], at: (path: string) => number) {
  const found = await invoke<(Tags | null)[]>("files_tags", { paths });
  paths.forEach((p, i) => known.set(p, { tags: found[i] ?? null, at: at(p) }));
  while (known.size > 20_000) known.delete(known.keys().next().value!);
  fresh.set((s) => ({ n: s.n + 1 }));
}

/** One song's tags, asked for if they aren't here yet. */
export async function needTags(path: string) {
  if (!known.has(path)) await fetchTags([path], () => 0).catch(() => {});
  return tagsOf(path);
}

/**
 * The tags of the rows on screen, by path. They're asked for a little later: rows
 * that fly by while scrolling aren't worth it.
 */
export function useTags(songs: Song[]): (path: string) => Tags | null | undefined {
  fresh.use((s) => s.n);
  const missing = songs.filter((s) => !known.has(s.path));
  const key = missing.length ? missing[0].path + missing.length + missing[missing.length - 1].path : "";
  useEffect(() => {
    if (!missing.length) return;
    let live = true;
    const t = setTimeout(async () => {
      // the top ones first, in handfuls, so the rows fill up while it reads
      for (let i = 0; i < missing.length && live; i += 12) {
        const some = missing.slice(i, i + 12);
        const ats = new Map(some.map((s) => [s.path, s.at]));
        await fetchTags([...ats.keys()], (p) => ats.get(p) ?? 0).catch(() => (live = false));
      }
    }, 90);
    return () => {
      live = false;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return tagsOf;
}

/** A file, dressed as a track for the player. */
export function asTrack(path: string, images: Img[] = covers(path)): Track {
  const t = tagsOf(path);
  return {
    id: "",
    uri: "file:" + path,
    name: t?.title ?? stem(path),
    duration_ms: t?.ms ?? 0,
    artists: t?.artist ? [{ id: "", uri: "", name: t.artist }] : [],
    album: { id: "", uri: "", name: t?.album ?? base(parent(path)), images, artists: [] },
  };
}
export const pathOf = (uri: string) => uri.slice(5);
