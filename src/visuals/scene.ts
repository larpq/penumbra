import type { WorldId } from "./looks";
import type { Part } from "./parts";
import type { Block } from "./place";

/** What every part of the visuals gets to see each frame. */
/** `id` stays the same for as long as it's the same cover on the same page. */
export type Rect = { x: number; y: number; w: number; h: number; r: Corners; id?: number };
/** How round it is: top left, top right, bottom right, bottom left. */
export type Corners = [number, number, number, number];
export type RGB = [number, number, number];

export type Look = {
  /** the effects it's made of */
  parts: Part[];
  /** its own colour as a hue, for the app's accent */
  hue: number;
  /** the look's own light, for lines, glows and lasers */
  light: RGB;
  /** what that light turns into where it burns brightest; for a beast, its eyes */
  hot: RGB;
  /** how far around the colour wheel the eyes are from the fur, if it has any */
  eyes?: number;
  /** the same for the second light of a look that isn't in its own colour */
  mate?: number;
  /** the liquid: what it looks like where it's deep, and what thin parts add */
  deep: RGB;
  thin: RGB;
  /** what kind of liquid it is: how much chrome, water and milk. None of them: blood */
  kind: [chrome: number, water: number, milk: number];
  /** how much runs, splashes, cracks and claw marks there are */
  liquid: number;
  damage: number;
  sparks: number;
  grain: number;
  vignette: number;
  /** how much hits light up the window, 1 if it isn't said: bright colours need less */
  flare?: number;
};

export type Scene = {
  /** window size, css pixels */
  w: number;
  h: number;
  /** seconds */
  t: number;
  dt: number;
  look: Look;
  /** the same for each world: custom has several, in a colour of their own */
  worlds: Record<WorldId, Look>;
  /** how much of every effect there is, 0..1: switched on or off, it fades */
  on: Record<Part, number>;
  /** the effects that are switched on */
  want: (part: Part) => boolean;
  /** 0..1 from the settings */
  power: number;
  flashes: boolean;
  /** 0..1, the whole app is bright */
  day: number;
  /** the cover's main colour, linear light */
  album: RGB;
  mouse: { x: number; y: number };
  playing: boolean;
  /** places on screen the effects hold on to */
  main: Rect;
  stage: Rect;
  dock: Rect;
  /** the big cover of the player; also in `covers` */
  art: Rect | null;
  covers: Rect[];
  panels: Rect[];
  /** writing line by line, and what is there to press */
  text: Rect[];
  /** menus, dialogs and messages: they float above everything */
  floats: Rect[];
  /** goes up when there's another page, or when scrolling has come to rest */
  page: number;
  /** what hangs behind the app, so nothing else goes there */
  taken: Block[];
};

/** Where the outline of a shape is, right above or below x: its corners are round. */
export function topAt(r: Rect, x: number) {
  const d = Math.max(r.x + r.r[0] - x, x - (r.x + r.w - r.r[1]), 0);
  return r.y + arc(x < r.x + r.w / 2 ? r.r[0] : r.r[1], d);
}
export function bottomAt(r: Rect, x: number) {
  const d = Math.max(r.x + r.r[3] - x, x - (r.x + r.w - r.r[2]), 0);
  return r.y + r.h - arc(x < r.x + r.w / 2 ? r.r[3] : r.r[2], d);
}
/** The same for its left and right side at y. */
export function sideAt(r: Rect, y: number, right: boolean) {
  const [up, down] = right ? [r.r[1], r.r[2]] : [r.r[0], r.r[3]];
  const d = Math.max(r.y + up - y, y - (r.y + r.h - down), 0);
  const a = arc(y < r.y + r.h / 2 ? up : down, d);
  return right ? r.x + r.w - a : r.x + a;
}
const arc = (r: number, d: number) => (d <= 0 ? 0 : r - Math.sqrt(Math.max(0, r * r - d * d)));

export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const rnd = (a = 1, b = 0) => a + (b - a) * Math.random();
export const pick = <T,>(a: readonly T[]) => a[Math.floor(Math.random() * a.length)];
/** Smooth 1D noise, -1..1. */
export const wob = (x: number) => {
  const h = (i: number) => {
    const s = Math.sin(i * 127.1) * 43758.5453;
    return s - Math.floor(s);
  };
  const i = Math.floor(x);
  const f = x - i;
  const u = f * f * (3 - 2 * f);
  return (h(i) + (h(i + 1) - h(i)) * u) * 2 - 1;
};
