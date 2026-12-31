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

export function Rail({ children }: { children: React.ReactNode }) {
  return <div className="rail">{children}</div>;
}

export function Grid({ children }: { children: React.ReactNode }) {
  return <div className="grid">{children}</div>;
}

export function SkeletonTiles({ n = 6 }: { n?: number }) {
  return (
    <div className="rail">
      {Array.from({ length: n }, (_, i) => (
        <div className="tile" key={i}>
          <div className="art skeleton" />
          <div className="name skeleton" style={{ height: 12, borderRadius: 6, marginTop: 10, width: "70%" }} />
        </div>
      ))}
    </div>
  );
}
