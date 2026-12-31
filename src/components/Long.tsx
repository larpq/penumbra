import { useLayoutEffect, useRef, useState, type CSSProperties, type DOMAttributes, type ReactNode } from "react";

const SPARE = 6; // rows kept ready above and below what's visible

/** How far down the page an element is. Unlike its box on screen, animations don't change it. */
export function depth(el: HTMLElement, main: HTMLElement) {
  let y = 0;
  for (let n: Element | null = el; n && n !== main; n = (n as HTMLElement).offsetParent) y += (n as HTMLElement).offsetTop;
  return y;
}

/**
 * A list of any length where only the rows on screen exist. All rows are `size`
 * tall; `children` draws one and has to put the style on it.
 */
export function Long({ count, size, className = "", children, extra, on, onView }: {
  count: number;
  size: number;
  className?: string;
  children: (i: number, style: CSSProperties) => ReactNode;
  extra?: ReactNode;
  on?: DOMAttributes<HTMLDivElement>;
  onView?: (from: number, to: number) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<[number, number]>([0, 0]);

  useLayoutEffect(() => {
    const el = ref.current!;
    const main = el.closest<HTMLElement>(".main");
    if (!main) return;
    const look = () => {
      const top = main.scrollTop - depth(el, main); // how much of it has scrolled past
      const from = Math.max(0, Math.min(count, Math.floor(top / size) - SPARE));
      const to = Math.max(from, Math.min(count, Math.ceil((top + main.clientHeight) / size) + SPARE));
      setView((v) => (v[0] === from && v[1] === to ? v : [from, to]));
    };
    look();
    main.addEventListener("scroll", look, { passive: true });
    // the window changes, or something above the list grows
    const watch = new ResizeObserver(look);
    watch.observe(main);
    watch.observe(main.firstElementChild!);
    return () => {
      main.removeEventListener("scroll", look);
      watch.disconnect();
    };
  }, [count, size]);

  const from = Math.min(view[0], count);
  const to = Math.min(view[1], count);
  useLayoutEffect(() => onView?.(from, to), [from, to, count]); // eslint-disable-line react-hooks/exhaustive-deps

  const rows: ReactNode[] = [];
  for (let i = from; i < to; i++) rows.push(children(i, { top: i * size, height: size }));
  return (
    <div className={"long " + className} ref={ref} style={{ height: count * size }} {...on}>
      {rows}
      {extra}
    </div>
  );
}
