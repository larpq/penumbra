import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { account, api, errText, pick } from "../api";
import { auth } from "../auth";
import { go } from "../nav";
import { Cover } from "../files/Cover";
import { base, parent, pathOf, stem, useTags } from "../files/files";
import { comesNext, queue } from "../files/play";
import { cycleRepeat, devices, isFile, next, player, previous, setVolume, toggleMute, togglePlay, toggleShuffle, transferTo } from "../player";
import { settings } from "../settings";
import { cancelSleep, sleep } from "../sleep";
import { apo, fx } from "../effects";
import { toast } from "../toast";
import type { Device, Track } from "../types";
import { Save } from "./Save";
import { Icon, Spinner } from "../ui";
import { Seek } from "./Seek";
import { Slider } from "./Slider";

/** The now-playing panel: big cover, title, seek, transport, volume, device. */
export function Stage() {
  const track = player.use((s) => s.track);
  const paused = player.use((s) => s.paused);
  const shuffle = player.use((s) => s.shuffle);
  const repeat = player.use((s) => s.repeat);
  const volume = player.use((s) => s.volume);
  const sdk = player.use((s) => s.sdk);
  const premium = account.use((s) => s.premium);
  const device = player.use((s) => s.device);
  const file = isFile(track);
  const files = player.use((s) => s.files);
  const signedIn = auth.use((s) => !!s.tokens);
  const art = pick(track?.album?.images ?? track?.images, 600);

  return (
    <aside className="stage glass">
      <div className="stage-art tilt">
        <div className="stage-art-in" key={art || "none"}>
          {art ? <img src={art} alt="" decoding="async" /> : <div className="art-blank"><Icon name="note" size={44} /></div>}
        </div>
        <span className="glare" />
      </div>

      <div className="stage-meta">
        <div className="grow meta-in" key={track?.uri ?? "none"}>
          <div className="stage-title" title={track?.name}>
            {track ? (
              <a onClick={() => (file ? go({ page: "files", path: parent(pathOf(track.uri)) }) : track.album?.id && go({ page: "album", id: track.album.id }))}>{track.name}</a>
            ) : (
              "nothing playing"
            )}
          </div>
          <div className="stage-artist">
            {file ? track!.artists[0]?.name ?? track!.album?.name : track?.artists?.map((a, i) => (
              <span key={a.uri || i}>
                {i > 0 && ", "}
                <a onClick={() => a.id && go({ page: "artist", id: a.id })}>{a.name}</a>
              </span>
            )) ?? <span className="muted">pick something to play</span>}
          </div>
        </div>
        {track && !file && track.type !== "episode" && <Save uri={track.uri} what="liked songs" />}
      </div>

      <Seek />

      <div className="transport">
        <button className={"ctl" + (shuffle ? " on" : "")} onClick={toggleShuffle} aria-label="shuffle" title="shuffle (s)">
          <Icon name="shuffle" size={17} />
        </button>
        <button className="ctl" onClick={previous} aria-label="previous" title="previous (ctrl ←)">
          <Icon name="prev" size={18} />
        </button>
        <PlayButton paused={paused} />
        <button className="ctl" onClick={next} aria-label="next" title="next (ctrl →)">
          <Icon name="next" size={18} />
        </button>
        <button className={"ctl" + (repeat !== "off" ? " on" : "")} onClick={cycleRepeat} aria-label={`repeat ${repeat}`} title={`repeat: ${repeat} (r)`}>
          <Icon name="repeat" size={17} />
          {repeat === "track" && <span className="one">1</span>}
        </button>
      </div>

      <div className="volume">
        <button className="icon-btn" onClick={toggleMute} aria-label="mute" title="mute (m)">
          <Icon name={volume === 0 ? "mute" : volume < 0.5 ? "soundLow" : "sound"} size={16} />
        </button>
        <Slider label="volume" className="vol-bar" value={volume} onInput={setVolume} onCommit={setVolume} />
      </div>

      {signedIn ? <DevicePicker device={device} files={files} /> : files && <div className="device"><div className="chip device-btn"><span className="dot good" /> playing files on this computer</div></div>}
      <FxChip />
      <SleepChip />

      {files || !signedIn ? null : premium === false || sdk === "premium" ? (
        <div className="notice bad">
          <b>spotify premium is required for playback.</b> spotify only lets premium accounts play or control music from apps like this one. browsing your library and search still work.
        </div>
      ) : sdk === "drm" && !device ? (
        <div className="notice">
          <b>this window can't play spotify audio here.</b> its webview has no drm module (common on linux). you can still control spotify on another device: open spotify on your phone or computer and pick it above.
        </div>
      ) : null}

      {files ? <UpNextFiles /> : <UpNext />}
    </aside>
  );
}

const devIcon = (t: string) => (/smartphone|tablet/i.test(t) ? "phone" : /computer/i.test(t) ? "computer" : "device");

function DevicePicker({ device, files }: { device: Device | null; files: boolean }) {
  const [open, setOpen] = useState(false);
  const [list, setList] = useState<Device[] | null>(null);
  const localId = player.use((s) => s.localId);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    setList(null);
    devices().then(setList, (e) => {
      setList([]);
      toast(errText(e), "bad");
    });
    const close = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    window.addEventListener("pointerdown", close);
    return () => window.removeEventListener("pointerdown", close);
  }, [open]);

  const here = !files && device?.id && device.id === localId;
  const all = list ?? [];
  // Make sure our own device shows even before Spotify lists it.
  if (list && localId && !all.some((d) => d.id === localId)) all.unshift({ id: localId, name: "penumbra", type: "Computer", is_active: false, volume_percent: null });

  return (
    <div className="device" ref={ref}>
      <button className="chip device-btn" onClick={() => setOpen(!open)}>
        <span className={"dot" + (device || files ? " good" : "")} />
        {files ? "playing files on this computer" : device ? (here ? "playing on this computer" : `playing on ${device.name.toLowerCase()}`) : "no active device"}
      </button>
      {open && (
        <div className="menu up">
          <div className="menu-head">{files ? "back to spotify, on" : "connect to a device"}</div>
          {!list ? (
            <div className="menu-item"><Spinner /></div>
          ) : all.length === 0 ? (
            <div className="menu-item muted">no devices found. open spotify somewhere and refresh.</div>
          ) : (
            all.map((d) => (
              <button key={d.id ?? d.name} className="menu-item" disabled={!d.id || d.is_restricted}
                onClick={() => {
                  if (d.id) transferTo(d.id);
                  setOpen(false);
                }}>
                <Icon name={d.id === localId ? "computer" : devIcon(d.type)} size={16} />
                <span className="grow">{d.id === localId ? "this computer (penumbra)" : d.name.toLowerCase()}</span>
                {!files && (d.is_active || d.id === device?.id) && <Icon name="check" size={14} />}
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}

function UpNext() {
  const uri = player.use((s) => s.track?.uri);
  const eco = settings.use((s) => s.eco);
  const [items, setItems] = useState<Track[]>([]);
  useEffect(() => {
    if (!uri || eco || !auth.get().tokens) return setItems([]);
    let live = true;
    const t = setTimeout(() => {
      api<{ queue: Track[] }>("/me/player/queue")
        .then((r) => live && setItems((r?.queue ?? []).slice(0, 3)))
        .catch(() => {});
    }, 700);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [uri, eco]);
  if (!items.length) return null;
  return (
    <div className="upnext">
      <div className="upnext-head">
        up next <a onClick={() => go({ page: "queue" })}>queue</a>
      </div>
      {items.map((t, i) => (
        <div className="upnext-row" key={t.uri + i}>
          <div className="track-cover">{pick(t.album?.images ?? t.images, 64) && <img src={pick(t.album?.images ?? t.images, 64)} alt="" />}</div>
          <div className="grow">
            <div className="title">{t.name}</div>
            <div className="hint">{t.artists?.map((a) => a.name).join(", ") ?? t.show?.name}</div>
          </div>
        </div>
      ))}
    </div>
  );
}

function UpNextFiles() {
  const next = queue.use((q) => q);
  const songs = useMemo(() => comesNext(next, 3).map((path) => ({ path, at: 0 })), [next]);
  const known = useTags(songs);
  if (!songs.length) return null;
  return (
    <div className="upnext">
      <div className="upnext-head">
        up next <a onClick={() => go({ page: "queue" })}>queue</a>
      </div>
      {songs.map(({ path }, i) => (
        <div className="upnext-row" key={path + i}>
          <div className="track-cover"><Cover path={path} px={96} /></div>
          <div className="grow">
            <div className="title">{known(path)?.title ?? stem(path)}</div>
            <div className="hint">{known(path)?.artist ?? base(parent(path))}</div>
          </div>
        </div>
      ))}
    </div>
  );
}

// Play and pause drawn with the same two quads, so the icon morphs between them.
const PLAY = "M7 4.5 L12.8 8 L12.8 16 L7 19.5 Z M12.8 8 L19.5 12 L19.5 12 L12.8 16 Z";
const PAUSE = "M6.5 4.5 L10.3 4.5 L10.3 19.5 L6.5 19.5 Z M13.7 4.5 L17.5 4.5 L17.5 19.5 L13.7 19.5 Z";

function PlayButton({ paused }: { paused: boolean }) {
  const ref = useRef<HTMLButtonElement>(null);
  const d = paused ? PLAY : PAUSE;
  return (
    <button
      ref={ref}
      className="play-btn"
      aria-label={paused ? "play" : "pause"}
      title="play / pause (space)"
      onClick={() => {
        const el = ref.current;
        if (el) {
          el.classList.remove("ripple");
          void el.offsetWidth;
          el.classList.add("ripple");
        }
        togglePlay();
      }}
      onAnimationEnd={(e) => e.animationName === "ripple" && ref.current?.classList.remove("ripple")}
    >
      <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden>
        <path className="pp" d={d} style={{ d: `path("${d}")` } as CSSProperties} fill="currentColor" />
      </svg>
    </button>
  );
}

function SleepChip() {
  const sl = sleep.use((x) => x);
  const [, tick] = useState(0);
  useEffect(() => {
    if (!sl.until) return;
    const t = setInterval(() => tick((n) => n + 1), 15_000);
    return () => clearInterval(t);
  }, [sl.until]);
  if (!sl.until && !sl.endOfTrack) return null;
  const left = sl.until ? Math.max(1, Math.round((sl.until - Date.now()) / 60_000)) : 0;
  return (
    <button className="chip sleep-chip" onClick={cancelSleep} title="cancel sleep timer">
      <Icon name="moon" size={14} />
      <span className="grow">{sl.until ? `sleeping in ${left} min` : "sleeping after this song"}</span>
      <Icon name="x" size={12} />
    </button>
  );
}

function FxChip() {
  const on = fx.use((x) => x.on);
  const preset = fx.use((x) => x.preset);
  const active = apo.use((x) => x.active);
  const ready = apo.use((x) => !!x.status?.installed && x.status.writable);
  if (!ready || !on) return null;
  return (
    <button className={"chip fx-chip" + (active ? " live" : "")} onClick={() => go({ page: "settings", tab: "effects" })} title="effects">
      <Icon name="sliders" size={14} />
      <span className="grow">{active ? `effects: ${preset ?? "custom"}` : "effects waiting for playback"}</span>
    </button>
  );
}
