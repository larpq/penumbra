import { useEffect, useState } from "react";
import { api, cached, errText, pick } from "../api";
import { Grid, SkeletonTiles, Tile } from "../components/Tile";
import { TrackList } from "../components/TrackList";
import { go, nav, type LibTab } from "../nav";
import { playContext, playUris } from "../player";
import type { Album, Artist, Paging, Playlist, Track } from "../types";
import { Empty, Spinner } from "../ui";

const TABS: [LibTab, string][] = [["playlists", "playlists"], ["albums", "albums"], ["songs", "liked songs"], ["artists", "artists"]];
const FIRST: Record<LibTab, string> = {
  playlists: "/me/playlists?limit=50",
  albums: "/me/albums?limit=50",
  songs: "/me/tracks?limit=50",
  artists: "/me/following?type=artist&limit=50",
};

type Any = Playlist | { album: Album } | { track: Track } | Artist;

export function Library() {
  const route = nav.use((s) => s.route);
  const [tab, setTab] = useState<LibTab>((route.page === "library" && route.tab) || "playlists");
  // What's loaded knows which tab it belongs to: a playlist can't be shown as an album.
  const [list, setList] = useState<{ tab: LibTab; items: Any[]; next: string | null } | null>(null);
  const { items, next } = list?.tab === tab ? list : { items: null, next: null };
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  // /me/following wraps its page in { artists: ... } and pages by cursor.
  const unwrap = (r: any): Paging<Any> => (r?.artists ? r.artists : r);

  useEffect(() => {
    let live = true;
    setErr(null);
    cached<any>(FIRST[tab], 60_000).then(
      (r) => {
        if (!live) return;
        const p = unwrap(r);
        setList({ tab, items: p?.items ?? [], next: p?.next ?? null });
      },
      (e) => live && setErr(errText(e)),
    );
    return () => {
      live = false;
    };
  }, [tab]);

  const loadMore = async () => {
    if (!next || busy) return;
    setBusy(true);
    try {
      const p = unwrap(await api<any>(next));
      setList((cur) => (cur?.next === next ? { ...cur, items: [...cur.items, ...p.items], next: p.next } : cur));
    } catch (e) {
      setErr(errText(e));
    } finally {
      setBusy(false);
    }
  };

  const songs = tab === "songs" ? (items as { track: Track }[] | null)?.map((x) => x.track).filter(Boolean) ?? [] : [];

  return (
    <div className="page">
      <div className="page-head">
        <h1>library</h1>
        <div className="seg">
          {TABS.map(([k, label]) => (
            <button key={k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>{label}</button>
          ))}
        </div>
      </div>

      {err && <p className="err">{err}</p>}
      {!items && !err && (tab === "songs" ? <div className="mt"><Spinner /></div> : <SkeletonTiles n={6} />)}
      {items && items.length === 0 && <Empty>nothing here yet.</Empty>}

      {items && tab === "playlists" && (
        <Grid>
          {(items as Playlist[]).map((p, i) => (
            <Tile key={p.id} i={i} img={pick(p.images, 300)} title={p.name}
              sub={`${p.items?.total ?? p.tracks?.total ?? 0} songs · ${p.owner.display_name ?? ""}`}
              onOpen={() => go({ page: "playlist", id: p.id })} onPlay={() => playContext(p.uri)} />
          ))}
        </Grid>
      )}
      {items && tab === "albums" && (
        <Grid>
          {(items as { album: Album }[]).map(({ album: a }, i) => (
            <Tile key={a.id} i={i} img={pick(a.images, 300)} title={a.name} sub={a.artists.map((x) => x.name).join(", ")}
              onOpen={() => go({ page: "album", id: a.id })} onPlay={() => playContext(a.uri)} />
          ))}
        </Grid>
      )}
      {items && tab === "artists" && (
        <Grid>
          {(items as Artist[]).map((a, i) => (
            <Tile key={a.id} i={i} round img={pick(a.images, 300)} title={a.name} sub="artist"
              onOpen={() => go({ page: "artist", id: a.id })} onPlay={() => playContext(a.uri)} />
          ))}
        </Grid>
      )}
      {items && tab === "songs" && songs.length > 0 && <TrackList tracks={songs} onPlay={(i) => playUris(songs.map((t) => t.uri), i)} />}

      {next && items && (
        <div className="more">
          <button className="btn sm" onClick={loadMore} disabled={busy}>{busy ? <Spinner /> : "load more"}</button>
        </div>
      )}
    </div>
  );
}
