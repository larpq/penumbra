import { memo, useEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent, type PointerEvent } from "react";
import { fmt } from "../api";
import { Long } from "../components/Long";
import { openMenu, type Item } from "../components/Menu";
import { go } from "../nav";
import { isFile, player } from "../player";
import { settings } from "../settings";
import { Bars, Icon } from "../ui";
import { Cover } from "./Cover";
import { base, parent, pathOf, playable, reveal, stem, useTags, type Song, type Tags } from "./files";
import { addToMix } from "./Adder";
import type { Picks } from "./picks";
import { queueFiles } from "./play";

export const rowSize = (compact: boolean) => (compact ? 42 : 56);

type Props = {
  songs: Song[];
  picks: Picks;
  first?: number; // the number of the first row in `picks`, if something else comes before it
  onPlay: (i: number) => void;
  onMenu?: (i: number, e: MouseEvent) => void; // instead of the usual one
  where?: boolean; // says which folder it's in instead of the album
  onRemove?: (rows: number[]) => void;
  removes?: string; // what taking a row out is called
  onMove?: (rows: number[], to: number) => void;
};

/** Rows of music files. However many there are, only the ones on screen exist, and only those get read. */
export function Songs({ songs, picks, first = 0, onPlay, onMenu, where, onRemove, removes = "remove from this playlist", onMove }: Props) {
  const now = player.use((s) => (isFile(s.track) ? s.track!.uri : null));
  const paused = player.use((s) => s.paused);
  const size = rowSize(settings.use((s) => s.compact));
  const [view, setView] = useState<[number, number]>([0, 0]);
  const known = useTags(useMemo(() => songs.slice(view[0], view[1]), [songs, view]));
  const drag = useDrag(songs.length, size, picks, first, onMove);

  // Rows keep their handlers for good, so scrolling only draws the new ones.
  const act = useRef({} as Act);
  act.current = {
    play: onPlay,
    pick: (i, e) => picks.click(first + i, e),
    menu: (i, e) => {
      if (onMenu) return onMenu(i, e);
      const rows = [...picks.hold(first + i)].map((n) => n - first).sort((a, b) => a - b);
      const paths = rows.map((n) => songs[n].path);
      const items: Item[] = [
        { label: "play", icon: "play", run: () => onPlay(i), off: !playable(songs[i].path) },
        { label: "play next", icon: "next", run: () => queueFiles(paths, true) },
        { label: "add to the queue", icon: "queue", run: () => queueFiles(paths) },
        { label: "add to a playlist", icon: "plus", run: () => addToMix(paths) },
        "-",
        { label: "open its folder", icon: "folder", run: () => go({ page: "files", path: parent(songs[i].path) }) },
        { label: "show in the file explorer", icon: "up", run: () => reveal(songs[i].path) },
      ];
      if (onRemove) items.push({ label: removes, icon: "x", run: () => onRemove(rows) });
      openMenu(e, paths.length > 1 ? `${paths.length} songs` : known(songs[i].path)?.title ?? stem(songs[i].path), items);
    },
    later: (i) => queueFiles([songs[i].path]),
  };

  return (
    <Long count={songs.length} size={size} className={"panel rows tracks" + (drag.gap !== null ? " moving" : "")} onView={(a, b) => setView([a, b])} on={drag.on}
      extra={drag.gap !== null && <div className="gap-line" style={{ top: drag.gap * size }} />}>
      {(i, style) => {
        const { path } = songs[i];
        const on = now !== null && pathOf(now) === path;
        return <Row key={path + i} i={i} path={path} tags={known(path)} on={on} paused={on && paused} picked={picks.is.has(first + i)} where={where} act={act} style={style} />;
      }}
    </Long>
  );
}

type Act = { play: (i: number) => void; pick: (i: number, e: MouseEvent) => void; menu: (i: number, e: MouseEvent) => void; later: (i: number) => void };

const Row = memo(
  function Row({ i, path, tags, on, paused, picked, where, act, style }: { i: number; path: string; tags: Tags | null | undefined; on: boolean; paused: boolean; picked: boolean; where?: boolean; act: { current: Act }; style: CSSProperties }) {
    const off = tags === null || !playable(path);
    const title = tags?.title ?? stem(path);
    return (
      <div className={"row track" + (on ? " now" : "") + (off ? " off" : "") + (picked ? " picked" : "")} style={style} data-i={i}
        onClick={(e) => act.current.pick(i, e)} onDoubleClick={() => act.current.play(i)} onContextMenu={(e) => act.current.menu(i, e)}>
        <button className="track-idx" tabIndex={-1} aria-label={`play ${title}`} onClick={(e) => (e.stopPropagation(), act.current.play(i))} onDoubleClick={(e) => e.stopPropagation()}>
          {on ? <Bars paused={paused} /> : <span className="n" />}
          <span className="p"><Icon name="play" size={13} /></span>
        </button>
        <div className="track-cover"><Cover path={path} px={96} /></div>
        <div className="grow">
          <div className="title">{title}</div>
          <div className="hint">{tags === null ? "this file isn't there any more" : !playable(path) ? `penumbra can't play .${path.split(".").pop()!.toLowerCase()} files` : tags?.artist ?? ""}</div>
        </div>
        {(where || tags?.album) && <div className="track-album" title={where ? parent(path) : undefined}>{where ? base(parent(path)) : tags!.album}</div>}
        <button className="icon-btn row-act" tabIndex={-1} title="add to the queue" aria-label="add to the queue" onClick={(e) => (e.stopPropagation(), act.current.later(i))} onDoubleClick={(e) => e.stopPropagation()}>
          <Icon name="plus" size={15} />
        </button>
        <button className="icon-btn row-act" tabIndex={-1} title="more" aria-label="more" onClick={(e) => act.current.menu(i, e)} onDoubleClick={(e) => e.stopPropagation()}>
          <Icon name="more" size={15} />
        </button>
        <div className="track-dur">{tags?.ms ? fmt(tags.ms) : ""}</div>
      </div>
    );
  },
  (a, b) => a.i === b.i && a.path === b.path && a.tags === b.tags && a.on === b.on && a.paused === b.paused && a.picked === b.picked && a.where === b.where && a.style.top === b.style.top && a.style.height === b.style.height,
);

/** Dragging rows to another place in the list. */
function useDrag(count: number, size: number, picks: Picks, first: number, onMove?: (rows: number[], to: number) => void) {
  const [gap, setGap] = useState<number | null>(null);
  const held = useRef<{ i: number; y: number; id: number; rows: number[] | null; list: HTMLElement; pull: number; at: number } | null>(null);
  const raf = useRef(0);
  useEffect(() => () => cancelAnimationFrame(raf.current), []);
  if (!onMove) return { gap: null, on: {} };

  const aim = () => {
    const h = held.current;
    if (h) setGap(Math.max(0, Math.min(count, Math.round((h.at - h.list.getBoundingClientRect().top) / size))));
  };
  const roll = () => {
    const h = held.current;
    if (!h?.rows) return;
    if (h.pull) (h.list.closest(".main")!.scrollBy({ top: h.pull, behavior: "instant" }), aim());
    raf.current = requestAnimationFrame(roll);
  };
  const end = (drop: boolean) => {
    const h = held.current;
    held.current = null;
    cancelAnimationFrame(raf.current);
    if (h?.rows && drop && gap !== null) onMove(h.rows, gap);
    setGap(null);
  };
  return {
    gap,
    on: {
      onPointerDown: (e: PointerEvent<HTMLElement>) => {
        const row = (e.target as Element).closest<HTMLElement>("[data-i]");
        if (e.button === 0 && row && !(e.target as Element).closest("button")) held.current = { i: +row.dataset.i!, y: e.clientY, at: e.clientY, id: e.pointerId, rows: null, list: e.currentTarget, pull: 0 };
      },
      onPointerMove: (e: PointerEvent<HTMLElement>) => {
        const h = held.current;
        if (!h) return;
        h.at = e.clientY;
        if (!h.rows) {
          if (Math.abs(e.clientY - h.y) < 6) return;
          h.rows = [...picks.hold(first + h.i)].map((n) => n - first).sort((a, b) => a - b);
          h.list.setPointerCapture(h.id);
          raf.current = requestAnimationFrame(roll);
        }
        // close to an edge the list rolls on
        const m = h.list.closest(".main")!.getBoundingClientRect();
        const over = e.clientY - (m.bottom - 120);
        const under = m.top + 90 - e.clientY;
        h.pull = over > 0 ? Math.min(18, over / 5) : under > 0 ? -Math.min(18, under / 5) : 0;
        aim();
      },
      onPointerUp: () => end(true),
      onPointerCancel: () => end(false),
    },
  };
}
