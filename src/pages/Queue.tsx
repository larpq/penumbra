import { useEffect, useMemo, useRef, useState } from "react";
import { api, errText } from "../api";
import { TrackList } from "../components/TrackList";
import { bring, usePicks } from "../files/picks";
import { comesNext, dropNext, jumpTo, moveNext, queue } from "../files/play";
import { rowSize, Songs } from "../files/Songs";
import { go } from "../nav";
import { player, playUris, togglePlay } from "../player";
import { settings } from "../settings";
import type { Track } from "../types";
import { Empty, Icon, Spinner } from "../ui";

export function Queue({ guest }: { guest?: boolean }) {
  const files = player.use((s) => s.files);
  if (files) return <Files />;
  return guest ? (
    <div className="page">
      <div className="page-head"><h1>queue</h1></div>
      <Empty>nothing is playing. <button className="btn sm" onClick={() => go({ page: "files" })}><Icon name="folder" size={14} /> open your files</button></Empty>
    </div>
  ) : <Spotify />;
}

/** The queue of the files player. It's ours, so songs can be moved and taken out. */
function Files() {
  const q = queue.use((s) => s);
  const size = rowSize(settings.use((s) => s.compact));
  const list = useRef<HTMLDivElement>(null);
  const now = useMemo(() => (q.now ? [{ path: q.now, at: 0 }] : []), [q.now]);
  const next = useMemo(() => comesNext(q, Infinity).map((path) => ({ path, at: 0 })), [q]);
  const one = usePicks(0, now, { open: () => {}, show: () => {} });
  const picks = usePicks(next.length, next, { open: jumpTo, show: (i) => bring(list.current?.querySelector<HTMLElement>(".tracks"), i * size, size), remove: dropNext });
  return (
    <div className="page">
      <div className="page-head">
        <h1>queue</h1>
        {q.from && <button className="btn sm" onClick={() => go(q.from!)}><Icon name="folder" size={14} /> where it's playing from</button>}
      </div>
      <h2>now playing</h2>
      <Songs songs={now} picks={one} onPlay={() => player.get().paused && togglePlay()} />
      {next.length > 0 ? (
        <>
          <h2>next up <span className="muted small">{next.length.toLocaleString("en")} {next.length === 1 ? "song" : "songs"}</span></h2>
          <div ref={list}><Songs songs={next} picks={picks} onPlay={jumpTo} onRemove={dropNext} removes="take out of the queue" onMove={moveNext} /></div>
        </>
      ) : (
        <Empty>nothing after this one. use + on any song in your files to add it.</Empty>
      )}
    </div>
  );
}

function Spotify() {
  const uri = player.use((s) => s.track?.uri);
  const [data, setData] = useState<{ now: Track | null; queue: Track[] } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let live = true;
    api<{ currently_playing: Track | null; queue: Track[] }>("/me/player/queue").then(
      (r) => {
        if (!live) return;
        setErr(null);
        setData({ now: r?.currently_playing ?? null, queue: r?.queue ?? [] });
      },
      (e) => live && setErr(errText(e)),
    );
    return () => {
      live = false;
    };
  }, [uri, tick]);

  return (
    <div className="page">
      <div className="page-head">
        <h1>queue</h1>
        <button className="btn sm" onClick={() => setTick((t) => t + 1)}><Icon name="refresh" size={14} /> refresh</button>
      </div>
      {err && <p className="err">{err}</p>}
      {!data && !err && <Spinner />}
      {data && !data.now && <Empty>nothing is playing.</Empty>}
      {data?.now && (
        <>
          <h2>now playing</h2>
          <TrackList tracks={[data.now]} onPlay={() => {}} />
        </>
      )}
      {data && data.queue.length > 0 && (
        <>
          <h2>next up</h2>
          {/* Spotify can't jump inside the queue; clicking starts from that song instead. */}
          <TrackList tracks={data.queue} onPlay={(i) => playUris(data.queue.map((t) => t.uri), i)} />
        </>
      )}
      {data?.now && data.queue.length === 0 && <Empty>nothing queued. use + on any song to add it.</Empty>}
    </div>
  );
}
