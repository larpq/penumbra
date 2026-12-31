import { useEffect, useRef, useState, type CSSProperties } from "react";
import { cover, lookInk } from "../colour";
import { Pad } from "../components/Pad";
import { Choice, pct, Range, Row } from "../components/Setting";
import { settings, type Settings as S } from "../settings";
import { toast } from "../toast";
import { Toggle } from "../ui";
import { beat, hearing } from "../visuals/beat";
import { goodbye, guests, invite, type Seat } from "../visuals/guests";
import { has, HOME, LOOKS, plain, type Named } from "../visuals/looks";
import { PARTS, type Part } from "../visuals/parts";
import { setLook, setParts } from "../visuals/switch";
import beast from "../visuals/stills/beast.webp";
import bells from "../visuals/stills/bells.webp";
import blood from "../visuals/stills/blood.webp";
import cinnamon from "../visuals/stills/cinnamon.webp";
import concert from "../visuals/stills/concert.webp";
import custom from "../visuals/stills/custom.webp";
import heartache from "../visuals/stills/heartache.webp";
import hexxed from "../visuals/stills/hexxed.webp";

const CARDS: [id: Named, still: string, about: string][] = [
  ["hexxed", hexxed, "a cursed star and claws"],
  ["blood", blood, "foil, lasers, it all bleeds"],
  ["bells", bells, "chrome bells in a storm"],
  ["beast", beast, "you live in its fur"],
  ["heartache", heartache, "rain and black roses"],
  ["concert", concert, "penny sings for you"],
  ["cinnamon", cinnamon, "clouds and a bun puppy"],
  ["custom", custom, "mix all of them"],
];

/** A look's picture in the colour it has now. */
function tinted(id: Named): CSSProperties | undefined {
  const ink = lookInk(id);
  if (!ink) return;
  const white = Math.max(0, ink.tone), black = Math.max(0, -ink.tone);
  const from = id === "custom" ? "grayscale(1) sepia(1) saturate(4) hue-rotate(-45deg) " : ""; // it has every colour in it
  return { filter: `${from}hue-rotate(${Math.round(ink.h - (from ? 0 : LOOKS[id].hue))}deg) saturate(${(1 - 0.95 * white).toFixed(2)}) brightness(${(1 + 0.35 * white - 0.45 * black).toFixed(2)})` };
}

export function VisualsTab() {
  const s = settings.use((x) => x);
  const art = cover.use((x) => x);
  const set = (p: Partial<S>) => settings.set(p);
  const on = s.look !== "off" && !s.eco;
  const dye = s.look_dye[s.look] ?? "own";
  const hue = s.look === "off" ? 0 : plain(s.look, s.look_parts).hue;
  return (
    <>
      <div className="parts-head">
        <h2>visuals</h2>
        <span className="muted small">or press v anywhere</span>
        <Toggle on={s.look !== "off"} label="visuals" onChange={(v) => setLook(v ? s.last_look : "off")} />
      </div>
      {s.eco && (
        <div className="panel rows">
          <Row label="low-usage mode is on" help="it keeps the app as light as possible, so visuals stay off.">
            <button className="btn sm" onClick={() => set({ eco: false })}>turn it off</button>
          </Row>
        </div>
      )}
      <div className="looks">
        {CARDS.map(([id, still, about]) => (
          <button key={id} className={"look " + id + (s.look === id ? " on" : "")} onClick={() => setLook(id)} aria-pressed={s.look === id}>
            <img src={still} alt="" draggable={false} style={tinted(id)} />
            <span className="look-name">{id}</span>
            <span className="look-about">{about}</span>
          </button>
        ))}
      </div>

      {s.look !== "off" && (
        <>
          <h2>colour</h2>
          <div className="panel rows">
            <Row label={`the colour of ${s.look}`} help={
              dye === "own" ? (s.look === "custom" ? "everything keeps the colour it was made in." : "the colour it was made in.") :
              dye === "pick" ? "white up top, black ink at the bottom, everything else in between." :
              art.known && !art.ink ? "this cover has no colour, so it's pale until the next one." : "takes it from the cover, so it changes with every song."
            }>
              <Choice value={dye} options={[["own", "default"], ["cover", "from the cover"], ["pick", "my own"]]} onChange={(v) => set({ look_dye: { ...s.look_dye, [s.look]: v } })} />
            </Row>
            {dye === "pick" && (
              <div className="row pad-row">
                <Pad value={s.look_ink[s.look] ?? { h: hue, tone: 0 }} onChange={(v) => set({ look_ink: { ...s.look_ink, [s.look]: v } })} />
              </div>
            )}
          </div>
          <Guests look={s.look} />
          <Parts look={s.look} changed={s.look_parts} />
        </>
      )}

      <h2>how hard</h2>
      <div className="panel rows">
        <Row label="strength" help="how much of it there is, and how hard it hits.">
          <Range value={s.look_power} onChange={(v) => set({ look_power: Math.round(v * 100) / 100 })} format={pct} />
        </Row>
        <Row label="bright flashes" help="the biggest hits light up the whole window, up to about three times a second. leave it off if flashing lights are a problem for you or anyone watching.">
          <Toggle on={s.flashes} onChange={(v) => set({ flashes: v })} />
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
    </>
  );
}

const SEATS: Record<Seat, [label: string, help: string]> = {
  singer: ["on the stage", "takes penny's place and dances to the beat."],
  puppy: ["on the covers", "takes crumb's place: hops from cover to cover and bounces on every kick."],
};

/** Your own picture instead of ours, in looks where somebody has a place. */
function Guests({ look }: { look: Named }) {
  const seats = (Object.keys(SEATS) as Seat[]).filter((at) => LOOKS[look].parts.includes(at));
  if (!seats.length) return null;
  return (
    <>
      <h2>your own picture</h2>
      <div className="panel rows">
        {seats.map((at) => <Guest key={at} at={at} />)}
      </div>
    </>
  );
}

function Guest({ at }: { at: Seat }) {
  const who = guests.use((g) => g[at]);
  const file = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [label, help] = SEATS[at];
  const choose = async (f?: File) => {
    if (!f) return;
    setBusy(true);
    try {
      await invite(at, f);
      setParts(settings.get().look as Named, [at], true);
    } catch {
      toast("that file can't be shown as a picture", "bad");
    }
    setBusy(false);
  };
  return (
    <Row label={label} help={<>{help} png, jpg, webp or gif: a plain background is cut away. it stays on this computer.</>}>
      {who && <img className="guest" src={who.url} alt="your picture" draggable={false} />}
      <input type="file" hidden ref={file} accept="image/png,image/jpeg,image/webp,image/gif,image/avif" onChange={(e) => (choose(e.target.files?.[0]), (e.target.value = ""))} />
      {who && <button className="btn sm" onClick={() => goodbye(at)}>remove</button>}
      <button className="btn sm" disabled={busy} onClick={() => file.current?.click()}>{who ? "change" : "choose a picture"}</button>
    </Row>
  );
}

const PLACES = { behind: "behind the app", app: "on the app", hits: "when it hits", picture: "the whole picture" };

/** The effects of a look under headings. Custom's come first by the look they're from, then what all of them share. */
function groups(look: Named): [string, Part[]][] {
  const { parts } = LOOKS[look];
  const homes = Object.values(HOME);
  const own = (p: Part) => (look === "custom" ? homes.filter((id) => LOOKS[id].parts.includes(p)) : []);
  const by = homes.map((id): [string, Part[]] => [`from ${id}`, parts.filter((p) => own(p).length === 1 && own(p)[0] === id)]);
  const rest = parts.filter((p) => own(p).length !== 1);
  return [...by, ...Object.entries(PLACES).map(([place, title]): [string, Part[]] => [title, rest.filter((p) => PARTS[p][0] === place)])].filter(([, list]) => list.length);
}

/** Every single effect with a switch of its own. */
function Parts({ look, changed }: { look: Named; changed: S["look_parts"] }) {
  const { parts } = LOOKS[look];
  const on = parts.filter((p) => has(look, p, changed));
  return (
    <>
      <div className="parts-head">
        <h2>everything in {look}</h2>
        <span className="muted small">{on.length} of {parts.length} on</span>
        {changed[look] && <button className="btn sm" onClick={() => setParts(look)}>back to normal</button>}
        <button className="btn sm" disabled={!on.length} onClick={() => setParts(look, parts, false)}>nothing</button>
        <button className="btn sm" disabled={on.length === parts.length} onClick={() => setParts(look, parts)}>everything</button>
      </div>
      <div className="panel parts">
        {groups(look).map(([title, list]) => (
          <div className="parts-group" key={title} role="group" aria-label={title}>
            <div className="parts-title">{title}</div>
            {list.map((p) => (
              <button key={p} className={"part" + (on.includes(p) ? " on" : "")} onClick={() => setParts(look, [p], !on.includes(p))} aria-pressed={on.includes(p)}>
                <span className="part-name">{PARTS[p][1]}</span>
                <span className="part-about">{PARTS[p][2]}</span>
                <i className={"toggle" + (on.includes(p) ? " on" : "")} />
              </button>
            ))}
          </div>
        ))}
      </div>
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
