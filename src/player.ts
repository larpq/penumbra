// Playback engine. penumbra registers itself as a Spotify Connect device via
// the Web Playback SDK (needs Premium and a webview with DRM). When that
// device is active, state comes from SDK events; otherwise penumbra acts as
// a remote for whatever device is playing, through the Web API.
// Files from this computer have a player of their own (src/files/play.ts).
// While that one has the stage, every button in here goes to it.
import { account, api, ApiError, errText, idOf } from "./api";
import { auth, getToken } from "./auth";
import { settings } from "./settings";
import { createStore } from "./store";
import { toast } from "./toast";
import type { Device, Track } from "./types";

export type Repeat = "off" | "context" | "track";
export type SdkProblem = null | "premium" | "drm" | "auth" | "loading";

export type PState = {
  localId: string | null; // our SDK device id once ready
  sdk: SdkProblem;
  track: Track | null;
  contextUri: string | null;
  paused: boolean;
  position: number; // ms at `stamp`
  stamp: number; // performance.now()
  duration: number;
  shuffle: boolean;
  repeat: Repeat;
  volume: number; // 0..1 slider position (the volume curve maps it to loudness)
  device: Device | null; // the active device, ours or remote
  files: boolean; // it's a file from this computer, spotify has nothing to do with it
  busy: boolean;
};

export const player = createStore<PState>({
  localId: null,
  sdk: "loading",
  track: null,
  contextUri: null,
  paused: true,
  position: 0,
  stamp: performance.now(),
  duration: 0,
  shuffle: false,
  repeat: "off",
  volume: Number(localStorage.getItem("penumbra.volume") ?? 0.6),
  device: null,
  files: false,
  busy: false,
});

let sdkPlayer: Spotify.Player | null = null;

/** Slider position -> loudness. "natural" follows how loudness is heard, so the low end isn't all jumps. */
const loud = (p: number) => (settings.get().volume_curve === "natural" ? p * p : p);
const pos = (a: number) => (settings.get().volume_curve === "natural" ? Math.sqrt(a) : a);
/** The sound comes out of this window. */
export const isLocal = () => {
  const s = player.get();
  return s.files || (!!s.localId && s.device?.id === s.localId);
};
/** A song that's a file on this computer. */
export const isFile = (t: { uri: string } | null | undefined) => !!t?.uri.startsWith("file:");
export const livePosition = () => {
  const s = player.get();
  return s.paused ? s.position : Math.min(s.duration || Infinity, s.position + (performance.now() - s.stamp));
};

// ---- Files from this computer -------------------------------------------

export type Source = {
  toggle: () => void;
  next: () => void;
  previous: () => void;
  seek: (ms: number) => void;
  volume: (loudness: number) => void;
  shuffle: (on: boolean) => void;
  stop: () => void;
};
let source: Source | null = null;
let since = 0;
const ownVolume = () => Number(localStorage.getItem("penumbra.volume") ?? 0.6);

/** `s` takes the stage. Only one thing plays at a time, so spotify goes quiet. */
export function handTo(s: Source) {
  if (source === s) return;
  const was = player.get();
  const remote = !!was.device && was.device.id !== was.localId;
  source = s;
  since = performance.now();
  if (!was.paused && was.device) {
    if (remote) api(`/me/player/pause${q(was.device.id)}`, { method: "PUT" }).catch(() => {});
    else sdkPlayer?.pause().catch(() => {});
  }
  // The volume of a phone or a speaker isn't the one to use here.
  player.set({ files: true, contextUri: null, ...(remote ? { device: null, volume: ownVolume() } : {}) });
  s.volume(loud(player.get().volume));
}

/** Spotify gets its turn back. */
function takeBack() {
  if (!source) return;
  source.stop();
  source = null;
  player.set({ files: false, paused: true });
  sdkPlayer?.setVolume(loud(player.get().volume)).catch(() => {});
}

// ---- SDK --------------------------------------------------------------

export function startSdk() {
  if (sdkPlayer || document.getElementById("spotify-sdk")) return;
  window.onSpotifyWebPlaybackSDKReady = () => {
    const p = new window.Spotify!.Player({
      name: "penumbra",
      getOAuthToken: (cb) => getToken().then(cb, () => {}),
      volume: loud(player.get().volume),
      enableMediaSession: true,
    });
    sdkPlayer = p;
    p.addListener("ready", ({ device_id }) => {
      player.set({ localId: device_id, sdk: null });
      if (settings.get().take_over) transfer(device_id, false).catch(() => {});
      refresh();
    });
    p.addListener("not_ready", () => player.set({ localId: null }));
    p.addListener("initialization_error", () => player.set({ sdk: "drm" }));
    p.addListener("authentication_error", () => {
      player.set({ sdk: "auth" });
      getToken(true).then(() => p.connect(), () => {});
    });
    p.addListener("account_error", () => {
      player.set({ sdk: "premium" });
      account.set({ premium: false });
    });
    p.addListener("playback_error", (e) => toast(`playback error: ${e.message.toLowerCase()}`, "bad"));
    p.addListener("autoplay_failed", () => toast("click play to start audio", "info"));
    p.addListener("player_state_changed", (st) => {
      if (source) {
        if (!st || st.paused) return;
        // Still going right after the switch: it hasn't heard yet. Later on it means
        // that somebody started spotify in here from another device.
        if (performance.now() - since < 2500) return void p.pause().catch(() => {});
        takeBack();
      }
      if (!st) {
        // Our device stopped being the active one.
        if (isLocal()) player.set({ device: null });
        refresh();
        return;
      }
      fromSdk(st);
    });
    p.connect().then((ok) => {
      if (!ok) player.set({ sdk: "drm" });
    });
  };
  const s = document.createElement("script");
  s.id = "spotify-sdk";
  s.src = "https://sdk.scdn.co/spotify-player.js";
  s.async = true;
  s.onerror = () => player.set({ sdk: "drm" });
  document.head.appendChild(s);
  // A webview without EME support never fires ready.
  setTimeout(() => {
    if (player.get().sdk === "loading") player.set({ sdk: "drm" });
  }, 15000);
}

const REPEAT: Repeat[] = ["off", "context", "track"];

function fromSdk(st: Spotify.PlaybackState) {
  const t = st.track_window.current_track;
  const s = player.get();
  const track: Track = {
    id: t.id || idOf(t.uri),
    name: t.name,
    uri: t.uri,
    duration_ms: t.duration_ms,
    artists: t.artists.map((a) => ({ name: a.name, uri: a.uri, id: idOf(a.uri) })),
    album: { id: idOf(t.album.uri), name: t.album.name, uri: t.album.uri, images: t.album.images, artists: [] },
  };
  player.set({
    track: s.track?.uri === track.uri && s.track.album?.images?.length ? { ...s.track, ...track, album: s.track.album } : track,
    contextUri: st.context?.uri ?? null,
    paused: st.paused,
    position: st.position,
    stamp: performance.now(),
    duration: st.duration,
    shuffle: st.shuffle,
    repeat: REPEAT[st.repeat_mode] ?? "off",
    device: s.localId ? { id: s.localId, name: "penumbra", type: "Computer", is_active: true, volume_percent: Math.round(loud(s.volume) * 100) } : s.device,
  });
}

// ---- Polling the Web API ------------------------------------------------

type PlaybackResponse = {
  device: Device;
  is_playing: boolean;
  progress_ms: number | null;
  item: Track | null;
  shuffle_state: boolean;
  repeat_state: Repeat;
  context: { uri: string } | null;
} | null;

let pollTimer = 0;
let inflight = false;

export async function refresh() {
  if (inflight || source || !auth.get().tokens) return;
  inflight = true;
  try {
    const r = await api<PlaybackResponse>("/me/player?additional_types=episode");
    if (source) return;
    if (!r) {
      if (!isLocal()) player.set({ device: null, paused: true });
      return;
    }
    if (r.device?.id && r.device.id === player.get().localId && sdkPlayer) {
      // Our own device: SDK events are authoritative, just keep the richer track.
      const s = player.get();
      if (r.item && r.item.uri === s.track?.uri) player.set({ track: r.item, device: r.device });
      else if (!s.track && r.item) player.set({ track: r.item });
      player.set({ device: r.device });
      return;
    }
    player.set({
      device: r.device,
      track: r.item,
      contextUri: r.context?.uri ?? null,
      paused: !r.is_playing,
      position: r.progress_ms ?? 0,
      stamp: performance.now(),
      duration: r.item?.duration_ms ?? 0,
      shuffle: r.shuffle_state,
      repeat: r.repeat_state,
      volume: r.device?.volume_percent != null ? pos(r.device.volume_percent / 100) : player.get().volume,
    });
  } catch {
    /* transient: next poll tries again */
  } finally {
    inflight = false;
  }
}

/** Poll at a pace that respects the developer-mode quota. */
export function startPolling() {
  const tick = () => {
    const eco = settings.get().eco;
    const hidden = document.visibilityState === "hidden";
    const local = isLocal();
    const base = { live: 2500, balanced: 5000, saver: 15000 }[settings.get().refresh] ?? 5000;
    const ms = local ? Math.max(base, 20000) : hidden ? 30000 : eco ? Math.max(base, 10000) : base;
    if (!hidden || !local) refresh();
    pollTimer = window.setTimeout(tick, ms);
  };
  clearTimeout(pollTimer);
  tick();
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") refresh();
  });
}

const soon = () => {
  setTimeout(refresh, 400);
  setTimeout(refresh, 1500);
};

// ---- Commands -------------------------------------------------------------

/** Device id to send a command to: the active one, else ours. */
function target(): string | null {
  const s = player.get();
  return s.device?.id ?? s.localId;
}
const q = (id: string | null) => (id ? `?device_id=${id}` : "");

async function run(fn: () => Promise<unknown>) {
  if (!auth.get().tokens) return;
  try {
    await fn();
  } catch (e) {
    if (e instanceof ApiError && e.reason === "NO_ACTIVE_DEVICE") {
      toast(player.get().localId ? "nothing is playing yet, pick something to play" : "no spotify device is available, open spotify somewhere or pick a device", "info");
    } else if (e instanceof ApiError && e.reason === "PREMIUM_REQUIRED") {
      toast("playback needs spotify premium. browsing still works.", "bad");
    } else toast(errText(e), "bad");
    // Coming from files, their last song would still be standing there.
    if (!source && isFile(player.get().track)) player.set({ track: null, position: 0, duration: 0 });
    refresh();
  }
}

/** The SDK needs a user gesture before it may make sound in some webviews. */
export function unlockAudio() {
  sdkPlayer?.activateElement().catch(() => {});
}

export function togglePlay() {
  if (source) return source.toggle();
  const s = player.get();
  if (!auth.get().tokens) return toast("nothing is playing yet, open a song from your files", "info");
  unlockAudio();
  if (isLocal() && sdkPlayer) {
    player.set({ paused: !s.paused, position: livePosition(), stamp: performance.now() });
    return run(() => sdkPlayer!.togglePlay());
  }
  if (!s.device) {
    // Nothing active: wake playback on our own device.
    if (s.localId) return run(() => transfer(s.localId!, true));
    return run(() => api("/me/player/play", { method: "PUT" }));
  }
  const pause = !s.paused;
  player.set({ paused: pause, position: livePosition(), stamp: performance.now() });
  return run(async () => {
    await api(`/me/player/${pause ? "pause" : "play"}${q(target())}`, { method: "PUT" });
    soon();
  });
}

/** Pause if playing (sleep timer). */
export function pause() {
  if (!player.get().paused) return togglePlay();
}

export function next() {
  if (source) return source.next();
  if (isLocal() && sdkPlayer) return run(() => sdkPlayer!.nextTrack());
  return run(async () => {
    await api(`/me/player/next${q(target())}`, { method: "POST" });
    soon();
  });
}

export function previous() {
  // Like every player: restart the track unless we're near its start.
  if (livePosition() > 3500) return seek(0);
  if (source) return source.previous();
  if (isLocal() && sdkPlayer) return run(() => sdkPlayer!.previousTrack());
  return run(async () => {
    await api(`/me/player/previous${q(target())}`, { method: "POST" });
    soon();
  });
}

export function seek(ms: number) {
  const s = player.get();
  ms = Math.max(0, Math.min(s.duration || ms, ms));
  player.set({ position: ms, stamp: performance.now() });
  if (source) return source.seek(ms);
  if (isLocal() && sdkPlayer) return run(() => sdkPlayer!.seek(ms));
  return run(() => api(`/me/player/seek?position_ms=${Math.round(ms)}${target() ? `&device_id=${target()}` : ""}`, { method: "PUT" }));
}

let volTimer = 0;
let lastVolume = 0.6;
export function setVolume(v: number) {
  v = Math.max(0, Math.min(1, v));
  player.set({ volume: v });
  localStorage.setItem("penumbra.volume", String(v));
  if (source) return source.volume(loud(v));
  if (isLocal() && sdkPlayer) {
    sdkPlayer.setVolume(loud(v)).catch(() => {});
    return;
  }
  // Remote devices: throttle so dragging doesn't burn the quota.
  clearTimeout(volTimer);
  volTimer = window.setTimeout(() => {
    run(() => api(`/me/player/volume?volume_percent=${Math.round(loud(v) * 100)}${target() ? `&device_id=${target()}` : ""}`, { method: "PUT" }));
  }, 180);
}
export function nudgeVolume(d: number) {
  setVolume(player.get().volume + d);
}
export function toggleMute() {
  const v = player.get().volume;
  if (v > 0) {
    lastVolume = v;
    setVolume(0);
  } else setVolume(lastVolume || 0.6);
}

export function toggleShuffle() {
  const on = !player.get().shuffle;
  player.set({ shuffle: on });
  if (source) return source.shuffle(on);
  return run(() => api(`/me/player/shuffle?state=${on}${target() ? `&device_id=${target()}` : ""}`, { method: "PUT" }));
}

export function cycleRepeat() {
  const cur = player.get().repeat;
  const nxt = REPEAT[(REPEAT.indexOf(cur) + 1) % 3];
  player.set({ repeat: nxt });
  if (source) return;
  return run(() => api(`/me/player/repeat?state=${nxt}${target() ? `&device_id=${target()}` : ""}`, { method: "PUT" }));
}

/** Play a context (album, playlist, artist), optionally starting at a track. */
export function playContext(contextUri: string, offsetUri?: string) {
  unlockAudio();
  const body: Record<string, unknown> = { context_uri: contextUri };
  if (offsetUri && !contextUri.includes(":artist:")) body.offset = { uri: offsetUri };
  return startPlay(body);
}

/** Play a list of track uris starting at `index`. */
export function playUris(uris: string[], index = 0) {
  unlockAudio();
  // Spotify caps the uris list; keep a window around the chosen track.
  const start = Math.max(0, index - 50);
  const slice = uris.slice(start, start + 300);
  return startPlay({ uris: slice, offset: { position: index - start } });
}

function startPlay(body: Record<string, unknown>) {
  return run(async () => {
    if (source) {
      takeBack();
      if (!player.get().localId) await refresh(); // it may still be open on another device
    }
    const s = player.get();
    const dev = s.device?.id ?? s.localId;
    if (!dev) throw new ApiError(404, "no active device", "NO_ACTIVE_DEVICE");
    player.set({ busy: true });
    try {
      await api(`/me/player/play?device_id=${dev}`, { method: "PUT", json: body });
    } finally {
      player.set({ busy: false });
    }
    soon();
  });
}

export function addToQueue(uri: string, name?: string) {
  if (source) return toast("spotify songs can't join a queue of files. play one, and the queue is spotify's again", "info");
  return run(async () => {
    await api(`/me/player/queue?uri=${encodeURIComponent(uri)}${target() ? `&device_id=${target()}` : ""}`, { method: "POST" });
    toast(name ? `added "${name.toLowerCase()}" to the queue` : "added to the queue", "good");
  });
}

export async function devices(): Promise<Device[]> {
  const r = await api<{ devices: Device[] }>("/me/player/devices");
  return r?.devices ?? [];
}

export async function transfer(id: string, play: boolean) {
  await api("/me/player", { method: "PUT", json: { device_ids: [id], play } });
  soon();
}
export const transferTo = (id: string) =>
  run(async () => {
    const play = !!source || !player.get().paused || !player.get().device;
    takeBack();
    await transfer(id, play);
  });

export function stopSdk() {
  takeBack();
  sdkPlayer?.disconnect();
  sdkPlayer = null;
  document.getElementById("spotify-sdk")?.remove();
  clearTimeout(pollTimer);
  player.set({ localId: null, sdk: "loading", device: null, track: null, paused: true, position: 0, duration: 0 });
}
