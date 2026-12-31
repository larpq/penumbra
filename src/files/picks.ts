import { useCallback, useEffect, useRef, useState } from "react";
import { depth } from "../components/Long";

type Mods = { shiftKey: boolean; ctrlKey: boolean; metaKey: boolean };
export type Picks = {
  is: ReadonlySet<number>;
  /** a click selects like in any file explorer: with ctrl one more, with shift everything in between */
  click: (i: number, e: Mods) => void;
  /** a right click keeps what's selected if it's on it */
  hold: (i: number) => ReadonlySet<number>;
  only: (i: number | null) => void;
};

/** Selecting things in a list, by mouse and keyboard. `list` changing starts over. */
export function usePicks(count: number, list: unknown, act: { open: (i: number) => void; show: (i: number) => void; step?: (i: number, by: 1 | -1) => number; remove?: (l: number[]) => void }): Picks {
  const [is, set] = useState<ReadonlySet<number>>(new Set());
  const from = useRef(0); // where a shift click starts
  const at = useRef(-1); // where the keyboard is
  const now = useRef({ is, count, act });
  now.current = { is, count, act };

  const last = useRef(list);
  if (last.current !== list) {
    last.current = list;
    if (is.size) set(new Set());
    at.current = -1;
  }

  const only = useCallback((i: number | null) => {
    from.current = at.current = i ?? 0;
    if (i === null) at.current = -1;
    set(new Set(i === null ? [] : [i]));
  }, []);
  const click = useCallback((i: number, e: Mods) => {
    const more = e.ctrlKey || e.metaKey;
    at.current = i;
    if (e.shiftKey) {
      const [a, b] = [Math.min(from.current, i), Math.max(from.current, i)];
      return set((s) => new Set([...(more ? s : []), ...Array.from({ length: b - a + 1 }, (_, k) => a + k)]));
    }
    from.current = i;
    if (!more) return set(new Set([i]));
    set((s) => {
      const n = new Set(s);
      if (!n.delete(i)) n.add(i);
      return n;
    });
  }, []);
  const hold = useCallback((i: number) => {
    if (now.current.is.has(i)) return now.current.is;
    only(i);
    return new Set([i]);
  }, [only]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      const { is, count, act } = now.current;
      if (el.closest("input, textarea, [role=slider]") || !count) return;
      if (e.key === "a" && (e.ctrlKey || e.metaKey)) set(new Set(Array.from({ length: count }, (_, i) => i)));
      else if (e.key === "Escape") only(null);
      else if (e.key === "Delete" && act.remove && is.size) act.remove([...is]);
      else if (e.key === "Enter" && !(el instanceof HTMLButtonElement) && at.current >= 0 && is.size) act.open(at.current);
      else if ((e.key === "ArrowDown" || e.key === "ArrowUp") && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const by = e.key === "ArrowDown" ? 1 : -1;
        const i = at.current < 0 ? (by > 0 ? 0 : count - 1) : Math.max(0, Math.min(count - 1, act.step?.(at.current, by) ?? at.current + by));
        if (e.shiftKey) click(i, e);
        else only(i);
        act.show(i);
      } else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [click, only]);

  return { is, click, hold, only };
}

/** Scrolls just far enough that `el`, or the part of it from `top` on, can be seen. */
export function bring(el: HTMLElement | null | undefined, top: number, height: number) {
  const main = el?.closest<HTMLElement>(".main");
  if (!el || !main) return;
  const y = depth(el, main) - main.scrollTop + top;
  const [above, below] = [y - 90, y + height + 110 - main.clientHeight]; // clear of the bar on top and of the dock
  if (above < 0) main.scrollBy({ top: above, behavior: "instant" });
  else if (below > 0) main.scrollBy({ top: below, behavior: "instant" });
}
