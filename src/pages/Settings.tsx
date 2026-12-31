import { useEffect, useState } from "react";
import { bust, cached, pick } from "../api";
import { forget } from "../keep";
import { auth, logout, REDIRECT_URI } from "../auth";
import { SWATCHES } from "../colour";
import { Choice, pct, Range, Row } from "../components/Setting";
import { useLoad } from "../hooks";
import { SHORTCUTS } from "../keys";
import { player, setVolume, stopSdk } from "../player";
import { DEFAULTS, settings, type Settings as S } from "../settings";
import { cancelSleep, sleep, sleepAfterTrack, sleepIn } from "../sleep";
import { toast } from "../toast";
import type { Me } from "../types";
import { base, findRoot, pickRoot, root } from "../files/files";
import { installUpdate, lookForUpdate, update } from "../update";
import { Icon, Toggle } from "../ui";
import { full, GLOBAL_KEYS, mini, toggleFull, toggleMini } from "../window";
import { nav } from "../nav";
import { Effects } from "./Effects";
import { VisualsTab } from "./Visuals";

type Tab = "sound" | "effects" | "visuals" | "playback" | "look" | "window" | "account";
const TABS: Tab[] = ["sound", "effects", "visuals", "playback", "look", "window", "account"];
let lastTab: Tab = "sound";

export function SettingsPage() {
  const routeTab = nav.use((n) => (n.route.page === "settings" ? n.route.tab : undefined)) as Tab | undefined;
  const [tab, setTab] = useState<Tab>(routeTab && TABS.includes(routeTab) ? routeTab : lastTab);
  const s = settings.use((x) => x);
  const set = (p: Partial<S>) => settings.set(p);
  useEffect(() => {
    lastTab = tab;
  }, [tab]);

  return (
    <div className="page" style={{ maxWidth: 860 }}>
      <div className="page-head">
        <h1>settings</h1>
        <div className="seg">
          {TABS.map((t) => <button key={t} className={tab === t ? "on" : ""} onClick={() => setTab(t)}>{t}</button>)}
        </div>
      </div>
      <div className="tab-body" key={tab}>
        {tab === "sound" && <Sound s={s} set={set} setTab={setTab} />}
        {tab === "effects" && <Effects />}
        {tab === "visuals" && <VisualsTab />}
        {tab === "playback" && <Playback s={s} set={set} />}
        {tab === "look" && <Look s={s} set={set} />}
        {tab === "window" && <Window s={s} set={set} />}
        {tab === "account" && <Account s={s} set={set} />}
      </div>
    </div>
  );
}

type P = { s: S; set: (p: Partial<S>) => void };

function Sound({ s, set, setTab }: P & { setTab: (t: Tab) => void }) {
  const volume = player.use((x) => x.volume);
  const sl = sleep.use((x) => x);
  const [, tick] = useState(0);
  useEffect(() => {
    if (!sl.until) return;
    const t = setInterval(() => tick((n) => n + 1), 15_000);
    return () => clearInterval(t);
  }, [sl.until]);
  const left = sl.until ? Math.max(1, Math.round((sl.until - Date.now()) / 60_000)) : 0;

  return (
    <>
      <h2>volume</h2>
      <div className="panel rows">
        <Row label="volume" help="applies to whichever device is playing.">
          <Range value={volume} onChange={setVolume} format={pct} />
        </Row>
        <Row label="volume curve" help="natural follows how loudness is heard, so the quiet end of the slider has room. linear maps it straight through.">
          <Choice value={s.volume_curve} options={[["natural", "natural"], ["linear", "linear"]]} onChange={(v) => set({ volume_curve: v })} />
        </Row>
        <Row label="volume step" help="how much ctrl ↑ / ctrl ↓ (and the global hotkeys) change it.">
          <Choice value={s.volume_step} options={[[0.02, "2%"], [0.05, "5%"], [0.1, "10%"]]} onChange={(v) => set({ volume_step: v })} />
        </Row>
      </div>

      <h2>sleep timer</h2>
      <div className="panel rows">
        <Row label={sl.until ? `pausing in ${left} min` : sl.endOfTrack ? "pausing after this song" : "off"} help="pauses playback on whatever device is playing.">
          <div className="seg">
            {[15, 30, 45, 60].map((m) => <button key={m} onClick={() => sleepIn(m)}>{m}m</button>)}
            <button className={sl.endOfTrack ? "on" : ""} onClick={sleepAfterTrack}>end of song</button>
            <button className={!sl.until && !sl.endOfTrack ? "on" : ""} onClick={cancelSleep}>off</button>
          </div>
        </Row>
      </div>

      <h2>equalizer and effects</h2>
      <div className="panel rows">
        <Row label="eq, bass boost, reverb, stereo width" help="through equalizer apo, so spotify keeps playing the music and plays still count. set them up in the effects tab.">
          <button className="btn sm" onClick={() => setTab("effects")}><Icon name="sliders" size={14} /> open effects</button>
        </Row>
      </div>
    </>
  );
}

function Playback({ s, set }: P) {
  const signedIn = auth.use((x) => !!x.tokens);
  const music = root.use((x) => x.is);
  useEffect(() => void findRoot(), []);
  return (
    <>
      <h2>playback</h2>
      <div className="panel rows">
        {signedIn && (
          <Row label="take over on launch" help="when penumbra opens, move playback here from your other devices.">
            <Toggle on={s.take_over} onChange={(v) => set({ take_over: v })} />
          </Row>
        )}
        <Row label="seek step" help="how far → and ← jump.">
          <Choice value={s.seek_step} options={[[5000, "5s"], [10000, "10s"], [15000, "15s"], [30000, "30s"]]} onChange={(v) => set({ seek_step: v })} />
        </Row>
      </div>
      <h2>files</h2>
      <div className="panel rows">
        <Row label={music ? base(music.path) : "music folder"} help={music ? `${music.path}${music.there ? "" : ", not there right now"}` : "the folder with the music on this computer. see it under files in the dock."}>
          <button className="btn sm" onClick={pickRoot}><Icon name="folder" size={14} /> {music ? "pick another folder" : "pick a folder"}</button>
        </Row>
      </div>
      {signedIn && (
        <>
          <h2>sync</h2>
          <div className="panel rows">
            <Row label="refresh rate" help={<>how often penumbra checks what's playing on other devices. live feels instant but uses more of your developer app's request quota; saver is gentlest. when penumbra itself is playing it gets updates pushed and barely polls.</>}>
              <Choice value={s.refresh} options={[["live", "live"], ["balanced", "balanced"], ["saver", "saver"]]} onChange={(v) => set({ refresh: v })} />
            </Row>
          </div>
        </>
      )}
    </>
  );
}

function Look({ s, set }: P) {
  return (
    <>
      <h2>performance</h2>
      <div className="panel rows">
        <Row label="low-usage mode" help="as light as possible: no glass, blur, glow, motion or backdrop, and slower background checks. stays pure black.">
          <Toggle on={s.eco} onChange={(v) => set({ eco: v })} />
        </Row>
      </div>

      <h2>colour</h2>
      <div className="panel rows">
        <Row label="accent" help="where the dock, glows, play button and bars get their colour. album follows the current cover.">
          <div className="flex" style={{ gap: 8 }}>
            {SWATCHES.map(([id, bg]) => (
              <button key={id} title={id} aria-label={id} className={"swatch" + (s.accent === id ? " on" : "")} style={{ background: bg }} onClick={() => set({ accent: id })} />
            ))}
          </div>
        </Row>
        <Row label="colour strength" help="from a hint of colour to fully saturated.">
          <Range value={s.strength} onChange={(v) => set({ strength: Math.round(v * 100) / 100 })} format={pct} />
        </Row>
      </div>

      <h2>glass and motion</h2>
      <div className="panel rows">
        <Row label="liquid glass" help="glass surfaces and the bulging dock. off gives flat pure-black oled panels.">
          <Toggle on={s.glass} onChange={(v) => set({ glass: v })} />
        </Row>
        <Row label="animations" help="page transitions, springy hovers and pop-ins.">
          <Toggle on={s.animations} onChange={(v) => set({ animations: v })} />
        </Row>
        <Row label="dock bulge and magnify" help="the dock swells toward your cursor and its icons grow.">
          <Toggle on={s.dock_magnify} onChange={(v) => set({ dock_magnify: v })} />
        </Row>
        <Row label="magnetic buttons" help="the play button and other buttons lean toward your cursor.">
          <Toggle on={s.magnetic} onChange={(v) => set({ magnetic: v })} />
        </Row>
        <Row label="cursor glow" help="a soft light follows your cursor across glass.">
          <Toggle on={s.spotlight} onChange={(v) => set({ spotlight: v })} />
        </Row>
        <Row label="cover tilt" help="the now-playing cover leans toward your cursor with a moving glare.">
          <Toggle on={s.tilt} onChange={(v) => set({ tilt: v })} />
        </Row>
      </div>

      <h2>backdrop</h2>
      <div className="panel rows">
        <Row label="album art backdrop" help="the current cover glows, heavily blurred, behind everything.">
          <Toggle on={s.ambient} onChange={(v) => set({ ambient: v })} />
        </Row>
        <Row label="intensity">
          <Range value={s.backdrop} onChange={(v) => set({ backdrop: Math.round(v * 100) / 100 })} format={pct} />
        </Row>
        <Row label="drift" help="the backdrop moves very slowly.">
          <Toggle on={s.drift} onChange={(v) => set({ drift: v })} />
        </Row>
      </div>

      <h2>layout</h2>
      <div className="panel rows">
        <Row label="interface scale">
          <Choice value={s.scale} options={[[0.9, "90%"], [1, "100%"], [1.1, "110%"], [1.25, "125%"]]} onChange={(v) => set({ scale: v })} />
        </Row>
        <Row label="compact lists" help="tighter track rows, so more fit on screen.">
          <Toggle on={s.compact} onChange={(v) => set({ compact: v })} />
        </Row>
      </div>
    </>
  );
}

function Window({ s, set }: P) {
  const isMini = mini.use((x) => x.on);
  const isFull = full.use((x) => x.on);
  return (
    <>
      <h2>window</h2>
      <div className="panel rows">
        <Row label="fullscreen" help="only penumbra, nothing else on the screen. also the corners in the title bar, or f11.">
          <button className="btn sm" onClick={() => toggleFull()}><Icon name={isFull ? "unfull" : "full"} size={14} /> {isFull ? "leave fullscreen" : "go fullscreen"}</button>
        </Row>
        <Row label="mini player" help="shrink penumbra to just the now-playing panel. also the button in the title bar, or ctrl m.">
          <button className="btn sm" onClick={toggleMini}><Icon name={isMini ? "expand" : "shrink"} size={14} /> {isMini ? "full player" : "open mini player"}</button>
        </Row>
        <Row label="mini player stays on top">
          <Toggle on={s.mini_on_top} onChange={(v) => set({ mini_on_top: v })} />
        </Row>
        <Row label="always on top" help="keep the full window above other windows too.">
          <Toggle on={s.on_top} onChange={(v) => set({ on_top: v })} />
        </Row>
      </div>

      <h2>keyboard</h2>
      <div className="panel rows">
        <Row label="global hotkeys" help={<>work while penumbra is minimized or in the background: {GLOBAL_KEYS.join(", ")}. media keys may already be taken by another app.</>}>
          <Toggle on={s.global_keys} onChange={(v) => set({ global_keys: v })} />
        </Row>
        {SHORTCUTS.map(([k, what]) => (
          <div className="row setting" key={k}>
            <div className="grow label">{what}</div>
            <kbd>{k}</kbd>
          </div>
        ))}
      </div>
    </>
  );
}

function Updates({ s, set }: P) {
  const u = update.use((x) => x);
  const about = {
    idle: "new versions come from penumbra's github page.",
    looking: "looking for a new version…",
    latest: "you have the latest version.",
    ready: `${u.next} is downloaded and ready.`,
    failed: `couldn't look for updates: ${u.error}`,
  }[u.state];
  return (
    <>
      <h2>updates</h2>
      <div className="panel rows">
        <Row label={`penumbra ${u.current}`} help={u.state === "failed" ? <span className="err">{about}</span> : about}>
          {u.state === "ready"
            ? <button className="btn sm primary" onClick={installUpdate}><Icon name="refresh" size={14} /> restart now</button>
            : <button className="btn sm" disabled={u.state === "looking"} onClick={() => lookForUpdate(true)}><Icon name="refresh" size={14} /> check now</button>}
        </Row>
        <Row label="update by itself" help="fetches new versions in the background and installs them when you restart or close penumbra.">
          <Toggle on={s.auto_update} onChange={(v) => set({ auto_update: v })} />
        </Row>
      </div>
    </>
  );
}

function Account({ s, set }: P) {
  const clientId = auth.use((x) => x.clientId);
  const signedIn = auth.use((x) => !!x.tokens);
  const me = useLoad(async () => (signedIn ? await cached<Me>("/me", 600_000) : null), [], "/me");
  return (
    <>
      <h2>account</h2>
      <div className="panel rows">
        {signedIn ? (
          <Row label={me.data?.display_name?.toLowerCase() ?? "signed in"} help={`client id ${clientId.slice(0, 6)}…${clientId.slice(-4)} · redirect ${REDIRECT_URI}`}>
            <div className="flex">
              {pick(me.data?.images, 64) && <img className="avatar" src={pick(me.data?.images, 64)} alt="" width={32} height={32} />}
              <button className="btn sm danger" onClick={() => { stopSdk(); logout(); }}><Icon name="out" size={14} /> sign out</button>
            </div>
          </Row>
        ) : (
          <Row label="no login" help="penumbra only plays the music files on this computer. sign in to get spotify too, your files and playlists stay.">
            <button className="btn sm" onClick={() => auth.set({ guest: false })}><Icon name="key" size={14} /> sign in with spotify</button>
          </Row>
        )}
      </div>
      <Updates s={s} set={set} />
      <h2>data</h2>
      <div className="panel rows">
        <Row label="clear cache" help="forget cached pages and library so they load fresh from spotify.">
          <button className="btn sm" onClick={() => { bust("/"); forget(); toast("cache cleared", "good"); }}><Icon name="refresh" size={14} /> clear</button>
        </Row>
        <Row label="reset settings" help="put every setting back to its default. you stay signed in.">
          <button className="btn sm danger" onClick={() => { settings.set(DEFAULTS); toast("settings reset", "good"); }}>reset</button>
        </Row>
      </div>
      <p className="muted small mt">penumbra uses spotify's official web api and web playback sdk. not affiliated with spotify.</p>
    </>
  );
}
