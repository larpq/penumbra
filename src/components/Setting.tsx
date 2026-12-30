import { useEffect, useState, type ReactNode } from "react";
import { Slider } from "./Slider";

export function Row({ label, help, children }: { label: string; help?: ReactNode; children: ReactNode }) {
  return (
    <div className="row setting">
      <div className="grow">
        <div className="label">{label}</div>
        {help && <div className="help">{help}</div>}
      </div>
      {children}
    </div>
  );
}

/** A segmented choice; the liquid lens glides across it. */
export function Choice<T extends string | number>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="seg">
      {options.map(([v, label]) => (
        <button key={String(v)} className={v === value ? "on" : ""} onClick={() => onChange(v)}>{label}</button>
      ))}
    </div>
  );
}

export function Range({ value, onChange, format }: { value: number; onChange: (v: number) => void; format: (v: number) => string }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  return (
    <div className="range">
      <Slider label="value" value={v} onInput={(x) => (setV(x), onChange(x))} onCommit={(x) => (setV(x), onChange(x))} />
      <span className="range-val">{format(v)}</span>
    </div>
  );
}

export const pct = (v: number) => `${Math.round(v * 100)}%`;
