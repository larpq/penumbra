// Plays music files from this computer. Two <audio> elements take turns: the next
// song is loaded before the current one ends, so there's hardly a gap between them.
import type { Route } from "../nav";
import { handTo, isFile, livePosition, player, type Source } from "../player";
import { createStore } from "../store";
import { toast } from "../toast";
import type { Img } from "../types";
import { asTrack, base, coverUrl, covers, needTags, parent, playable, songUrl, tagsOf } from "./files";

type Queue = {
  list: string[]; // what was started, the way it was shown
  order: number[]; // the way it's played
  at: number; // how far along `order`
  later: string[]; // these go before the rest of the list
  now: string | null;
  from: Route | null; // the page it was started on
};
const EMPTY: Queue = { list: [], order: [], at: 0, later: [], now: null, from: null };
export const queue = createStore<Queue>(EMPTY);

const mixed = (l: number[]) => {
  for (let i = l.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [l[i], l[j]] = [l[j], l[i]];
  }
  return l;
};
const line = (n: number) => Array.from({ length: n }, (_, i) => i);
/** `first` starts, the others follow in any order. */
const mixedFrom = (all: number[], first: number) => [first, ...mixed(all.filter((i) => i !== first))];

// ---- The two players ----------------------------------------------------------

// webkit on linux doesn't take sound from a protocol of our own, so there the whole song is fetched first.
const WHOLE = /linux/i.test(navigator.userAgent) && !/chrome|android/i.test(navigator.userAgent);

class Deck {
  el = new Audio();
  path = "";
  private blob = "";

  constructor() {
    this.el.preload = "auto";
    for (const type of ["playing", "pause", "ended", "error", "loadedmetadata", "timeupdate", "seeked"] as const) this.el.addEventListener(type, () => decks[on] === this && this.path && heard[type]?.());
  }
  async load(path: string) {
    if (this.path === path && !this.el.error) return;
    this.empty();
    this.path = path;
    if (!WHOLE) return void (this.el.src = songUrl(path));
    const blob = await fetch(songUrl(path)).then((r) => (r.ok ? r.blob() : null), () => null);
    if (this.path !== path) return;
    this.el.src = blob ? (this.blob = URL.createObjectURL(blob)) : songUrl(path);
  }
  empty() {
    this.path = "";
    this.el.pause();
    if (this.el.hasAttribute("src")) {
      this.el.removeAttribute("src");
      this.el.load();
    }
    if (this.blob) URL.revokeObjectURL(this.blob);
    this.blob = "";
  }
}
let on = 0; // the one that's heard
const decks = [new Deck(), new Deck()];

const here = () => decks[on].el;
let broken = 0; // songs in a row that wouldn't play

const place = (paused = here().paused) => player.set({ paused, position: here().currentTime * 1000, stamp: performance.now() });
const heard: Partial<Record<string, () => void>> = {
  playing: () => {
    broken = 0;
    place(false);
    told();
  },
  pause: () => {
    if (here().ended) return;
    place(true);
    told();
  },
  seeked: () => (place(), told()),
  loadedmetadata: () => {
    const s = here().duration;
    if (Number.isFinite(s) && s > 0) player.set({ duration: s * 1000 });
    told();
  },
  timeupdate: () => {
    const el = here();
    // a disk that had to spin up first, or a computer that slept
    if (!el.paused && Math.abs(livePosition() - el.currentTime * 1000) > 350) place(false);
    if (el.duration - el.currentTime < 25) ahead();
  },
  ended: () => go(true),
  error: () => {
    const name = tagsOf(decks[on].path)?.title ?? base(decks[on].path);
    toast(here().error?.code === 4 ? `can't play "${name}"` : `"${name}" stopped working halfway`, "bad");
    // one bad file is skipped, but a drive that's gone shouldn't run through a thousand songs
    if (++broken < 4 && nextUp()) go(true);
    else player.set({ paused: true });
  },
};

/** Loads the next song, so it can start the moment this one ends. */
function ahead() {
  const next = player.get().repeat === "track" ? null : nextUp();
  if (!next || next === decks[on].path || next === decks[1 - on].path) return;
  decks[1 - on].load(next);
  needTags(next);
}

function start(path: string) {
  if (decks[1 - on].path === path) {
    decks[on].empty();
    on = 1 - on;
  }
  handTo(source);
  const deck = decks[on];
  deck.load(path).then(() => {
    if (deck !== decks[on] || deck.path !== path) return;
    if (deck.el.currentTime) deck.el.currentTime = 0;
    deck.el.play().catch((e) => e.name === "NotAllowedError" && player.set({ paused: true }));
  });
  dress(path);
}

// ---- What the rest of the app sees ----------------------------------------------

let worn = { print: 0, images: [] as Img[], dir: "" }; // the cover that's showing
let picture: MediaImage | null = null; // for the system's media controls

/** Shows the song. Its tags and cover may take a moment. */
async function dress(path: string) {
  const same = worn.dir === parent(path); // probably the same album: don't blink
  player.set({ track: asTrack(path, same ? worn.images : covers(path)), duration: tagsOf(path)?.ms ?? 0, position: 0, stamp: performance.now(), paused: false });
  const [, blob] = await Promise.all([needTags(path), fetch(coverUrl(path, 300)).then((r) => (r.ok ? r.blob() : null), () => null)]);
  const bytes = blob && new Uint8Array(await blob.arrayBuffer());
  if (queue.get().now !== path) return;
  let print = 0;
  if (bytes) for (let i = 0; i < bytes.length; i++) print = (Math.imul(print, 31) + bytes[i]) | 0;
  // the same picture keeps its address, so nothing fades from a cover to itself
  worn = { print, dir: parent(path), images: !bytes ? [] : print === worn.print && worn.images.length ? worn.images : covers(path) };
  player.set((s) => ({ track: asTrack(path, worn.images), duration: s.duration || (tagsOf(path)?.ms ?? 0) }));
  const old = picture;
  picture = blob && { src: URL.createObjectURL(blob), sizes: "300x300", type: blob.type };
  card();
  if (old) setTimeout(() => URL.revokeObjectURL(old.src), 5000); // the system may still be fetching it
}

const media = navigator.mediaSession as MediaSession | undefined;
/** The song in the system's media controls. */
function card() {
  const t = player.get().track;
  if (!media || !t || !isFile(t)) return;
  media.metadata = new MediaMetadata({ title: t.name, artist: t.artists.map((a) => a.name).join(", "), album: t.album?.name, artwork: picture ? [picture] : [] });
}
function told() {
  if (!media) return;
  const s = player.get();
  media.playbackState = s.paused ? "paused" : "playing";
  if (s.duration > 0) media.setPositionState?.({ duration: s.duration / 1000, position: Math.min(livePosition(), s.duration) / 1000 });
}
function buttons(work: boolean) {
  if (!media) return;
  const does: Partial<Record<MediaSessionAction, (d: MediaSessionActionDetails) => void>> = {
    play: () => here().paused && source.toggle(),
    pause: () => !here().paused && source.toggle(),
    stop: () => here().pause(),
    nexttrack: () => source.next(),
    previoustrack: () => source.previous(),
    seekto: (d) => d.seekTime != null && source.seek(d.seekTime * 1000),
  };
  for (const [k, f] of Object.entries(does)) {
    try {
      media.setActionHandler(k as MediaSessionAction, work ? f : null);
    } catch {
      /* an older webview doesn't know this button */
    }
  }
  if (!work) (media.metadata = null), (media.playbackState = "none");
}

// ---- The queue ----------------------------------------------------------------

function nextUp(): string | null {
  const q = queue.get();
  if (q.later.length) return q.later[0];
  if (q.at + 1 < q.order.length) return q.list[q.order[q.at + 1]];
  return player.get().repeat === "context" && q.order.length ? q.list[q.order[0]] : null;
}

/** On to the next song, by itself or because somebody asked for it. */
function go(byItself: boolean) {
  const q = queue.get();
  const { repeat, shuffle } = player.get();
  if (byItself && repeat === "track" && !broken) {
    here().currentTime = 0;
    return void here().play().catch(() => {});
  }
  if (q.later.length) queue.set({ now: q.later[0], later: q.later.slice(1) });
  else if (q.at + 1 < q.order.length) queue.set({ at: q.at + 1, now: q.list[q.order[q.at + 1]] });
  else if (q.order.length && (repeat === "context" || !byItself)) {
    const order = shuffle ? mixed([...q.order]) : q.order;
    if (shuffle && order[0] === q.order[q.at]) order.push(order.shift()!); // not the same song twice in a row
    queue.set({ order, at: 0, now: q.list[order[0]] });
  } else {
    // the end
    here().currentTime = 0;
    return place(true);
  }
  start(queue.get().now!);
}

const source: Source = {
  toggle() {
    const el = here();
    if (!el.paused) return el.pause();
    if (el.error || !decks[on].path) return queue.get().now ? start(queue.get().now!) : undefined;
    player.set({ paused: false, stamp: performance.now() });
    el.play().catch(() => player.set({ paused: true }));
  },
  next: () => go(false),
  previous() {
    const q = queue.get();
    const now = q.list[q.order[q.at]];
    if (q.now !== now && now) queue.set({ now }); // back from a song that was queued
    else if (q.at > 0) queue.set({ at: q.at - 1, now: q.list[q.order[q.at - 1]] });
    else return source.seek(0);
    start(queue.get().now!);
  },
  seek(ms) {
    here().currentTime = ms / 1000;
  },
  volume(v) {
    for (const d of decks) d.el.volume = v;
  },
  shuffle(yes) {
    const q = queue.get();
    if (!q.list.length) return;
    const now = q.order[q.at];
    const order = yes ? mixedFrom(q.order, now) : [...q.order].sort((a, b) => a - b);
    queue.set({ order, at: order.indexOf(now) });
    decks[1 - on].empty(); // something else comes next now
  },
  stop() {
    for (const d of decks) d.empty();
    queue.set(EMPTY);
    buttons(false);
  },
};

/** Plays a list, from the song at `index` on. */
export function playFiles(list: string[], index: number, from: Route | null = null) {
  const want = list[index];
  if (!playable(want)) return toast(`"${base(want)}" is a kind of file penumbra can't play`, "bad");
  const now = list.slice(0, index).filter(playable).length;
  list = list.filter(playable);
  broken = 0;
  queue.set({ list, order: player.get().shuffle ? mixedFrom(line(list.length), now) : line(list.length), at: player.get().shuffle ? 0 : now, later: [], now: want, from });
  buttons(true);
  start(want);
}
export function shuffleFiles(list: string[], from: Route | null = null) {
  list = list.filter(playable);
  if (!list.length) return toast("there's nothing in here to play", "info");
  player.set({ shuffle: true });
  playFiles(list, Math.floor(Math.random() * list.length), from);
}

/** Behind the song that's playing, or behind everything that was queued already. */
export function queueFiles(paths: string[], first = false) {
  paths = paths.filter(playable);
  if (!paths.length) return;
  if (!player.get().files) {
    if (!player.get().paused) return toast("files can't join spotify's queue. play one of them, and the queue is theirs", "info");
    return playFiles(paths, 0);
  }
  queue.set((q) => ({ later: first ? [...paths, ...q.later] : [...q.later, ...paths] }));
  toast(paths.length === 1 ? `"${tagsOf(paths[0])?.title ?? base(paths[0])}" ${first ? "plays next" : "is in the queue"}` : `${paths.length} songs ${first ? "play next" : "are in the queue"}`, "good");
}

/** What comes after the current song: the queued ones, then the rest of the list. */
export function comesNext(q: Queue, most: number) {
  const out = q.later.slice(0, most);
  for (let i = q.at + 1; i < q.order.length && out.length < most; i++) out.push(q.list[q.order[i]]);
  return out;
}

/** Skips ahead to the nth song that comes next. */
export function jumpTo(n: number) {
  const q = queue.get();
  if (n < q.later.length) queue.set({ now: q.later[n], later: q.later.slice(n + 1) });
  else {
    const at = q.at + 1 + n - q.later.length;
    queue.set({ later: [], at, now: q.list[q.order[at]] });
  }
  start(queue.get().now!);
}
/** Takes songs that come next out again. The numbers are places in `comesNext`. */
export function dropNext(rows: number[]) {
  const out = new Set(rows);
  queue.set((q) => ({ later: q.later.filter((_, i) => !out.has(i)), order: q.order.filter((_, i) => i <= q.at || !out.has(i - q.at - 1 + q.later.length)) }));
}
/** Moves some of them in front of the song at `to`. */
export function moveNext(rows: number[], to: number) {
  const q = queue.get();
  // the queued ones join the list, so all of them can stand anywhere
  const next = [...q.later.map((_, i) => q.list.length + i), ...q.order.slice(q.at + 1)];
  const out = new Set(rows);
  const rest = (a: number, b: number) => next.slice(a, b).filter((_, i) => !out.has(a + i));
  queue.set({ list: [...q.list, ...q.later], later: [], order: [...q.order.slice(0, q.at + 1), ...rest(0, to), ...rows.map((i) => next[i]), ...rest(to, next.length)] });
}
