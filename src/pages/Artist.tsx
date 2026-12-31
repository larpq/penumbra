import { useEffect, useMemo, useState } from "react";
import { pick } from "../api";
import { Grid, SkeletonTiles, Tile } from "../components/Tile";
import { TrackList } from "../components/TrackList";
import { Save } from "../components/Save";
import { artist, found, isEp, kindOf, release, tidy, useReleases, type Releases } from "../discography";
import { useLoad } from "../hooks";
import { go, goBack } from "../nav";
import { playContext, playUris } from "../player";
import type { Album, Track } from "../types";
import { Empty, Icon, Spinner } from "../ui";
import { BackBtn, Hero } from "./Hero";

export function Artist({ id }: { id: string }) {
  const { data: a, error } = useLoad(() => artist(id), [id]);
  const hits = useLoad(async () => (a ? await found(a) : undefined), [a]);
  const albums = useReleases(id, "album");
  const singles = useReleases(id, "single");
  const [more, setMore] = useState(false);
  const comps = useReleases(id, "compilation", more);
  const guest = useReleases(id, "appears_on", more);

  // Without the lists there's still what the search knows.
  const spent = albums.spent || singles.spent;
  const known = useMemo(() => (spent ? hits.data?.albums ?? [] : []), [spent, hits.data]);
  const long = useMemo(() => tidy([...albums.items, ...known.filter((x) => x.album_type !== "single")]), [albums.items, known]);
  const short = useMemo(() => tidy([...singles.items, ...known.filter((x) => x.album_type === "single")]), [singles.items, known]);
  const settled = !albums.busy && !singles.busy && !!(hits.data || hits.error);
  const songs = useSongs(hits.data?.songs, useMemo(() => tidy([...long, ...short]), [long, short]), settled);

  if (error) return <div className="page"><BackBtn onClick={goBack} /><p className="err">{error}</p></div>;
  if (!a) return <div className="page"><Spinner /></div>;
  const eps = short.filter(isEp);
  const ones = short.filter((x) => !isEp(x));
  const nothing = settled && !songs.length && !long.length && !short.length && !albums.error && !singles.error;

  return (
    <div className="page">
      <BackBtn onClick={goBack} />
      <Hero round img={pick(a.images, 640)} kind="artist" title={a.name}
        sub={<>
          {!!a.genres?.length && <span>{a.genres.slice(0, 3).join(" · ")}</span>}
          {albums.total > 0 && <span>{albums.total} {albums.total === 1 ? "album" : "albums"}</span>}
          {singles.total > 0 && <span>{singles.total} {singles.total === 1 ? "single or ep" : "singles and eps"}</span>}
        </>}>
        <button className="btn primary" onClick={() => playContext(a.uri)}><Icon name="play" size={14} /> play</button>
        {!nothing && <button className="btn" onClick={() => go({ page: "artist", id, songs: true })}><Icon name="queue" size={14} /> show all songs</button>}
        <Save uri={a.uri} what="artists you follow" big />
      </Hero>

      {nothing && <div className="mt"><Empty>spotify doesn't have any music for this artist.</Empty></div>}
      {spent && <p className="muted small mt">{albums.error ?? singles.error}. until then this only shows what its search finds.</p>}

      {songs.length > 0 && (
        <>
          <h2>songs</h2>
          <TrackList tracks={songs} onPlay={(i) => playUris(songs.map((t) => t.uri), i)} />
          <div className="more"><button className="btn sm" onClick={() => go({ page: "artist", id, songs: true })}>show all songs</button></div>
        </>
      )}
      <Shelf title="albums and mixtapes" list={long} from={albums} what="albums" />
      <Shelf title="eps" list={eps} />
      <Shelf title="singles" list={ones} from={singles} what="singles and eps" />
      {more ? (
        <>
          <Shelf title="compilations" list={comps.items} from={comps} what="compilations" />
          <Shelf title="appears on" list={guest.items} from={guest} what="of them" by />
          {comps.done && guest.done && !comps.total && !guest.total && <p className="muted mt">no compilations, and no songs on anybody else's releases.</p>}
        </>
      ) : (
        !nothing && settled && <div className="more"><button className="btn sm" onClick={() => setMore(true)}>compilations and features</button></div>
      )}
    </div>
  );
}

/** One kind of release. Nothing of it, no heading. */
function Shelf({ title, list, from, what, by }: { title: string; list: Album[]; from?: Loading; what?: string; by?: boolean }) {
  const waiting = from?.busy && !from.items.length;
  const broke = from?.error && !from.spent;
  if (!list.length && !waiting && !broke) {
    // everything loaded so far went to the shelf above
    return from && !from.done && from.total ? <More from={from} what={what} /> : null;
  }
  return (
    <>
      <h2>{title}</h2>
      {waiting && <SkeletonTiles />}
      <Grid>
        {list.map((x, i) => (
          <Tile key={x.id} i={i} img={pick(x.images, 300)} title={x.name}
            sub={[x.release_date?.slice(0, 4), by ? x.artists.map((y) => y.name).join(", ") : kindOf(x) !== "single" && `${kindOf(x)}${x.total_tracks ? ` · ${x.total_tracks} ${x.total_tracks === 1 ? "song" : "songs"}` : ""}`].filter(Boolean).join(" · ")}
            onOpen={() => go({ page: "album", id: x.id })} onPlay={() => playContext(x.uri)} />
        ))}
      </Grid>
      {broke && <p className="err mt">{from.error} <button className="btn sm" onClick={from.more}>try again</button></p>}
      {from && !from.done && from.total > 0 && !from.error && <More from={from} what={what} />}
    </>
  );
}
type Loading = Releases & { all: () => void; more: () => void };
const More = ({ from, what }: { from: Loading; what?: string }) => (
  <div className="more">
    <button className="btn sm" disabled={from.busy} onClick={from.all}>{from.busy ? <><Spinner /> {from.items.length} of {from.total}</> : `show all ${from.total} ${what}`}</button>
  </div>
);

/** The search doesn't know everybody. Then it's the songs on the latest releases. */
function useSongs(hits: Track[] | undefined, releases: Album[], settled: boolean) {
  const [extra, setExtra] = useState<Track[]>([]);
  const few = settled && (hits?.length ?? 0) < 5;
  const first = few ? releases.slice(0, 3).map((x) => x.id).join() : "";
  useEffect(() => {
    if (!first) return setExtra([]);
    let live = true;
    (async () => {
      const out: Track[] = [];
      for (const id of first.split(",")) {
        const r = await release(id).catch(() => null);
        if (!live) return;
        if (r) out.push(...r.songs.map((t) => ({ ...t, album: r.album })));
        if (out.length >= 5) break;
      }
      setExtra(out);
    })();
    return () => {
      live = false;
    };
  }, [first]);
  return useMemo(() => {
    const seen = new Set<string>();
    return [...(hits ?? []), ...extra].filter((t) => !seen.has(t.name.toLowerCase()) && seen.add(t.name.toLowerCase())).slice(0, 10);
  }, [hits, extra]);
}
