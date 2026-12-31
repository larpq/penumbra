import { useEffect, useState } from "react";
import { api, errText } from "../api";
import { TrackList } from "../components/TrackList";
import { player, playUris } from "../player";
import type { Track } from "../types";
import { Empty, Icon, Spinner } from "../ui";

export function Queue() {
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
