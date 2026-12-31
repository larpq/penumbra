import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import { errText } from "../api";
import { Long } from "../components/Long";
import { openMenu } from "../components/Menu";
import { Grid, Tile } from "../components/Tile";
import { openDialog } from "../components/Dialog";
import { addToMix, NameIt } from "../files/Adder";
import { Collage, Cover, lookAgain } from "../files/Cover";
import { base, below, find, findRoot, lastSeen, openFolder, parent, pickRoot, reveal, root, stem, tagsOf, trail, within, type Listing, type Song } from "../files/files";
import { loadMixes, mixes, newMix, openMix } from "../files/mixes";
import { bring, usePicks } from "../files/picks";
import { playFiles, queueFiles, shuffleFiles } from "../files/play";
import { rowSize, Songs } from "../files/Songs";
import { go, type Route } from "../nav";
import { settings } from "../settings";
import { toast } from "../toast";
import { Empty, Icon, Spinner } from "../ui";

export function Files({ path, tab }: { path?: string; tab?: "playlists" }) {
  const is = root.use((s) => s.is);
  useEffect(() => void findRoot(), []);
  return (
    <div className="page">
      <div className="page-head">
        <h1>files</h1>
        <div className="seg">
          <button className={!tab ? "on" : ""} onClick={() => tab && go({ page: "files", path: before || undefined })}>folders</button>
          <button className={tab ? "on" : ""} onClick={() => go({ page: "files", tab: "playlists" })}>playlists</button>
        </div>
      </div>
      {tab ? <Mixes /> : is === undefined ? <Spinner /> : !is ? <NoFolder /> : <Folder key={is.path} top={is.path} dir={path && within(is.path, path) ? path : is.path} />}
    </div>
  );
}

/** Picks another folder and goes into it. */
const change = () => pickRoot().then((is) => is && go({ page: "files", path: is.path }));

function NoFolder() {
  return (
    <Empty>
      <Icon name="folder" size={44} />
      <div>
        <b className="empty-title">where's your music?</b>
        <p>pick the folder it's in. you'll see the folders inside it, like in a file explorer.<br />nothing gets scanned or uploaded: penumbra only looks into a folder when you open it.</p>
      </div>
      <button className="btn primary" onClick={change}><Icon name="folder" size={15} /> pick a folder</button>
    </Empty>
  );
}

// ---- A folder -------------------------------------------------------------------

type Sort = "name" | "newest";
const SORT = "penumbra.files.sort";
const spots = new Map<string, number>(); // how far each folder was scrolled
let before = ""; // the folder that was open last
export const lastFolder = () => before;

const same = (a: Listing | undefined, b: Listing) =>
  !!a && a.folders.length === b.folders.length && a.songs.length === b.songs.length && a.folders.every((f, i) => f === b.folders[i]) && a.songs.every((s, i) => s.path === b.songs[i].path && s.at === b.songs[i].at);
const count = (n: number, one: string) => `${n.toLocaleString("en")} ${one}${n === 1 ? "" : "s"}`;
const CARD = 68; // a row of folders

function Folder({ top, dir }: { top: string; dir: string }) {
  const [list, setList] = useState<Listing | undefined>(() => lastSeen(dir));
  const [err, setErr] = useState<string | null>(null);
  const [words, setWords] = useState("");
  const [sort, setSort] = useState<Sort>(() => (localStorage.getItem(SORT) === "newest" ? "newest" : "name"));
  const size = rowSize(settings.use((s) => s.compact));
  const box = useRef<HTMLDivElement>(null);

  // ---- what's in it: read now, and again when you come back from another window
  const load = useCallback(() => {
    let live = true;
    openFolder(dir).then(
      (l) => {
        if (!live) return;
        lookAgain();
        setErr(null);
        setList((was) => (same(was, l) ? was : l));
      },
      (e) => live && (setErr(errText(e)), setList(undefined)),
    );
    return () => {
      live = false;
    };
  }, [dir]);
  useEffect(() => load(), [load]);
  useEffect(() => {
    window.addEventListener("focus", load);
    return () => window.removeEventListener("focus", load);
  }, [load]);

  const needle = words.trim().toLowerCase();
  const shown = useMemo(() => {
    if (!list) return { folders: [], songs: [] as Song[] };
    const all = needle.split(/\s+/);
    const fits = (text: string) => all.every((w) => text.includes(w));
    const folders = needle ? list.folders.filter((f) => fits(base(f).toLowerCase())) : list.folders;
    const songs = needle
      ? list.songs.filter(({ path }) => {
          const t = tagsOf(path);
          return fits(`${base(path)} ${t?.title ?? ""} ${t?.artist ?? ""}`.toLowerCase());
        })
      : list.songs;
    return { folders, songs: sort === "newest" ? [...songs].sort((a, b) => b.at - a.at) : songs };
  }, [list, needle, sort]);
  const { folders, songs } = shown;

  // ---- the folders as cards, as many next to each other as fit
  const [cols, setCols] = useState(3);
  useLayoutEffect(() => {
    const el = box.current!;
    const fit = () => setCols(Math.max(1, Math.floor((el.clientWidth + 12) / 222)));
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  // ---- selecting: the folders come first, then the songs
  const F = folders.length;
  const enter = (path: string) => go({ page: "files", path });
  const here: Route = { page: "files", path: dir };
  const paths = useMemo(() => songs.map((s) => s.path), [songs]);
  const show = (i: number) => {
    if (i < F) bring(box.current?.querySelector<HTMLElement>(".folders"), Math.floor(i / cols) * CARD, CARD);
    else bring(box.current?.querySelector<HTMLElement>(".tracks"), (i - F) * size, size);
  };
  const picks = usePicks(F + songs.length, shown, {
    open: (i) => (i < F ? enter(folders[i]) : playFiles(paths, i - F, here)),
    show,
    // up and down go row by row through the cards
    step: (i, by) => (i >= F ? (by < 0 && i === F && F ? F - 1 : i + by) : by > 0 ? (Math.floor(i / cols) === Math.floor((F - 1) / cols) ? F : Math.min(F - 1, i + cols)) : i < cols ? i : i - cols),
  });
  const at = (i: number) => (i < F ? folders[i] : songs[i - F].path);
  const chosen = (from = picks.is) => [...from].sort((a, b) => a - b).map(at);

  // ---- coming back: to where it was, with the folder you were in selected
  const placed = useRef(false);
  useLayoutEffect(() => {
    if (placed.current || !list) return;
    placed.current = true;
    const main = box.current!.closest(".main")!;
    if (before && within(dir, before)) {
      main.scrollTo({ top: spots.get(dir) ?? 0, behavior: "instant" });
      const inside = before === dir ? -1 : folders.findIndex((f) => within(f, before));
      if (inside >= 0) picks.only(inside), requestAnimationFrame(() => show(inside));
    }
    before = dir;
  }, [list]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const main = box.current!.closest(".main")!;
    const keep = () => void (placed.current && spots.set(dir, main.scrollTop));
    main.addEventListener("scroll", keep, { passive: true });
    return () => main.removeEventListener("scroll", keep);
  }, [dir]);

  // ---- songs further down, once you stop typing
  const [deep, setDeep] = useState<Song[] | null>(null);
  useEffect(() => {
    setDeep(null);
    if (needle.length < 2) return;
    let live = true;
    const t = setTimeout(() => {
      find(dir, needle).then(
        (l) => live && setDeep(l.filter((p) => parent(p) !== dir).map((path) => ({ path, at: 0 }))),
        () => live && setDeep([]),
      );
    }, 300);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [needle, dir]);
  const deepPicks = usePicks(0, deep, { open: () => {}, show: () => {} });

  // ---- what the buttons do: to the selection, or to everything here
  const gather = async (from: string[]) => {
    const out: string[] = [];
    try {
      for (const p of from) out.push(...(list?.folders.includes(p) ? await below(p) : [p]));
    } catch (e) {
      toast(errText(e), "bad");
    }
    return out;
  };
  /** Songs lying here, or everything further down if there are only folders. */
  const everything = async () => (paths.length ? paths : gather(folders));
  const [first] = picks.is;
  const single = picks.is.size === 1 && first >= F ? first - F : -1; // one song: the list starts there
  const some = () => (picks.is.size && single < 0 ? gather(chosen()) : everything());
  const play = async () => (single >= 0 ? playFiles(paths, single, here) : playSome(await some(), here));

  const menuFor = (i: number, e: MouseEvent) => {
    const l = chosen(picks.hold(i));
    const one = l.length === 1;
    const song = i >= F;
    openMenu(e, !one ? `${l.length.toLocaleString("en")} selected` : song ? tagsOf(l[0])?.title ?? stem(l[0]) : base(l[0]), [
      ...(song || !one ? [] : [{ label: "open", icon: "folder", run: () => enter(l[0]) }]),
      { label: "play", icon: "play", run: async () => (song && one ? playFiles(paths, i - F, here) : playSome(await gather(l), here)) },
      ...(song && one ? [] : [{ label: "shuffle", icon: "shuffle", run: async () => shuffleFiles(await gather(l), here) }]),
      { label: "play next", icon: "next", run: async () => queueFiles(await gather(l), true) },
      { label: "add to the queue", icon: "queue", run: async () => queueFiles(await gather(l)) },
      { label: "add to a playlist", icon: "plus", run: async () => addToMix(await gather(l)) },
      "-",
      { label: "show in the file explorer", icon: "up", run: () => reveal(at(i)) },
    ]);
  };
  const barMenu = (e: MouseEvent) =>
    openMenu(e, "", [
      { label: "show in the file explorer", icon: "up", run: () => reveal(dir) },
      { label: "look again", icon: "refresh", run: load },
      { label: "pick another folder", icon: "folder", run: change },
    ]);
  const flip = () => {
    const to = sort === "name" ? "newest" : "name";
    localStorage.setItem(SORT, to);
    setSort(to);
  };

  const way = trail(top, dir);
  const crumbs = way.length > 4 ? [way[0], null, ...way.slice(-2)] : way;
  const picked = picks.is.size;

  return (
    <div className="explorer" ref={box} onClick={(e) => e.target === e.currentTarget && picks.only(null)}>
      <div className="toolbar way">
        <button className="btn sm" disabled={dir === top} onClick={() => enter(parent(dir))} aria-label="up one folder" title="up one folder"><Icon name="up" size={14} /></button>
        <div className="crumbs">
          {crumbs.map((p, i) => (
            <span key={p ?? "more"} className={p === null ? "dots" : p === dir ? "last" : undefined}>
              {i > 0 && <i>›</i>}
              {p === null ? (
                <a onClick={(e) => openMenu(e, "", way.slice(1, -2).map((w) => ({ label: base(w), icon: "folder", run: () => enter(w) })))}>…</a>
              ) : p === dir ? (
                <b>{base(p)}</b>
              ) : (
                <a onClick={() => enter(p)} title={p}>{base(p)}</a>
              )}
            </span>
          ))}
        </div>
        <div className="search find">
          <Icon name="search" size={14} />
          <input className="input" value={words} placeholder="find in here" spellCheck={false} onChange={(e) => setWords(e.target.value)} onKeyDown={(e) => e.key === "Escape" && setWords("")} />
        </div>
        <button className="btn sm" onClick={flip} title="what comes first"><Icon name="sort" size={14} /> <span>{sort === "name" ? "by name" : "newest first"}</span></button>
        <button className="btn sm" onClick={barMenu} aria-label="more" title="more"><Icon name="more" size={14} /></button>
      </div>

      {err ? (
        <Empty>
          <span>{err}{dir === top && root.get().is?.there === false ? ". is the drive plugged in?" : ""}</span>
          <div className="flex">
            <button className="btn sm" onClick={() => (findRoot(), load())}><Icon name="refresh" size={14} /> try again</button>
            <button className="btn sm" onClick={dir === top ? change : () => enter(top)}><Icon name="folder" size={14} /> {dir === top ? "pick another folder" : base(top)}</button>
          </div>
        </Empty>
      ) : !list ? (
        <Spinner />
      ) : !list.folders.length && !list.songs.length ? (
        <Empty>there's no music in this folder.</Empty>
      ) : (
        <>
          <div className="flex acts">
            <button className="btn sm primary" onClick={play}><Icon name="play" size={12} /> play</button>
            <button className="btn sm" onClick={async () => shuffleFiles(await some(), here)}><Icon name="shuffle" size={14} /> shuffle</button>
            <button className="btn sm" onClick={async () => addToMix(await (picked ? gather(chosen()) : everything()))}><Icon name="plus" size={14} /> add to a playlist</button>
            <span className="muted small">{picked > 1 ? `${picked.toLocaleString("en")} selected` : [F ? count(F, "folder") : "", songs.length ? count(songs.length, "song") : ""].filter(Boolean).join(", ")}</span>
          </div>
          {F > 0 && (
            <Long count={Math.ceil(F / cols)} size={CARD} className="folders">
              {(r, style) => (
                <div key={r} className="folder-row" style={{ ...style, gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
                  {folders.slice(r * cols, (r + 1) * cols).map((f, c) => {
                    const i = r * cols + c;
                    return (
                      <div key={f} className={"folder" + (picks.is.has(i) ? " picked" : "")} title={base(f)} onClick={(e) => picks.click(i, e)} onDoubleClick={() => enter(f)} onContextMenu={(e) => menuFor(i, e)}>
                        <div className="folder-art"><Cover path={f} px={96} none={null} /></div>
                        <div className="folder-name">{base(f)}</div>
                      </div>
                    );
                  })}
                </div>
              )}
            </Long>
          )}
          {songs.length > 0 && <Songs songs={songs} picks={picks} first={F} onMenu={(i, e) => menuFor(F + i, e)} onPlay={(i) => playFiles(paths, i, here)} />}
          {needle && !F && !songs.length && !deep?.length && <Empty>{deep || needle.length < 2 ? <>nothing in here is called “{words.trim()}”</> : <Spinner />}</Empty>}
          {!!deep?.length && (
            <>
              <h2>further down</h2>
              <Songs songs={deep} picks={deepPicks} where onPlay={(i) => playFiles(deep.map((s) => s.path), i, here)} />
            </>
          )}
        </>
      )}
    </div>
  );
}

const playSome = (l: string[], from: Route) => (l.length ? playFiles(l, 0, from) : toast("there are no songs in there", "info"));

// ---- Playlists ------------------------------------------------------------------

function Mixes() {
  const all = mixes.use((s) => s.all);
  useEffect(() => void loadMixes(), []);
  const create = () =>
    openDialog(<NameIt title="a new playlist" button="create" done={async (name) => {
      const id = await newMix(name);
      if (id) go({ page: "mix", id });
    }} />);
  if (!all) return <Spinner />;
  if (!all.length)
    return (
      <Empty>
        <span>no playlists yet. right click a song or a folder and pick “add to a playlist”, or start with an empty one.</span>
        <button className="btn" onClick={create}><Icon name="plus" size={14} /> new playlist</button>
      </Empty>
    );
  return (
    <>
      <div className="flex acts"><button className="btn sm" onClick={create}><Icon name="plus" size={14} /> new playlist</button></div>
      <Grid>
        {all.map((m, i) => (
          <Tile key={m.id} i={i} art={<Collage paths={m.first} />} title={m.name} sub={count(m.count, "song")} onOpen={() => go({ page: "mix", id: m.id })}
            onPlay={m.count ? () => openMix(m.id).then(([, l]) => playSome(l, { page: "mix", id: m.id }), (e) => toast(errText(e), "bad")) : undefined} />
        ))}
      </Grid>
    </>
  );
}
