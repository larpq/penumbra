// Everything an artist has put out. Spotify answers these questions 10 releases at a
// time and only a few dozen times a day, so nothing is asked before it's needed and
// every answer is kept (keep.ts): release lists for a day, the songs on one for a week.
import { useCallback, useEffect, useRef, useState } from "react";
import { api, errText, isUsedUp } from "./api";
import { kept } from "./keep";
import type { Album, Artist, ArtistRef, Paging, Track } from "./types";

const DAY = 86_400_000;
const PAGE = 10; // more is refused since 2026
export type Group = "album" | "single" | "compilation" | "appears_on";

const ref = ({ id, name, uri }: ArtistRef): ArtistRef => ({ id, name, uri });
const slim = (a: Album): Album => ({ id: a.id, name: a.name, uri: a.uri, images: a.images ?? [], artists: (a.artists ?? []).map(ref), release_date: a.release_date, total_tracks: a.total_tracks, album_type: a.album_type });
const slimSong = (t: Track): Track => ({ id: t.id, name: t.name, uri: t.uri, duration_ms: t.duration_ms, artists: (t.artists ?? []).map(ref), explicit: t.explicit, is_playable: t.is_playable, album: t.album && slim(t.album) });

export const artist = (id: string) => kept<Artist>(`artist ${id}`, DAY, () => api<Artist>(`/artists/${id}`).then(({ id, name, uri, images, genres }) => ({ id, name, uri, images, genres })));

/** What spotify's search finds for the artist: songs, the known ones first, and some releases. */
export const found = (a: Artist) =>
  kept(`found ${a.id}`, DAY, async () => {
    const q = encodeURIComponent(`artist:"${a.name.replace(/"/g, "")}"`);
    const r = await api<{ tracks?: Paging<Track>; albums?: Paging<Album> }>(`/search?q=${q}&type=track,album&limit=10`);
    // Others can have the same name.
    const mine = (x: { artists?: ArtistRef[] }) => !!x.artists?.some((y) => y.id === a.id);
    return { songs: (r?.tracks?.items ?? []).filter(mine).map(slimSong), albums: (r?.albums?.items ?? []).filter(mine).map(slim) };
  });

/** A release with all of its songs. */
export const release = (id: string) =>
  kept<{ album: Album; songs: Track[] }>(`release ${id}`, 7 * DAY, async () => {
    const a = await api<Album>(`/albums/${id}`);
    const songs = [...(a.tracks?.items ?? [])];
    for (let next = a.tracks?.next ?? null; next && songs.length < 1000; ) {
      const p: Paging<Track> = await api<Paging<Track>>(next); // long ones come in pages of 50
      songs.push(...p.items);
      next = p.next;
    }
    return { album: slim(a), songs: songs.map(slimSong) };
  });

const some = (id: string, group: Group, page: number) =>
  kept(`releases ${id} ${group} ${page}`, DAY, async () => {
    const r = await api<Paging<Album>>(`/artists/${id}/albums?include_groups=${group}&limit=${PAGE}&offset=${page * PAGE}`);
    return { items: (r?.items ?? []).map(slim), total: r?.total ?? 0 };
  });

const newest = (a: Album, b: Album) => (b.release_date ?? "").localeCompare(a.release_date ?? "");
/** One of each: the same release is often there twice, once per country or without the swearing. */
export function tidy(list: Album[]) {
  const seen = new Set<string>();
  return [...list].sort(newest).filter((a) => {
    const same = `${a.name.toLowerCase()} ${a.total_tracks} ${a.release_date}`;
    return !seen.has(a.id) && !seen.has(same) && seen.add(a.id).add(same);
  });
}

export const isEp = (a: Album) => a.album_type === "ep" || (a.album_type === "single" && (a.total_tracks ?? 1) > 3);
/** What to call it. Spotify files mixtapes under albums and eps under singles. */
export const kindOf = (a: Album) => (/\bmixtape\b/i.test(a.name) ? "mixtape" : isEp(a) ? "ep" : a.album_type ?? "album");

export type Releases = { items: Album[]; total: number; done: boolean; busy: boolean; error: string | null; spent: boolean };
const START: Releases = { items: [], total: 0, done: false, busy: true, error: null, spent: false };

/**
 * One group of an artist's releases: the ten newest, ten older ones with every
 * `more()`, or all of them. Not asked for at all until `want`.
 */
export function useReleases(id: string, group: Group, want = true) {
  const [state, setState] = useState<Releases>(START);
  const run = useRef({ n: 0, pages: [] as Album[][] });
  const load = useCallback(
    async (upTo: number) => {
      const me = run.current;
      const n = ++me.n;
      const live = () => run.current === me && me.n === n;
      setState((s) => ({ ...s, busy: true, error: null }));
      try {
        for (;;) {
          const r = await some(id, group, me.pages.length);
          if (!live()) return;
          me.pages.push(r.items);
          const done = !r.items.length || me.pages.length * PAGE >= r.total;
          const enough = done || me.pages.length >= upTo;
          setState((s) => ({ ...s, items: tidy(me.pages.flat()), total: r.total, done, busy: !enough }));
          if (enough) return;
        }
      } catch (e) {
        if (live()) setState((s) => ({ ...s, busy: false, error: errText(e), spent: isUsedUp(e) }));
      }
    },
    [id, group],
  );
  useEffect(() => {
    run.current = { n: 0, pages: [] };
    setState(START);
    if (want) load(1);
    return () => void run.current.n++;
  }, [load, want]);
  const more = () => load(run.current.pages.length + 1);
  return { ...state, more, all: () => load(Infinity) };
}
