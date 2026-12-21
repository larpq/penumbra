import type { ReactNode } from "react";
import { Icon } from "../ui";

export function Hero({ img, kind, title, sub, round, children }: { img?: string; kind: string; title: string; sub?: ReactNode; round?: boolean; children?: ReactNode }) {
  return (
    <div className="hero">
      {img && <img className="hero-bg" src={img} alt="" />}
      <div className="hero-body">
        <div className={"hero-icon" + (round ? " round" : "")}>{img ? <img src={img} alt="" /> : <div className="art-blank"><Icon name="note" size={40} /></div>}</div>
        <div className="grow">
          <div className="eyebrow">{kind}</div>
          <h1 className="hero-title">{title}</h1>
          {sub && <div className="stats">{sub}</div>}
          <div className="flex mt">{children}</div>
        </div>
      </div>
    </div>
  );
}

export function BackBtn({ onClick }: { onClick: () => void }) {
  return (
    <button className="btn ghost sm back" onClick={onClick}>
      <Icon name="back" size={14} /> back
    </button>
  );
}
