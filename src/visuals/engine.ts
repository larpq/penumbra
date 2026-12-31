import { player, isLocal } from "../player";
import { nav } from "../nav";
import { settings } from "../settings";
import { cover, lookInk } from "../colour";
import { Back } from "./back";
import { beat, listen, onHit, stepBeat } from "./beat";
import { dyed, light as shine, type Ink } from "./dye";
import { Front } from "./front";
import { measure, NONE as none, SCROLLS, views } from "./layout";
import { Liquid } from "./liquid";
import { bright, has, HOME, LOOKS, plain, poured, type WorldId } from "./looks";
import { ALL, type Part } from "./parts";
import { Rig } from "./rig";
import type { Look, RGB, Scene } from "./scene";

const playing = () => !!player.get().track && !player.get().paused;
/** The cover as linear light; covers without colour give a dim grey. */
const light = (ink: Ink | null): RGB => (ink ? shine(ink) : [0.12, 0.12, 0.13]);
/** A look in the colour it has now. No ink: its own. `kind`: what runs in it. */
function painted(look: Look, ink: Ink | null, kind = look.kind): Look {
  if (!ink && kind === look.kind) return { ...look };
  const next = dyed({ ...look, kind }, ink ?? { h: look.hue, tone: 0 });
  return ink ? next : { ...look, kind, deep: next.deep, thin: next.thin };
}
const WORLDS = Object.keys(HOME) as WorldId[];

/** Runs a look: one loop that listens, moves the app and draws both layers. Returns how to stop it; `lost` is told when the graphics driver did. */
export function start(rig: HTMLElement, under: HTMLElement, over: HTMLElement, lost: () => void) {
  const canvas = (host: HTMLElement) => host.appendChild(document.createElement("canvas"));
  const front = new Front(canvas(over));
  const back = new Back(canvas(under));
  const camera = new Rig(rig, under);
  let live: Liquid | null = null;
  const off: (() => void)[] = [];
  const on = <K extends keyof WindowEventMap>(t: EventTarget, type: K, f: (e: WindowEventMap[K]) => void, o?: AddEventListenerOptions) => {
    t.addEventListener(type, f as EventListener, o);
    off.push(() => t.removeEventListener(type, f as EventListener, o));
  };

  let wants = new Set<Part>();
  const each = <T,>(f: (id: WorldId) => T) => Object.fromEntries(WORLDS.map((id) => [id, f(id)])) as Record<WorldId, T>;
  const c: Scene = {
    w: innerWidth, h: innerHeight, t: 0, dt: 0, look: { ...LOOKS.hexxed }, worlds: each((id) => ({ ...LOOKS[HOME[id]] })), power: 0.7, flashes: false, day: 0, album: [0.1, 0.1, 0.1],
    on: Object.fromEntries(ALL.map((p) => [p, 0])) as Record<Part, number>, want: (p) => wants.has(p),
    mouse: { x: innerWidth / 2, y: innerHeight / 2 }, playing: false, main: none, stage: none, dock: none, art: null, covers: [], panels: [], text: [], floats: [], page: 0, taken: [],
  };

  // ---- following the app ----------------------------------------------------
  let quality = 1;
  const resize = () => {
    c.w = innerWidth;
    c.h = innerHeight;
    // small drops need more pixels than the screen has; big windows get by with fewer
    const most = Math.sqrt(5e6 / (c.w * c.h));
    const own = devicePixelRatio || 1;
    front.resize(c.w, c.h, Math.min(Math.max(own, 1.5), 2, most) * quality);
    back.resize(c.w, c.h, Math.min(own, 1.5, most) * quality);
    live?.resize(c.w, c.h);
    stale = 0;
  };
  let stale = 0; // seconds until the layout is measured again
  let moving = 0; // a page is sliding in: measure often
  let resting = 0; // seconds until scrolling counts as over
  let page = "";
  const look = () => {
    camera.rest();
    Object.assign(c, measure(rig));
    camera.find(c);
    stale = 0.5;
    // what hangs behind the app looks for new places on another page, not whenever a title changes
    const now = [c.w, c.h, c.main.x | 0, c.main.w | 0, rig.querySelector(".main")?.scrollHeight, turns].join();
    if (now !== page && moving <= 0.3 && resting <= 0) (page = now), c.page++;
  };
  let turns = 0; // pages turned

  // the colours change over, they don't jump
  let shown = "";
  let day = false;
  let wanted = { look: c.look, worlds: c.worlds };
  const follow = () => {
    const s = settings.get();
    if (s.look !== "off") {
      const id = s.look;
      const ink = lookInk();
      wants = new Set(LOOKS[id].parts.filter((p) => has(id, p, s.look_parts)));
      const own = painted(plain(id, s.look_parts), ink, poured((p) => wants.has(p)));
      wanted = { look: own, worlds: each((w) => (HOME[w] === id ? own : painted(LOOKS[HOME[w]], ink))) };
      if (id !== shown) (c.look = { ...own }), (c.worlds = each((w) => ({ ...wanted.worlds[w] })));
      shown = id;
    }
    c.power = 0.25 + 0.75 * s.look_power;
    c.flashes = s.flashes;
    day = bright(s.look, s.look_parts);
    const pours = wants.has("live");
    if (pours && !live) (live = new Liquid()).resize(c.w, c.h);
    if (!pours && live) live = (live.destroy(), null);
    const want = s.feel_beat && playing() && isLocal() && !document.hidden;
    if (want !== hears || s.beat_delay !== late) listen((hears = want), (late = s.beat_delay));
  };
  let hears = false;
  let late = 0;
  off.push(settings.sub(follow), () => listen(false));

  let song = "";
  const track = () => {
    const p = player.get();
    c.playing = playing();
    follow();
    const uri = p.track?.uri ?? "";
    if (uri === song && song !== "") return;
    song = uri || "none";
    back.name(p.track?.name ?? "penumbra", song + (p.track?.artists?.[0]?.name ?? ""), c.t);
  };
  off.push(player.sub(track));
  const paint = () => {
    c.album = light(cover.get().ink);
    follow();
  };
  off.push(cover.sub(paint));
  off.push(nav.sub(() => {
    front.turn(c.main);
    turns++;
    moving = 0.7;
    stale = 0;
    awake = 1;
  }));

  on(window, "resize", resize);
  document.addEventListener("visibilitychange", follow);
  off.push(() => document.removeEventListener("visibilitychange", follow));
  on(window, "pointermove", (e) => ((c.mouse.x = e.clientX), (c.mouse.y = e.clientY)), { passive: true });
  const at = new WeakMap<Element, [number, number]>();
  on(rig, "scroll", (e) => {
    const el = e.target as Element;
    if (el.matches(SCROLLS)) {
      // what lies on the page or in a list moves along with it
      const [x, y] = at.get(el) ?? [0, 0];
      const [dx, dy] = [el.scrollLeft - x, el.scrollTop - y];
      at.set(el, [el.scrollLeft, el.scrollTop]);
      const box = views()(el);
      front.scroll(el, box, dx, dy);
      for (const l of [c.covers, c.panels, c.text]) {
        for (const r of l) {
          if (r.x < box.x + box.w && r.x + r.w > box.x && r.y < box.y + box.h && r.y + r.h > box.y) (r.x -= dx), (r.y -= dy);
        }
      }
      if (el.classList.contains("main")) resting = 0.45;
    }
    stale = Math.min(stale, 0.03);
    awake = Math.max(awake, 0.8);
  }, { capture: true, passive: true });

  off.push(onHit((what, s) => {
    awake = 1.5;
    front.hit(what, s, c);
    back.hit(what, s, c);
    live?.hit(what, s, c);
    if (settings.get().animations && !still.matches) camera.hit(what, s * c.power, { shake: c.want("shake"), tear: c.want("tear"), negative: c.flashes && c.want("negative") });
  }));

  // ---- the loop ---------------------------------------------------------------
  let awake = 1; // seconds to keep drawing every frame although nothing plays
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  let raf = 0;
  let last = performance.now();
  let slow = 0;
  const frame = (now: number) => {
    raf = requestAnimationFrame(frame);
    if (now <= last) return; // the first frame can carry a time from before the start
    const real = (now - last) / 1000;
    if (!c.playing && awake <= 0 && real < 1 / 26) return; // paused: it only smoulders, no need to hurry
    awake -= real;
    last = now;
    c.dt = Math.min(real, 1 / 20);
    c.t += c.dt;
    // too much for this machine: draw fewer pixels
    if (real < 0.5 && c.playing) slow = slow * 0.98 + (real > 1 / 40 ? 0.02 : 0);
    if (slow > 0.6 && quality > 0.45) {
      quality *= 0.8;
      slow = 0;
      resize();
    }
    stepBeat(now, c.dt, c.playing);
    if ((stale -= c.dt) <= 0) {
      look();
      if (moving > 0) stale = 0.04;
    }
    moving -= c.dt;
    if (resting > 0 && (resting -= c.dt) <= 0) c.page++;
    camera.step(c.dt);
    const ease = (v: number, to: number, speed: number) => (Math.abs(to - v) < 0.004 ? to : v + (to - v) * (1 - Math.exp(-c.dt * speed)));
    for (const [now, to] of [[c.look, wanted.look], ...WORLDS.map((w) => [c.worlds[w], wanted.worlds[w]])]) {
      for (const k of ["light", "hot", "deep", "thin", "kind"] as const) now[k] = now[k].map((v, i) => v + (to[k][i] - v) * (1 - Math.exp(-c.dt * 4))) as RGB;
    }
    for (const p of ALL) c.on[p] = ease(c.on[p], +wants.has(p), 5);
    c.day = ease(c.day, +day, 6);
    try {
      back.frame(c);
      live?.frame(c);
      front.frame(c, live);
    } catch (e) {
      // a graphics driver that can't do it: better no visuals than a stuck app
      console.warn("visuals stopped:", e);
      stop();
    }
  };

  let done = false;
  const stop = () => {
    if (done) return;
    done = true;
    cancelAnimationFrame(raf);
    off.forEach((f) => f());
    camera.rest();
    live?.destroy();
    front.destroy();
    back.destroy();
    over.replaceChildren();
    under.replaceChildren();
  };
  for (const v of [front.canvas, back.canvas]) {
    const f = () => (stop(), lost());
    v.addEventListener("webglcontextlost", f);
    off.push(() => v.removeEventListener("webglcontextlost", f));
  }

  resize();
  paint();
  track();
  raf = requestAnimationFrame(frame);
  if (import.meta.env.DEV) (window as any).__fx = { c, front, back, camera, beat, live: () => live };

  return stop;
}
