import { ALL, PARTS, type Part } from "./parts";
import type { Look } from "./scene";

/** What can be behind the app. */
export type WorldId = "seal" | "foil" | "bells" | "beast" | "rain" | "concert" | "sky";
export type LookId = "off" | "hexxed" | "blood" | "bells" | "beast" | "heartache" | "concert" | "cinnamon" | "custom";
export type Named = Exclude<LookId, "off">;

const ON_IT: Part[] = ["runs", "drips", "splatter", "crowns", "cracks"];
const REST: Part[] = ["letters", "live", "shake", "tear", "glow", "edges", "grain"];

type Kind = Look["kind"];
const [BLOOD, CHROME, WATER, MILK]: Kind[] = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]];
/** What runs over the app. Chrome, water and milk are switches, without any of them it's blood. */
export const poured = (on: (part: Part) => boolean): Kind => (on("chrome") ? CHROME : on("milk") ? MILK : on("water") ? WATER : BLOOD);

/** Colours are linear light, not hex. These are each look's own; dye.ts makes the others. */
export const LOOKS: Record<Named, Look> = {
  hexxed: {
    hue: 357, light: [0.86, 0.013, 0.01], hot: [1, 0.16, 0.03], deep: [0.024, 0.0004, 0.0008], thin: [0.36, 0.0016, 0.004], kind: BLOOD, liquid: 1, damage: 1, sparks: 1, grain: 0.07, vignette: 0.5,
    parts: ["star", "rings", "runes", "eye", "shock", "smoke", "embers", "claws", "sparks", "negative", ...ON_IT, ...REST],
  },
  blood: {
    hue: 352, light: [0.82, 0.01, 0.018], hot: [1, 0.16, 0.12], deep: [0.028, 0.0004, 0.0008], thin: [0.4, 0.002, 0.005], kind: BLOOD, liquid: 1, damage: 0.75, sparks: 0.5, grain: 0.06, vignette: 0.42,
    parts: ["foil", "bleed", "lasers", "haze", "embers", "claws", "sparks", "negative", ...ON_IT, ...REST],
  },
  bells: {
    hue: 96, light: [0.16, 0.86, 0.02], hot: [0.66, 1, 0.3], deep: [0.02, 0.05, 0.004], thin: [0.75, 1, 0.7], kind: CHROME, liquid: 0.55, damage: 0.2, sparks: 0.6, grain: 0.05, vignette: 0.4,
    parts: ["bells", "storm", "lightning", "waves", "embers", "chrome", "sparks", ...ON_IT, ...REST],
  },
  beast: {
    hue: 268, eyes: 166, light: [0.2, 0.035, 0.86], hot: [0.8, 1, 0.1], deep: [0.012, 0.03, 0.001], thin: [0.3, 0.62, 0.02], kind: BLOOD, liquid: 0.35, damage: 1, sparks: 0, grain: 0.05, vignette: 0.45,
    parts: ["fur", "eyes", "hem", "claws", ...ON_IT, ...REST],
  },
  heartache: {
    hue: 226, mate: 26, light: [0.2, 0.34, 0.92], hot: [1, 0.2, 0.42], deep: [0.01, 0.014, 0.03], thin: [0.3, 0.4, 0.7], kind: WATER, liquid: 0.7, damage: 0.5, sparks: 0, grain: 0.07, vignette: 0.5,
    parts: ["city", "rain", "fog", "heart", "headlights", "water", "thorns", "petals", ...ON_IT, ...REST],
  },
  concert: {
    hue: 32, mate: 240, light: [1, 0.36, 0.045], hot: [0.42, 0.1, 1], deep: [0.1, 0.022, 0.001], thin: [0.9, 0.3, 0.02], kind: BLOOD, liquid: 0.35, damage: 0.3, sparks: 0.7, grain: 0.03, vignette: 0.32, flare: 0.3,
    parts: ["wall", "beams", "singer", "crowd", "sticks", "bars", "notes", "sparks", ...ON_IT, ...REST],
  },
  cinnamon: {
    hue: 205, mate: 128, light: [0.27, 0.62, 1], hot: [1, 0.36, 0.56], deep: [0.5, 0.56, 0.76], thin: [0.97, 0.96, 0.95], kind: MILK, liquid: 0.5, damage: 0.2, sparks: 0, grain: 0, vignette: 0, flare: 0.12,
    parts: ["sky", "clouds", "rolls", "rainbow", "puppy", "icing", "sprinkles", "milk", ...ON_IT, ...REST, "day"],
  },
  custom: {
    hue: 357, light: [0.86, 0.013, 0.01], hot: [1, 0.16, 0.03], deep: [0.024, 0.0004, 0.0008], thin: [0.36, 0.0016, 0.004], kind: BLOOD, liquid: 1, damage: 1, sparks: 1, grain: 0.06, vignette: 0.45,
    parts: ALL,
  },
};

/** The look every world comes from. */
export const HOME: Record<WorldId, Named> = { seal: "hexxed", foil: "blood", bells: "bells", beast: "beast", rain: "heartache", concert: "concert", sky: "cinnamon" };

/** Effects that wait until someone switches them on. */
const LATER: Record<Named, Part[]> = {
  hexxed: ["live"], blood: ["live"], bells: ["live"], beast: ["live"], heartache: ["live"], concert: ["live", ...ON_IT], cinnamon: ["live", "crowns", "cracks", "tear", "glow", "edges", "grain"],
  custom: ["live", "chrome", "water", "city", "rain", "fog", "heart", "headlights", "wall", "beams", "crowd", "singer", "sticks", "bars", "notes", "thorns", "petals", "sky", "clouds", "rolls", "rainbow", "puppy", "icing", "sprinkles", "day", "milk", "foil", "bleed", "lasers", "haze", "fur", "hem", "waves"],
};
export type Changed = Partial<Record<LookId, Partial<Record<Part, boolean>>>>;
/** Is an effect on? `changed`: what was switched since the look was made. */
export const has = (look: Named, part: Part, changed: Changed) => LOOKS[look].parts.includes(part) && (changed[look]?.[part] ?? !LATER[look].includes(part));

const AIR: Part[] = ["sky", "clouds", "rolls", "rainbow"];
/** Is the whole app bright? Only as long as nothing dark is behind it. */
export const bright = (look: LookId, changed: Changed) => look !== "off" && has(look, "day", changed) && !ALL.some((p) => PARTS[p][0] === "behind" && !AIR.includes(p) && has(look, p, changed));

/** A look in its own colour. Custom has the one of the first world in it. */
export function plain(look: Named, changed: Changed): Look {
  if (look !== "custom") return LOOKS[look];
  const first = Object.values(HOME).find((id) => LOOKS[id].parts.some((p) => p !== "embers" && PARTS[p][0] === "behind" && has("custom", p, changed)));
  const { hue, eyes, mate, light, hot, deep, thin, kind } = LOOKS[first ?? "hexxed"];
  return { ...LOOKS.custom, hue, eyes, mate, light, hot, deep, thin, kind };
}
