import { fmt, pick } from "../api";
import { go } from "../nav";
import { addToQueue, player } from "../player";
import type { Track } from "../types";
import { Bars, Icon } from "../ui";

/** Track rows inside a glass panel; the liquid lens glides between them. */
export function TrackList({
  tracks,
  onPlay,
  covers = true,
  album = true,
  numbered = false,
}: {
  tracks: Track[];
  onPlay: (index: number) => void;
  covers?: boolean;
  album?: boolean;
  numbered?: boolean;
}) {
  const now = player.use((s) => s.track?.uri);
  const paused = player.use((s) => s.paused);
  return (
    <div className="panel rows tracks">
      {tracks.map((t, i) => {
        const on = t.uri === now;
        const off = t.is_playable === false || t.is_local;
        return (
          <div
            key={t.uri + i}
            className={"row track" + (on ? " now" : "") + (off ? " off" : "")}
            style={{ animationDelay: `${Math.min(i, 20) * 14}ms` }}
            onDoubleClick={() => !off && onPlay(i)}
          >
            <button className="track-idx" onClick={() => !off && onPlay(i)} aria-label={`play ${t.name}`}>
              {on ? <Bars paused={paused} /> : <span className="n">{numbered ? i + 1 : ""}</span>}
              <span className="p"><Icon name="play" size={13} /></span>
            </button>
            {covers && (
              <div className="track-cover">{pick(t.album?.images ?? t.images, 64) ? <img src={pick(t.album?.images ?? t.images, 64)} alt="" loading="lazy" /> : null}</div>
            )}
            <div className="grow">
              <div className="title">
                {t.explicit && <span className="e">e</span>}
                {t.name}
              </div>
              <div className="hint">
                {t.artists?.length
                  ? t.artists.map((a, j) => (
                      <span key={a.id || j}>
                        {j > 0 && ", "}
                        <a onClick={(e) => (e.stopPropagation(), a.id && go({ page: "artist", id: a.id }))}>{a.name}</a>
                      </span>
                    ))
                  : t.show?.name}
              </div>
            </div>
            {album && t.album && (
              <div className="track-album">
                <a onClick={() => t.album!.id && go({ page: "album", id: t.album!.id })}>{t.album.name}</a>
              </div>
            )}
            <button className="icon-btn row-act" title="add to queue" aria-label="add to queue" onClick={() => addToQueue(t.uri, t.name)}>
              <Icon name="plus" size={15} />
            </button>
            <div className="track-dur">{fmt(t.duration_ms)}</div>
          </div>
        );
      })}
    </div>
  );
}
