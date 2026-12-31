import { beat, type Hit } from "./beat";
import type { Order, Report } from "./liquid.worker";
import { clamp, rnd, type Scene } from "./scene";

/**
 * The heavy one: liquid that really pours. It comes down on a drop, runs off
 * the covers, collects at the bottom, jumps with the bass, and gets pushed by
 * the cursor and by moving the window.
 */
export class Liquid {
  /** x, y, speed both ways and a seed for every drop */
  drops = new Float32Array(0);
  n = 0;
  gap = 4;
  private worker = new Worker(new URL("./liquid.worker.ts", import.meta.url), { type: "module" });
  private spare: ArrayBuffer | null = null;
  private busy = false;
  private size: Order["size"];
  private pour: Order["pour"] = [];
  private blow: Order["blow"] = [];
  private flood = 0; // seconds left of a big pour
  private owed = 0;
  private walls = "";
  private mouse = { x: 0, y: 0 };
  private win = { x: screenX, y: screenY, vx: 0, vy: 0 };
  private shove: [number, number] = [0, 0];

  constructor() {
    this.worker.onmessage = (e: MessageEvent<Report>) => {
      this.spare = this.drops.byteLength ? (this.drops.buffer as ArrayBuffer) : null;
      this.drops = new Float32Array(e.data.out);
      this.n = e.data.n;
      this.busy = false;
    };
  }

  resize(w: number, h: number) {
    if (this.size && this.size[0] === w && this.size[1] === h) return;
    // about the same amount of work for every window size
    const cell = clamp(Math.sqrt((w * h) / 12500), 7, 18);
    this.size = [w, h, cell, 24000];
    this.gap = cell * 0.52;
    this.walls = "";
    this.flood = 0.5;
  }

  /** Lets it come out along a line. */
  leak(x: number, y: number, w: number, n: number, vx: number, vy: number) {
    this.pour.push({ x, y, w, n: Math.round(n), vx, vy });
  }

  hit(what: Hit, s: number, c: Scene) {
    const k = s * c.power;
    if (what === "kick") for (let i = 0; i < 1 + 3 * k; i++) this.blow.push({ x: rnd(c.w), y: c.h - 6, r: rnd(26, 70), vx: rnd(-260, 260) * k, vy: -(520 + 1500 * k) });
    if (what === "clap") this.blow.push({ x: rnd(c.w), y: rnd(0.3, 1) * c.h, r: 190, vx: (Math.random() < 0.5 ? -1 : 1) * 620 * k, vy: -240 * k });
    if (what === "drop") {
      this.flood = 0.35 + 0.5 * c.power;
      this.blow.push({ x: c.w / 2, y: c.h, r: c.w / 2, vx: 0, vy: -1500 * k });
    }
  }

  frame(c: Scene) {
    // moving the window sloshes it
    const { win } = this;
    const vx = (screenX - win.x) / Math.max(c.dt, 0.004);
    const vy = (screenY - win.y) / Math.max(c.dt, 0.004);
    this.shove[0] -= clamp(vx - win.vx, -900, 900) * 0.8;
    this.shove[1] -= clamp(vy - win.vy, -900, 900) * 0.8;
    Object.assign(win, { x: screenX, y: screenY, vx, vy });

    this.owed = Math.min(this.owed + c.dt, 1 / 24);
    if (this.busy || !this.size) return;
    const dt = this.owed;
    this.owed = 0;
    const [w, h, , max] = this.size;
    const calm = (c.w * (c.playing ? 52 : 20) * (0.6 + 0.6 * c.power)) / this.gap ** 2; // what stays at the bottom

    if (this.flood > 0) {
      this.flood -= dt;
      const n = (this.n < max * 0.8 ? 15000 : 0) * dt * (0.4 + 0.6 * c.power);
      for (let i = 0; i < 7; i++) {
        const x = (0.5 + 0.5 * Math.sin(c.t * 1.7 + i * 2.4)) * 0.86 * w;
        this.leak(x, -4, w * 0.14, n / 7, 0, 900);
      }
    } else if (this.n < calm * 0.8) this.leak(rnd(w), -4, rnd(8, 60), 9, 0, 260);

    const walls = [...c.covers.filter((r) => r.w > 60), c.dock].filter((r) => r.w > 0 && r.h > 12);
    const key = walls.map((r) => `${r.x | 0},${r.y | 0},${r.w | 0},${r.h | 0}`).join();
    const order: Order = {
      dt, gx: 60 * Math.sin(c.t * 0.6) + 900 * beat.clap * Math.sin(c.t * 31), gy: 2300,
      shove: this.shove, pour: this.pour, blow: this.blow,
      push: { x: c.mouse.x, y: c.mouse.y, r: 24, vx: clamp((c.mouse.x - this.mouse.x) / dt, -1600, 1600), vy: clamp((c.mouse.y - this.mouse.y) / dt, -1600, 1600) },
      drain: this.flood > 0 ? 0 : Math.max(0, Math.round((this.n - calm) * 0.012)),
      out: this.spare ?? new ArrayBuffer(max * 20),
    };
    if (key !== this.walls) order.boxes = walls.map((r) => [r.x, r.y, r.w, r.h, ...r.r]);
    if (!this.walls) order.size = [w, h, this.size[2], max];
    this.walls = key || "none";
    this.mouse = { ...c.mouse };
    this.shove = [0, 0];
    this.pour = [];
    this.blow = [];
    this.spare = null;
    this.busy = true;
    this.worker.postMessage(order, [order.out]);
  }

  destroy() {
    this.worker.terminate();
  }
}
