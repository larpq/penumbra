import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { errText, pick } from "../api";
import { TrackList } from "../components/TrackList";
import { artist, found, kindOf, release, tidy, useReleases } from "../discography";
import { useLoad } from "../hooks";
import { go, goBack } from "../nav";
import { playUris } from "../player";
import { toast } from "../toast";
import type { Album, Track } from "../types";
import { Empty, Icon, Spinner } from "../ui";
import { BackBtn } from "./Hero";

/**
 * Every song of an artist, release by release, the newest first. Nothing is fetched
 * before it's nearly in view: not the songs of a release, and not the older releases.
 */
export function AllSongs({ id }: { id: string }) {
  const { data: a, error } = useLoad(() => artist(id), [id]);
  const albums = useReleases(id, "album");
  const singles = useReleases(id, "single");
  const spent = albums.spent || singles.spent;
  const hits = useLoad(async () => (a && spent ? await found(a) : undefined), [a, spent]);
  const busy = albums.busy || singles.busy;
  const broke = (!spent && (albums.error ?? singles.error)) || null;
  const total = albums.total + singles.total;

  // Two lists make one. It only goes as far down as both of them are known.
  const reach = (r: typeof albums) => (r.done || r.error ? "" : r.items[r.items.length - 1]?.release_date ?? "9");
  const behind = reach(albums) >= reach(singles) ? albums : singles;
  const far = reach(behind);
  const list = useMemo(() => tidy([...albums.items, ...singles.items, ...(hits.data?.albums ?? [])]).filter((x) => (x.release_date ?? "") >= far), [albums.items, singles.items, hits.data, far]);
  const end = useRef<HTMLDivElement>(null);
  const loadMore = useRef(behind.more);
  loadMore.current = behind.more;
  useEffect(() => {
    if (!far || busy || !end.current) return;
    const eye = new IntersectionObserver(([e]) => e.isIntersecting && loadMore.current(), { root: end.current.closest(".main"), rootMargin: "900px 0px" });
    eye.observe(end.current);
    return () => eye.disconnect();
  }, [far, busy, a]);

  /** From this song on, and on through the releases below it. */
  const play = useCallback(
    async (n: number, from: number) => {
      try {
        const uris = (await release(list[n].id)).songs.slice(from).filter((t) => t.is_playable !== false).map((t) => t.uri);
        for (let k = n + 1; k < list.length && k < n + 6 && uris.length < 60; k++) uris.push(...((await release(list[k].id).catch(() => null))?.songs ?? []).map((t) => t.uri));
        if (uris.length) playUris(uris, 0);
      } catch (e) {
        toast(errText(e), "bad");
      }
    },
    [list],
  );

  if (error) return <div className="page"><BackBtn onClick={goBack} /><p className="err">{error}</p></div>;
  if (!a) return <div className="page"><Spinner /></div>;
  return (
    <div className="page">
      <BackBtn onClick={goBack} />
      <div className="page-head">
        <div className="flex">
          {pick(a.images, 96) && <img className="avatar" src={pick(a.images, 96)} alt="" width={56} height={56} />}
          <div>
            <h1><a onClick={() => go({ page: "artist", id })}>{a.name}</a></h1>
            <div className="sub">{total > 0 ? `all songs, from ${total} ${total === 1 ? "release" : "releases, the newest first"}` : "all songs"}</div>
          </div>
        </div>
        <button className="btn primary" disabled={!list.length} onClick={() => play(0, 0)}><Icon name="play" size={14} /> play</button>
      </div>
      {spent && <p className="muted small">{albums.error ?? singles.error}. until then this only shows what its search finds.</p>}
      {broke && <p className="err">{broke} <button className="btn sm" onClick={() => (albums.error && albums.more(), singles.error && singles.more())}>try again</button></p>}
      {list.map((x, n) => <OnRelease key={x.id} album={x} n={n} play={play} />)}
      <div ref={end}>{(busy || far) && !broke && <div className="more"><Spinner /></div>}</div>
      {!busy && !list.length && !broke && <Empty>spotify doesn't have any music for this artist.</Empty>}
    </div>
  );
}

function OnRelease({ album, n, play }: { album: Album; n: number; play: (n: number, from: number) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [songs, setSongs] = useState<Track[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(() => {
    setErr(null);
    release(album.id).then((r) => setSongs(r.songs), (e) => setErr(errText(e)));
  }, [album.id]);
  useEffect(() => {
    // rushing past a release doesn't fetch it
    let t = 0;
    const eye = new IntersectionObserver(([e]) => {
      clearTimeout(t);
      if (e.isIntersecting) t = window.setTimeout(() => (eye.disconnect(), load()), 160);
    }, { root: ref.current!.closest(".main"), rootMargin: "300px 0px" });
    eye.observe(ref.current!);
    return () => {
      clearTimeout(t);
      eye.disconnect();
    };
  }, [load]);
  return (
    <section className="on-release" ref={ref}>
      <div className="flex on-release-head">
        <div className="track-cover">{pick(album.images, 96) && <img src={pick(album.images, 96)} alt="" loading="lazy" />}</div>
        <div className="grow">
          <b><a onClick={() => go({ page: "album", id: album.id })}>{album.name}</a></b>
          <div className="muted small">{[album.release_date?.slice(0, 4), kindOf(album)].filter(Boolean).join(" · ")}</div>
        </div>
        <button className="icon-btn" aria-label={`play ${album.name}`} title="play from here" onClick={() => play(n, 0)}><Icon name="play" size={14} /></button>
      </div>
      {songs ? (
        <TrackList tracks={songs} covers={false} album={false} numbered={songs.length > 1} onPlay={(i) => play(n, i)} />
      ) : (
        <div className="panel waiting" style={{ height: (album.total_tracks ?? 1) * 47 + 2 }}>{err && <p className="err">{err} <button className="btn sm" onClick={load}>try again</button></p>}</div>
      )}
    </section>
  );
}
