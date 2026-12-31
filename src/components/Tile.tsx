import { useEffect, useRef, useState } from "react";
import { settings } from "../settings";
import { Icon } from "../ui";

/** Cover tile with a glass sheen and a hover play button (umbra's game tile). */
export function Tile({
  img,
  art,
  title,
  sub,
  round,
  i = 0,
  onOpen,
  onPlay,
  onMenu,
}: {
  img?: string;
  art?: React.ReactNode; // instead of a plain picture
  title: string;
  sub?: string;
  round?: boolean;
  i?: number;
  onOpen: () => void;
  onPlay?: () => void;
  onMenu?: (e: React.MouseEvent) => void;
}) {
  return (
    <div className={"tile" + (round ? " round" : "")} style={{ ["--i" as string]: Math.min(i, 14) }} onClick={onOpen} onContextMenu={onMenu} role="button" tabIndex={0}
      onKeyDown={(e) => e.key === "Enter" && onOpen()}>
      <div className="art">
        {art ?? (img ? <img src={img} alt="" loading="lazy" decoding="async" /> : <div className="art-blank"><Icon name="note" size={28} /></div>)}
        {onPlay && (
          <button
            className="play-fab"
            aria-label={`play ${title}`}
            onClick={(e) => {
              e.stopPropagation();
              onPlay();
            }}
          >
            <Icon name="play" size={16} />
          </button>
        )}
      </div>
      <div className="name">{title}</div>
      {sub && <div className="meta">{sub}</div>}
    </div>
  );
}

/** Covers side by side, as many as fit. The arrows flip through the rest a page at a time. */
export function Shelf({ title, children }: { title: string; children: React.ReactNode }) {
  const rail = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState([false, false]);

  const look = () => {
    const el = rail.current;
    if (!el) return;
    const now = [el.scrollLeft > 4, el.scrollLeft + el.clientWidth < el.scrollWidth - 4];
    setMore((was) => (was[0] === now[0] && was[1] === now[1] ? was : now));
  };
  useEffect(look, [children]);
  useEffect(() => {
    const size = new ResizeObserver(look);
    size.observe(rail.current!);
    return () => size.disconnect();
  }, []);

  const turn = (way: number) => {
    const el = rail.current!;
    const { animations, eco } = settings.get();
    el.scrollBy({ left: way * (el.clientWidth - 12), behavior: animations && !eco ? "smooth" : "instant" });
  };

  return (
    <section className="shelf">
      <div className="shelf-head">
        <h2>{title}</h2>
        {(more[0] || more[1]) && (
          <div className="shelf-turn">
            <button className="icon-btn" disabled={!more[0]} onClick={() => turn(-1)} aria-label={`${title}, back`}><Icon name="back" size={15} /></button>
            <button className="icon-btn" disabled={!more[1]} onClick={() => turn(1)} aria-label={`${title}, more`}><Icon name="forth" size={15} /></button>
          </div>
        )}
      </div>
      <div className="rail" ref={rail} onScroll={look}>{children}</div>
    </section>
  );
}

export function Grid({ children }: { children: React.ReactNode }) {
  return <div className="grid">{children}</div>;
}

/** Stands in for covers that are still on their way. */
export const blanks = Array.from({ length: 9 }, (_, i) => (
  <div className="tile" key={i}>
    <div className="art skeleton" />
    <div className="name skeleton" />
  </div>
));
