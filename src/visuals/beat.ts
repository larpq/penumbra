import { Channel, invoke } from "@tauri-apps/api/core";
import { settings } from "../settings";
import { createStore } from "../store";

/**
 * What the music is doing right now. The native side listens to penumbra's own
 * sound (src-tauri/src/listen.rs) and sends only these numbers. Without it
 * (switched off, another system, another device playing) the app's own slow
 * heart beats instead.
 */
export type Hit = "kick" | "clap" | "hat" | "drop";
type Message = [low: number, mid: number, high: number, kick: number, clap: number, hat: number, energy: number, level: number, drop: number];

export const beat = {
  /** 0..1, against how loud this song usually gets */
  low: 0, mid: 0, high: 0, energy: 0, level: 0,
  /** jump to the strength of a hit, then die away */
  kick: 0, clap: 0, hat: 0, drop: 0,
  /** hits for everything that lights up big areas: at most three full ones a second */
  glow: 0,
  /** following real sound, not the heart */
  live: false,
};

/** For the settings page: is the native listener running, and does it hear anything? */
export const hearing = createStore<{ state: "off" | "starting" | "silent" | "hearing" | "failed"; error: string }>({ state: "off", error: "" });

const hits = new Set<(hit: Hit, strength: number) => void>();
export const onHit = (f: (hit: Hit, strength: number) => void) => {
  hits.add(f);
  return () => {
    hits.delete(f);
  };
};
let lit = -1e9;
const strike = (hit: Hit, s: number, now: number) => {
  beat[hit] = Math.max(beat[hit], s);
  if (hit !== "hat") {
    const full = settings.get().flashes || now - lit > 360;
    if (full) lit = now;
    beat.glow = Math.max(beat.glow, s * (hit === "clap" ? 0.7 : 1) * (full ? 1 : 0.25));
  }
  hits.forEach((f) => f(hit, s));
};

let queue: { at: number; m: Message }[] = [];
let goal: Message = [0, 0, 0, 0, 0, 0, 0, 0, 0];
let heard = -1e9;
let run = 0;

/** `delay` in ms holds everything back for headphones that play late. */
export function listen(on: boolean, delay = 0) {
  const me = ++run;
  queue = [];
  if (!on) {
    if (hearing.get().state !== "off") invoke("listen_stop").catch(() => {});
    hearing.set({ state: "off", error: "" });
    return;
  }
  hearing.set({ state: "starting", error: "" });
  const channel = new Channel<Message>();
  channel.onmessage = (m) => {
    if (me === run) queue.push({ at: performance.now() + delay, m });
  };
  invoke("listen_start", { channel }).catch((e) => me === run && hearing.set({ state: "failed", error: String(e) }));
}

let pump = 0; // seconds into the heart's beat
/** Once per frame. `playing`: the heart only beats while music plays. */
export function stepBeat(now: number, dt: number, playing: boolean) {
  while (queue.length && queue[0].at <= now) {
    const { m } = queue.shift()!;
    if (m[7] > 0.004) heard = now;
    goal = m;
    if (m[8]) strike("drop", 1, now);
    if (m[3]) strike("kick", m[3], now);
    if (m[4]) strike("clap", m[4], now);
    if (m[5]) strike("hat", m[5], now);
  }
  const s = hearing.get().state;
  beat.live = now - heard < 700;
  if (s !== "off" && s !== "failed") {
    const next = beat.live ? "hearing" : now - heard > 4000 ? "silent" : s;
    if (next !== s) hearing.set({ state: next });
  }
  if (!beat.live) {
    // lub-dub, a bit under one a second
    const before = pump;
    pump = playing ? (pump + dt) % 1.12 : 0;
    const passed = (t: number) => playing && before < t && pump >= t;
    if (passed(0.1)) strike("kick", 0.42, now);
    if (passed(0.4)) strike("kick", 0.24, now);
    const v = playing ? 0.22 + 0.5 * Math.exp(-(((pump - 0.13) / 0.07) ** 2)) + 0.28 * Math.exp(-(((pump - 0.44) / 0.08) ** 2)) : 0;
    goal = [v, v * 0.5, 0.1 * +playing, 0, 0, 0, playing ? 0.35 : 0, v * 0.4, 0];
  }
  const ease = (from: number, to: number, up: number, down: number) => from + (to - from) * (1 - Math.exp(-dt / (to > from ? up : down)));
  beat.low = ease(beat.low, goal[0], 0.012, 0.07);
  beat.mid = ease(beat.mid, goal[1], 0.012, 0.06);
  beat.high = ease(beat.high, goal[2], 0.008, 0.05);
  beat.energy = ease(beat.energy, goal[6], 0.5, 1.2);
  beat.level = ease(beat.level, goal[7], 0.02, 0.15);
  beat.kick *= Math.exp(-dt / 0.11);
  beat.glow *= Math.exp(-dt / 0.13);
  beat.clap *= Math.exp(-dt / 0.09);
  beat.hat *= Math.exp(-dt / 0.05);
  beat.drop *= Math.exp(-dt / 0.9);
}
