import { useEffect, useLayoutEffect, useRef, type MouseEvent } from "react";
import { createStore } from "../store";
import { Icon } from "../ui";

export type Item = { label: string; icon: string; run: () => void; off?: boolean } | "-";
/** `right`: line up with this instead of `x` when it would stick out of `edge`. */
type Spot = { x: number; y: number; right?: number; edge?: number };
const menu = createStore<{ at: Spot | null; head: string; items: Item[] }>({ at: null, head: "", items: [] });
const close = () => menu.get().at && menu.set({ at: null });

/** Opens a menu where the cursor is, or under the button that was pressed. */
export function openMenu(e: MouseEvent, head: string, items: Item[]) {
  e.preventDefault();
  e.stopPropagation();
  const b = e.type === "contextmenu" ? null : e.currentTarget.getBoundingClientRect();
  const edge = e.currentTarget.closest(".main")?.getBoundingClientRect().right;
  menu.set({ at: b ? { x: b.left, y: b.bottom + 4, right: b.right, edge } : { x: e.clientX, y: e.clientY }, head, items });
}

/** The one menu there is. Lives next to the app, so nothing cuts it off. */
export function MenuHost() {
  const { at, head, items } = menu.use((s) => s);
  const ref = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!at || !el) return;
    // stays inside the window
    const from = at.right && at.x + el.offsetWidth > (at.edge ?? innerWidth) ? at.right - el.offsetWidth : at.x;
    const x = Math.max(8, Math.min(from, innerWidth - el.offsetWidth - 8));
    const y = at.y + el.offsetHeight > innerHeight - 8 ? Math.max(8, at.y - el.offsetHeight) : at.y;
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    el.style.transformOrigin = `${(from < at.x ? at.right! : at.x) - x}px ${at.y > y ? "100%" : "0"}`;
  }, [at, items]);

  useEffect(() => {
    if (!at) return;
    const away = (e: Event) => !ref.current?.contains(e.target as Node) && close();
    const key = (e: KeyboardEvent) => {
      const all = [...(ref.current?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)") ?? [])];
      const i = all.indexOf(document.activeElement as HTMLButtonElement);
      if (e.key === "Escape" || e.key === "Tab") close();
      else if (e.key === "ArrowDown") all[(i + 1) % all.length]?.focus();
      else if (e.key === "ArrowUp") all[(i - 1 + all.length) % all.length]?.focus();
      else if (e.key !== "Enter" && e.key !== " ") return;
      else return e.stopPropagation(); // presses the item, not play and pause
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener("pointerdown", away, true);
    window.addEventListener("wheel", away, { capture: true, passive: true });
    window.addEventListener("keydown", key, true);
    window.addEventListener("blur", close);
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("pointerdown", away, true);
      window.removeEventListener("wheel", away, true);
      window.removeEventListener("keydown", key, true);
      window.removeEventListener("blur", close);
      window.removeEventListener("resize", close);
    };
  }, [at]);

  if (!at) return null;
  return (
    <div className="menu pop" ref={ref} key={`${at.x} ${at.y}`} onContextMenu={(e) => e.preventDefault()}>
      {head && <div className="menu-head">{head}</div>}
      {items.map((it, i) =>
        it === "-" ? (
          <hr key={i} />
        ) : (
          <button key={i} className="menu-item" disabled={it.off} onClick={() => (close(), it.run())}>
            <Icon name={it.icon} size={15} />
            <span className="grow">{it.label}</span>
          </button>
        ),
      )}
    </div>
  );
}
