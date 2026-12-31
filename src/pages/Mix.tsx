import { useEffect, useMemo, useRef, useState } from "react";
import { errText } from "../api";
import { closeDialog, openDialog } from "../components/Dialog";
import { NameIt } from "../files/Adder";
import { Collage, useCover } from "../files/Cover";
import type { Song } from "../files/files";
import { deleteMix, fronts, openMix, saveMix } from "../files/mixes";
import { bring, usePicks } from "../files/picks";
import { playFiles, shuffleFiles } from "../files/play";
import { rowSize, Songs } from "../files/Songs";
import { goBack } from "../nav";
import { settings } from "../settings";
import { toast } from "../toast";
import { Empty, Icon, Spinner } from "../ui";
import { BackBtn, Hero } from "./Hero";

/** A playlist made of files. */
export function Mix({ id }: { id: string }) {
  const [mix, setMix] = useState<{ name: string; songs: string[] } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const size = rowSize(settings.use((s) => s.compact));
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let live = true;
    openMix(id).then(
      ([name, songs]) => live && setMix({ name, songs }),
      (e) => live && setErr(errText(e)),
    );
    return () => {
      live = false;
    };
  }, [id]);

  const songs = useMemo<Song[]>(() => (mix?.songs ?? []).map((path) => ({ path, at: 0 })), [mix?.songs]);
  const bg = useCover(useMemo(() => songs.slice(0, 3).map((s) => s.path), [songs]), 640);
  const from = { page: "mix", id } as const;
  const play = (i: number) => playFiles(mix!.songs, i, from);

  /** Shows the change right away and puts it back if it couldn't be saved. */
  const change = async (next: string[], undo?: string) => {
    const was = mix!;
    setMix({ ...was, songs: next });
    if (!(await saveMix(id, was.name, next))) return setMix(was);
    if (undo) toast(undo, "info", { label: "undo", run: () => (setMix(was), saveMix(id, was.name, was.songs)) }, 7000);
  };
  const remove = (rows: number[]) => {
    const out = new Set(rows);
    change(mix!.songs.filter((_, i) => !out.has(i)), rows.length === 1 ? "took a song out" : `took ${rows.length} songs out`);
  };
  const move = (rows: number[], to: number) => {
    const out = new Set(rows);
    const rest = (a: number, b: number) => mix!.songs.slice(a, b).filter((_, i) => !out.has(a + i));
    const next = [...rest(0, to), ...rows.map((i) => mix!.songs[i]), ...rest(to, mix!.songs.length)];
    if (next.some((p, i) => p !== mix!.songs[i])) change(next);
  };
  const picks = usePicks(songs.length, songs, { open: play, show: (i) => bring(list.current?.querySelector<HTMLElement>(".tracks"), i * size, size), remove });

  if (err) return <div className="page"><BackBtn onClick={goBack} /><p className="err">{err}</p></div>;
  if (!mix) return <div className="page"><Spinner /></div>;

  const rename = () =>
    openDialog(<NameIt title="rename the playlist" is={mix.name} button="rename" done={async (name) => {
      if (await saveMix(id, name, mix.songs)) setMix({ ...mix, name });
    }} />);
  const ask = () =>
    openDialog(
      <>
        <b>delete “{mix.name}”?</b>
        <p>only the list goes away. the songs stay where they are.</p>
        <div className="flex modal-foot">
          <button className="btn sm" autoFocus onClick={closeDialog}>keep it</button>
          <button className="btn sm danger" onClick={async () => (closeDialog(), (await deleteMix(id)) && goBack())}><Icon name="bin" size={14} /> delete</button>
        </div>
      </>,
    );

  return (
    <div className="page">
      <BackBtn onClick={goBack} />
      <Hero img={bg} art={<Collage paths={fronts(mix.songs)} />} kind="playlist of files" title={mix.name} sub={<span>{songs.length.toLocaleString("en")} {songs.length === 1 ? "song" : "songs"}</span>}>
        <button className="btn primary" disabled={!songs.length} onClick={() => play(0)}><Icon name="play" size={14} /> play</button>
        <button className="btn" disabled={!songs.length} onClick={() => shuffleFiles(mix.songs, from)}><Icon name="shuffle" size={14} /> shuffle</button>
        <button className="btn" onClick={rename} aria-label="rename" title="rename"><Icon name="pen" size={14} /></button>
        <button className="btn danger" onClick={ask} aria-label="delete" title="delete"><Icon name="bin" size={14} /></button>
      </Hero>
      <div className="mt" ref={list}>
        {songs.length ? <Songs songs={songs} picks={picks} onPlay={play} onRemove={remove} onMove={move} /> : <Empty>it's empty. right click a song or a folder in your files and pick “add to a playlist”.</Empty>}
      </div>
    </div>
  );
}
