import { useEffect, useRef, useState } from "react";
import { api, errText, pick } from "../api";
import { Grid, Rail, Tile } from "../components/Tile";
import { TrackList } from "../components/TrackList";
import { go } from "../nav";
import { playContext, playUris } from "../player";
import type { Album, Artist, Paging, Playlist, Track } from "../types";
import { Empty, Icon, Spinner } from "../ui";

type Kind = "all" | "track" | "album" | "artist" | "playlist";
type Results = { tracks?: Paging<Track>; albums?: Paging<Album>; artists?: Paging<Artist>; playlists?: Paging<Playlist | null> };
const KINDS: [Kind, string][] = [["all", "all"], ["track", "songs"], ["album", "albums"], ["artist", "artists"], ["playlist", "playlists"]];

// Kept between visits so going back to search restores it.
let last = { q: "", kind: "all" as Kind, res: null as Results | null };

export function Search() {
  const [q, setQ] = useState(last.q);
  const [kind, setKind] = useState<Kind>(last.kind);
  const [res, setRes] = useState<Results | null>(last.res);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const seq = useRef(0);

  useEffect(() => {
    last = { q, kind, res };
  }, [q, kind, res]);

  useEffect(() => {
    const query = q.trim();
    const n = ++seq.current;
    if (!query) {
      setRes(null);
      setErr(null);
      setBusy(false);
      return;
    }
    const t = setTimeout(async () => {
      setBusy(true);
      setErr(null);
      try {
        // Development-mode apps get at most 10 results per type per request.
        const types = kind === "all" ? "track,artist,album,playlist" : kind;
        const r = await api<Results>(`/search?q=${encodeURIComponent(query)}&type=${types}&limit=10`);
        if (n === seq.current) setRes(r);
      } catch (e) {
        if (n === seq.current) setErr(errText(e));
      } finally {
        if (n === seq.current) setBusy(false);
      }
    }, 260);
    return () => clearTimeout(t);
  }, [q, kind]);

  const more = async (key: keyof Results) => {
    const page = res?.[key];
    if (!page?.next) return;
    try {
      const r = await api<Results>(page.next);
      setRes((cur) => (cur?.[key] === page ? { ...cur, [key]: { ...r[key]!, items: [...(cur[key]?.items ?? []), ...(r[key]?.items ?? [])] } } : cur));
    } catch (e) {
      setErr(errText(e));
    }
  };

  const tracks = res?.tracks?.items.filter(Boolean) ?? [];
  const albums = res?.albums?.items.filter(Boolean) ?? [];
  const artists = res?.artists?.items.filter(Boolean) ?? [];
  const playlists = (res?.playlists?.items.filter(Boolean) ?? []) as Playlist[];
  const playTracks = (i: number) => playUris(tracks.map((t) => t.uri), i);

  const albumTiles = albums.map((a, i) => (
    <Tile key={a.id} i={i} img={pick(a.images, 300)} title={a.name} sub={`${a.release_date?.slice(0, 4) ?? ""} · ${a.artists.map((x) => x.name).join(", ")}`}
      onOpen={() => go({ page: "album", id: a.id })} onPlay={() => playContext(a.uri)} />
  ));
  const artistTiles = artists.map((a, i) => (
    <Tile key={a.id} i={i} round img={pick(a.images, 300)} title={a.name} sub="artist" onOpen={() => go({ page: "artist", id: a.id })} onPlay={() => playContext(a.uri)} />
  ));
  const playlistTiles = playlists.map((p, i) => (
    <Tile key={p.id} i={i} img={pick(p.images, 300)} title={p.name} sub={`by ${p.owner?.display_name ?? "spotify"}`} onOpen={() => go({ page: "playlist", id: p.id })} onPlay={() => playContext(p.uri)} />
  ));
  const moreBtn = (key: keyof Results) =>
    res?.[key]?.next ? <div className="more"><button className="btn sm" onClick={() => more(key)}>more</button></div> : null;

  return (
    <div className="page">
      <div className="search">
        <Icon name="search" size={17} />
        <input className="input" autoFocus value={q} placeholder="songs, albums, artists, playlists" spellCheck={false} onChange={(e) => setQ(e.target.value)} />
        {busy && <span className="search-spin"><Spinner /></span>}
      </div>
      <div className="seg mt">
        {KINDS.map(([k, label]) => (
          <button key={k} className={kind === k ? "on" : ""} onClick={() => setKind(k)}>{label}</button>
        ))}
      </div>

      {err && <p className="err mt">{err}</p>}
      {!q.trim() && <Empty>type to search. <span className="muted">tip: ctrl k jumps here from anywhere.</span></Empty>}
      {res && q.trim() && !busy && !tracks.length && !albums.length && !artists.length && !playlists.length && <Empty>no results for “{q.trim()}”</Empty>}

      {res && kind === "all" && (
        <>
          {(artists[0] || tracks.length > 0) && (
            <div className="top-split">
              {artists[0] && (
                <div className="top-result panel" onClick={() => go({ page: "artist", id: artists[0].id })}>
                  <h2>top result</h2>
                  <div className="top-img round">{pick(artists[0].images, 300) && <img src={pick(artists[0].images, 300)} alt="" />}</div>
                  <div className="top-name">{artists[0].name}</div>
                  <div className="muted">artist</div>
                  <button className="play-fab show" aria-label="play" onClick={(e) => (e.stopPropagation(), playContext(artists[0].uri))}>
                    <Icon name="play" size={16} />
                  </button>
                </div>
              )}
              {tracks.length > 0 && (
                <div className="grow">
                  <h2>songs</h2>
                  <TrackList tracks={tracks.slice(0, 5)} onPlay={playTracks} album={false} />
                </div>
              )}
            </div>
          )}
          {artists.length > 0 && <><h2>artists</h2><Rail>{artistTiles}</Rail></>}
          {albums.length > 0 && <><h2>albums</h2><Rail>{albumTiles}</Rail></>}
          {playlists.length > 0 && <><h2>playlists</h2><Rail>{playlistTiles}</Rail></>}
        </>
      )}
      {res && kind === "track" && tracks.length > 0 && <div className="mt"><TrackList tracks={tracks} onPlay={playTracks} />{moreBtn("tracks")}</div>}
      {res && kind === "album" && <div className="mt"><Grid>{albumTiles}</Grid>{moreBtn("albums")}</div>}
      {res && kind === "artist" && <div className="mt"><Grid>{artistTiles}</Grid>{moreBtn("artists")}</div>}
      {res && kind === "playlist" && <div className="mt"><Grid>{playlistTiles}</Grid>{moreBtn("playlists")}</div>}
    </div>
  );
}
