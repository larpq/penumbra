import { Flip, type Box, type Push } from "./flip";

/** Runs the liquid beside the app, so scrolling and clicking never wait for it. */
export type Order = {
  size?: [w: number, h: number, cell: number, max: number];
  boxes?: Box[];
  dt: number;
  gx: number;
  gy: number;
  shove: [number, number];
  push: Push | null;
  pour: { x: number; y: number; w: number; n: number; vx: number; vy: number }[];
  blow: Push[];
  drain: number;
  out: ArrayBuffer;
};
export type Report = { n: number; out: ArrayBuffer };

let f: Flip | null = null;
onmessage = (e: MessageEvent<Order>) => {
  const o = e.data;
  if (o.size) f = new Flip(...o.size);
  if (!f) return;
  if (o.boxes) f.solids(o.boxes);
  for (const p of o.pour) for (let i = 0; i < p.n; i++) f.add(p.x + Math.random() * p.w, p.y - Math.random() * Math.max(20, Math.abs(p.vy) * o.dt * 1.2), p.vx + (Math.random() - 0.5) * 90, p.vy * (0.75 + Math.random() * 0.4));
  for (const b of o.blow) f.blow(b.x, b.y, b.r, b.vx, b.vy);
  if (o.shove[0] || o.shove[1]) f.shove(...o.shove);
  if (o.drain) f.drain(o.drain);
  f.step(o.dt, o.gx, o.gy, o.push);
  const out = new Float32Array(o.out);
  for (let i = 0; i < f.n; i++) {
    out[i * 5] = f.x[i];
    out[i * 5 + 1] = f.y[i];
    out[i * 5 + 2] = f.vx[i];
    out[i * 5 + 3] = f.vy[i];
    out[i * 5 + 4] = f.seed[i];
  }
  postMessage({ n: f.n, out: o.out } satisfies Report, { transfer: [o.out] });
};
