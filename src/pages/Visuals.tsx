import { useEffect, useRef } from "react";
import { Choice, pct, Range, Row } from "../components/Setting";
import { settings, type Settings as S } from "../settings";
import { Icon, Toggle } from "../ui";
import { beat, hearing } from "../visuals/beat";
import type { LookId } from "../visuals/looks";
import { setLook } from "../visuals/switch";
import bells from "../visuals/stills/bells.webp";
import blood from "../visuals/stills/blood.webp";
import film from "../visuals/stills/film.webp";
import hexxed from "../visuals/stills/hexxed.webp";

const LOOKS: { id: LookId; still?: string; about: string }[] = [
  { id: "off", about: "just the app" },
  { id: "hexxed", still: hexxed, about: "seals, claws and blood" },
  { id: "blood", still: blood, about: "foil, lasers, it all bleeds" },
  { id: "bells", still: bells, about: "chrome bells in an acid storm" },
  { id: "film", still: film, about: "night lights, leaks and grain" },
];

export function VisualsTab() {
  const s = settings.use((x) => x);
  const set = (p: Partial<S>) => settings.set(p);
  const on = s.look !== "off" && !s.eco;
  return (
    <>
      <h2>visuals</h2>
      {s.eco && (
        <div className="panel rows">
          <Row label="low-usage mode is on" help="it keeps the app as light as possible, so visuals stay off.">
            <button className="btn sm" onClick={() => set({ eco: false })}>turn it off</button>
          </Row>
        </div>
      )}
      <div className="looks">
        {LOOKS.map(({ id, still, about }) => (
          <button key={id} className={"look" + (s.look === id ? " on" : "")} onClick={() => setLook(id)} aria-pressed={s.look === id}>
            {still ? <img src={still} alt="" draggable={false} /> : <Icon name="moon" size={26} />}
            <span className="look-name">{id}</span>
            <span className="look-about">{about}</span>
          </button>
        ))}
      </div>

      <h2>how hard</h2>
      <div className="panel rows">
        <Row label="strength" help="how much of it there is, and how hard it hits.">
          <Range value={s.look_power} onChange={(v) => set({ look_power: Math.round(v * 100) / 100 })} format={pct} />
        </Row>
        <Row label="slams" help="hits knock the whole app around and tear the picture for a moment.">
          <Toggle on={s.slams} onChange={(v) => set({ slams: v })} />
        </Row>
        <Row label="bright flashes" help="the biggest hits light up the whole window, up to about three times a second. leave it off if flashing lights are a problem for you or anyone watching.">
          <Toggle on={s.flashes} onChange={(v) => set({ flashes: v })} />
        </Row>
        <Row label="live liquid" help="super heavy. thousands of drops are really simulated: they pour over the app on a drop, run off the covers, jump with the bass, move out of your cursor's way and slosh when you drag the window. wants a proper graphics card. not in film.">
          <Toggle on={s.live_liquid} onChange={(v) => set({ live_liquid: v })} />
        </Row>
      </div>

      <h2>music</h2>
      <div className="panel rows">
        <Row label="feel the beat" help={<>listens to penumbra's own sound while it plays on this computer, to find the kicks, claps and drops. it's only measured, right here: nothing is recorded, saved or sent. spotify's developer rules don't allow analysing its music, so this is your call. when it's off, or music plays on another device, everything follows a slow heartbeat instead.</>}>
          <Toggle on={s.feel_beat} onChange={(v) => set({ feel_beat: v })} />
        </Row>
        {on && s.feel_beat && <Row label="what it hears" help={<Hearing />}><Meter /></Row>}
        {s.feel_beat && (
          <Row label="wait for the sound" help="wireless headphones play a bit late. hold the visuals back until they match.">
            <Choice value={s.beat_delay} options={[[0, "off"], [100, "100 ms"], [200, "200 ms"], [300, "300 ms"]]} onChange={(v) => set({ beat_delay: v })} />
          </Row>
        )}
      </div>
      <p className="muted small mt">press v anywhere to switch visuals on or off.</p>
    </>
  );
}

function Hearing() {
  const { state, error } = hearing.use((x) => x);
  if (state === "failed") return <span className="err">can't listen here: {error}</span>;
  if (state === "off") return <>waits for music to play on this computer.</>;
  if (state === "hearing") return <><span className="dot good" /> following the music</>;
  return <><span className="dot" /> {state === "starting" ? "listening" : "listening, but it's quiet"}</>;
}

/** Bass, middle and treble, live. Moves the bars directly so nothing re-renders. */
function Meter() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let raf = 0;
    const step = () => {
      raf = requestAnimationFrame(step);
      const bars = ref.current?.children;
      if (!bars) return;
      [beat.low, beat.mid, beat.high].forEach((v, i) => ((bars[i] as HTMLElement).style.transform = `scaleX(${v.toFixed(3)})`));
      ref.current!.style.setProperty("--hit", Math.max(beat.kick, beat.clap).toFixed(3));
    };
    step();
    return () => cancelAnimationFrame(raf);
  }, []);
  return <div className="meter" ref={ref}><i /><i /><i /></div>;
}
