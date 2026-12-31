import { createStore } from "./store";

export type Toast = { id: number; msg: string; kind: "good" | "bad" | "info"; action?: Action };
export type Action = { label: string; run: () => void };
export const toasts = createStore<{ list: Toast[] }>({ list: [] });
let n = 0;

/** With an action it stays until it's pressed or closed, unless `ms` says for how long. */
export function toast(msg: string, kind: Toast["kind"] = "info", action?: Action, ms?: number) {
  const id = ++n;
  toasts.set((s) => ({ list: [...s.list.filter((t) => t.msg !== msg), { id, msg, kind, action }].slice(-4) }));
  if (ms || !action) setTimeout(() => dismiss(id), ms ?? (kind === "bad" ? 5200 : 3200));
}
export const dismiss = (id: number) => toasts.set((s) => ({ list: s.list.filter((t) => t.id !== id) }));
