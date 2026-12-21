import { createStore } from "./store";

export type Toast = { id: number; msg: string; kind: "good" | "bad" | "info" };
export const toasts = createStore<{ list: Toast[] }>({ list: [] });
let n = 0;

export function toast(msg: string, kind: Toast["kind"] = "info") {
  const id = ++n;
  toasts.set((s) => ({ list: [...s.list.filter((t) => t.msg !== msg), { id, msg, kind }].slice(-4) }));
  setTimeout(() => toasts.set((s) => ({ list: s.list.filter((t) => t.id !== id) })), kind === "bad" ? 5200 : 3200);
}
