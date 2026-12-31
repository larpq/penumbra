import type { Look, RGB } from "./scene";

/** Where a look gets its colour: its own, the cover's, or one that was picked. */
export type Dye = "own" | "cover" | "pick";
/** A colour: its hue, and where it sits between black ink (-1), the full colour (0) and white (1). */
export type Ink = { h: number; tone: number };

const mix = (a: RGB, b: RGB, k: number) => a.map((v, i) => v + (b[i] - v) * k) as RGB;
const times = (a: RGB, k: number) => a.map((v) => v * k) as RGB;
const ease = (v: number, a: number, b: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** The full colour as linear light. Green is a lot brighter to the eye than red, so it gets less. */
function full(h: number): RGB {
  const at = (n: number) => {
    const k = (n + h / 30) % 12;
    const v = 0.5 - 0.47 * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return ((v + 0.055) / 1.055) ** 2.4;
  };
  const c: RGB = [at(0), at(8), at(4)];
  const y = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  const lift = Math.max(0, 0.2126 - y) * 0.6; // pure blue is too dark to read on black
  return times(c.map((v) => v + lift) as RGB, Math.min(1, 0.88 * (0.2126 / (y + lift)) ** 0.32));
}

/** An ink as linear light. */
export function light({ h, tone }: Ink): RGB {
  const c = full(h);
  return tone > 0 ? mix(c, [0.62, 0.62, 0.64], tone) : times(c, 1 + 0.72 * tone);
}

/** The same look in another colour: its lights, and what runs, drips and splashes. */
export function dyed(look: Look, ink: Ink): Look {
  const c = light(ink);
  const top = Math.max(...c);
  if (look.eyes) {
    // eyes and slime stand out from the fur: the opposite colour, red in white fur, the picked one in black fur
    const e = mix(mix(full((ink.h + look.eyes) % 360), full(ink.h), ease(-ink.tone, 0.35, 0.85)), full(2), ease(ink.tone, 0.45, 0.9));
    return { ...look, light: c, hot: mix(times(e, 1 / Math.max(...e)), [1, 1, 1], 0.08), deep: times(e, 0.036), thin: times(e, 0.7) };
  }
  const m = look.mate ? light({ h: (ink.h + look.mate) % 360, tone: Math.max(0, ink.tone) }) : c;
  const hot = mix(times(m, 1 / Math.max(...m)), [1, 1, 1], 0.14);
  const [chrome, water, milk] = look.kind;
  if (water) return { ...look, light: c, hot, deep: times(c, 0.02), thin: mix([1, 1, 1], times(c, 1 / top), 0.4) };
  if (milk) return { ...look, light: c, hot, deep: mix(times(c, 0.9 / top), [0.5, 0.46, 0.5], 0.55), thin: mix([0.95, 0.94, 0.94], times(c, 1 / top), 0.05) };
  if (chrome) return { ...look, light: c, hot, deep: times(c, 0.06), thin: mix([1, 1, 1], times(c, 1 / top), 0.3 + 0.3 * Math.max(0, -ink.tone)) };
  // thick liquid is deeper and purer than its light; white stays white all the way down, ink stays black
  const black = 1 - 0.94 * Math.max(0, -ink.tone);
  const pure = c.map((v) => v ** 1.25) as RGB;
  return { ...look, light: c, hot, deep: times(mix(times(pure, 0.034), [0.3, 0.3, 0.32], ease(ink.tone, 0.2, 1)), black), thin: times(mix(times(pure, 0.46), [0.34, 0.34, 0.35], ease(ink.tone, 0.2, 1)), black) };
}

/** Linear light as a screen colour, 0..255. */
export const rgb = (c: RGB) => c.map((v) => Math.round(255 * Math.min(1, v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055))) as RGB;
export const css = (c: RGB) => `rgb(${rgb(c).join(" ")})`;
