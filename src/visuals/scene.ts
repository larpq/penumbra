import type { WorldId } from "./looks";

/** What every part of the visuals gets to see each frame. */
export type Rect = { x: number; y: number; w: number; h: number; r: number };
export type RGB = [number, number, number];

export type Look = {
  /** what's behind the app */
  world: WorldId;
  /** the look's own light, for lines, glows and lasers */
  light: RGB;
  /** the liquid: what it looks like where it's deep, and what thin parts add */
  deep: RGB;
  thin: RGB;
  /** 0 = blood, 1 = liquid chrome */
  metal: number;
  /** how much runs, splashes, cracks and claw marks there are */
  liquid: number;
  damage: number;
  sparks: number;
  grain: number;
  vignette: number;
  leaks: number;
};

export type Scene = {
  /** window size, css pixels */
  w: number;
  h: number;
  /** seconds */
  t: number;
  dt: number;
  look: Look;
  /** 0..1 from the settings */
  power: number;
  flashes: boolean;
  /** the cover's main colour, linear light */
  album: RGB;
  mouse: { x: number; y: number };
  playing: boolean;
  /** places on screen the effects hold on to */
  main: Rect;
  stage: Rect;
  dock: Rect;
  covers: Rect[];
  panels: Rect[];
  text: Rect[];
};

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
