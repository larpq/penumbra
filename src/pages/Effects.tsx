import { useRef, useState } from "react";
import { BAND_LABELS, BANDS, apo, checkApo, custom, deletePreset, fx, openExternal, PRESETS, removeFromApo, savePreset, tweak, usePreset } from "../effects";
import { Slider } from "../components/Slider";
import { toast } from "../toast";
import { Icon, Spinner, Toggle } from "../ui";
import { errText } from "../api";

const APO_URL = "https://sourceforge.net/projects/equalizerapo/";

export function Effects() {
  const f = fx.use((x) => x);
  const st = apo.use((x) => x.status);
  const active = apo.use((x) => x.active);
  const err = apo.use((x) => x.error);
  const list = custom.use((x) => x.list);
  const [naming, setNaming] = useState<string | null>(null);

  const ready = !!st?.installed && st.writable;

  return (
    <>
      {!st ? (
        <div className="panel fx-setup"><Spinner /></div>
      ) : !st.supported ? (
        <div className="panel fx-setup">
          <div className="label">effects use equalizer apo, which is windows-only</div>
          <p className="help">on macos, eqmac does the same job system-wide; on linux, easyeffects. penumbra can't drive those yet.</p>
        </div>
      ) : !st.installed ? (
        <div className="panel fx-setup">
          <div className="label">one-time setup: install equalizer apo</div>
          <p className="help">a free, open-source audio engine that adds effects at the sound-driver level. spotify keeps playing the music (so plays still count on spotify and last.fm), and penumbra tells equalizer apo what to do.</p>
          <ol className="help steps">
            <li>download and run the installer.</li>
            <li>in the configurator window that opens, tick the speakers or headphones you listen on, then restart windows if it asks.</li>
            <li>come back here and press check again.</li>
          </ol>
          <div className="flex mt">
            <button className="btn primary" onClick={() => openExternal(APO_URL)}><Icon name="out" size={14} /> get equalizer apo</button>
            <button className="btn" onClick={checkApo}><Icon name="refresh" size={14} /> check again</button>
          </div>
        </div>
      ) : !st.writable ? (
        <div className="panel fx-setup">
          <div className="label bad">penumbra can't write to equalizer apo's config folder</div>
          <p className="help">{st.config_dir}: {st.error}. give your windows user write access to that folder (properties → security), or run penumbra once as administrator.</p>
          <button className="btn mt" onClick={checkApo}><Icon name="refresh" size={14} /> check again</button>
        </div>
      ) : null}

      {ready && (
        <>
          <div className="panel rows">
            <div className="row setting">
              <div className="grow">
                <div className="label">effects</div>
                <div className="help">
                  {f.on ? (active ? <><span className="dot good" /> on, through equalizer apo</> : <><span className="dot" /> waiting: plays when penumbra is playing</>) : "off"}
                  {err && <span className="err"> · {err}</span>}
                </div>
              </div>
              <Toggle on={f.on} onChange={(v) => fx.set({ on: v })} />
            </div>
            <div className="row setting">
              <div className="grow">
                <div className="label">only while penumbra plays</div>
                <div className="help">equalizer apo works on the whole output device. with this on, effects switch off when you pause, play on another device, or quit, so other apps sound normal.</div>
              </div>
              <Toggle on={f.only_playing} onChange={(v) => fx.set({ only_playing: v })} />
            </div>
          </div>

          <h2>presets</h2>
          <div className="chips fx-presets">
            {PRESETS.map(([name, shape]) => (
              <button key={name} className={"chip" + (f.preset === name ? " on" : "")} onClick={() => usePreset(name, shape)}>{name}</button>
            ))}
            {list.map(([name, shape]) => (
              <span key={"c-" + name} className={"chip custom" + (f.preset === name ? " on" : "")} onClick={() => usePreset(name, shape)} role="button">
                {name}
                <button className="chip-x" aria-label={`delete ${name}`} onClick={(e) => { e.stopPropagation(); deletePreset(name); }}><Icon name="x" size={10} /></button>
              </span>
            ))}
            {naming === null ? (
              <button className="chip add" onClick={() => setNaming("")}><Icon name="plus" size={12} /> save current</button>
            ) : (
              <input className="input chip-input" autoFocus placeholder="preset name" value={naming}
                onChange={(e) => setNaming(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") { savePreset(naming); setNaming(null); toast("preset saved", "good"); }
                  if (e.key === "Escape") setNaming(null);
                }}
                onBlur={() => setNaming(null)} />
            )}
          </div>

          <h2>equalizer</h2>
          <div className={"panel eq" + (f.on ? "" : " dim")}>
            <div className="eq-bands">
              <Curve bands={f.bands} />
              {BANDS.map((_, i) => (
                <Band key={i} label={BAND_LABELS[i]} value={f.bands[i]}
                  onChange={(v) => { const bands = [...fx.get().bands]; bands[i] = v; tweak({ bands }); }} />
              ))}
            </div>
            <div className="eq-foot">
              <span className="muted small">drag a band; double-click resets it</span>
              <button className="btn sm ghost" onClick={() => tweak({ bands: BANDS.map(() => 0) })}>reset eq</button>
            </div>
          </div>

          <h2>effects</h2>
          <div className="panel rows">
            <Knob label="bass boost" help="a low shelf under 100 hz." value={f.bass / 12} format={() => `+${f.bass.toFixed(1)} db`} onChange={(v) => tweak({ bass: Math.round(v * 24) / 2 })} />
            <Knob label="reverb" help="how much room you hear." value={f.reverb} format={() => `${Math.round(f.reverb * 100)}%`} onChange={(v) => tweak({ reverb: Math.round(v * 100) / 100 })} />
            <Knob label="room size" help="from a small room to a large hall." value={f.room} format={() => (f.room < 0.35 ? "room" : f.room < 0.7 ? "studio" : "hall")} onChange={(v) => tweak({ room: Math.round(v * 100) / 100 })} />
            <Knob label="stereo width" help="narrower toward mono, or wider than the mix." value={f.width / 2} format={() => `${Math.round(f.width * 100)}%`} onChange={(v) => tweak({ width: Math.round(v * 40) / 20 })} />
            <Knob label="preamp" help="extra headroom. lower it if loud songs crackle." value={(f.preamp + 12) / 12} format={() => `${f.preamp.toFixed(1)} db`} onChange={(v) => tweak({ preamp: Math.round((v * 12 - 12) * 2) / 2 })} />
            <div className="row setting">
              <div className="grow">
                <div className="label">clipping protection</div>
                <div className="help">lowers the level by as much as the effects boost, so boosts never distort.</div>
              </div>
              <Toggle on={f.auto_preamp} onChange={(v) => fx.set({ auto_preamp: v })} />
            </div>
          </div>

          <h2>about</h2>
          <div className="panel rows">
            <div className="row setting">
              <div className="grow">
                <div className="label">equalizer apo</div>
                <div className="help">found at {st?.config_dir}. penumbra writes penumbra.txt there and includes it from config.txt; your other equalizer apo settings stay as they are.</div>
              </div>
              <button className="btn sm danger" onClick={() => removeFromApo().then(() => toast("removed from equalizer apo", "good"), (e) => toast(errText(e), "bad"))}>remove</button>
            </div>
          </div>
          <p className="muted small mt">speed and pitch (like slowed + reverb) aren't possible: spotify controls the playback rate.</p>
        </>
      )}
    </>
  );
}

function Knob({ label, help, value, format, onChange }: { label: string; help: string; value: number; format: () => string; onChange: (v: number) => void }) {
  return (
    <div className="row setting">
      <div className="grow">
        <div className="label">{label}</div>
        <div className="help">{help}</div>
      </div>
      <div className="range">
        <Slider label={label} value={value} onInput={onChange} onCommit={onChange} />
        <span className="range-val wide">{format()}</span>
      </div>
    </div>
  );
}

const MAX = 12;
/** A vertical band fader, -12..+12 dB. */
function Band({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const drag = useRef<DOMRect | null>(null); // measured once, so shaking visuals can't push the band around
  const at = (e: React.PointerEvent) => {
    const r = drag.current!;
    const v = (0.5 - (e.clientY - r.top) / r.height) * 2 * MAX;
    return Math.round(Math.max(-MAX, Math.min(MAX, v)) * 2) / 2;
  };
  return (
    <div className="band">
      <span className="band-val">{value > 0 ? "+" : ""}{value}</span>
      <div ref={ref} className={"band-track" + (value !== 0 ? " set" : "")} style={{ ["--g" as string]: value / MAX }}
        onPointerDown={(e) => { (e.target as Element).setPointerCapture(e.pointerId); drag.current = ref.current!.getBoundingClientRect(); onChange(at(e)); }}
        onPointerMove={(e) => drag.current && onChange(at(e))}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
        onDoubleClick={() => onChange(0)}
        role="slider" aria-label={`${label} hz`} aria-valuemin={-MAX} aria-valuemax={MAX} aria-valuenow={value} tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === "ArrowUp") { e.preventDefault(); e.stopPropagation(); onChange(Math.min(MAX, value + 0.5)); }
          if (e.key === "ArrowDown") { e.preventDefault(); e.stopPropagation(); onChange(Math.max(-MAX, value - 0.5)); }
        }}>
        <i className="band-fill" />
        <span className="band-knob" />
      </div>
      <span className="band-hz">{label}</span>
    </div>
  );
}

/**
 * The eq curve, drawn in the faders' own coordinates so it passes exactly
 * through every knob: column i is centred at (i + .5) / 10 of the width, and a
 * knob sits at 100 - g/12 * 90 in the 200px track. Between knobs it's a
 * monotone cubic, so it stays smooth without overshooting past a knob.
 */
function Curve({ bands }: { bands: number[] }) {
  const W = 1000, H = 200, n = bands.length;
  const y = (db: number) => H / 2 - (db / MAX) * (H / 2 - 10);
  const xs = bands.map((_, i) => ((i + 0.5) / n) * W);
  const ys = bands.map(y);
  // Fritsch-Carlson tangents.
  const d = xs.slice(1).map((x, i) => (ys[i + 1] - ys[i]) / (x - xs[i]));
  const m = ys.map((_, i) => {
    if (i === 0) return d[0];
    if (i === n - 1) return d[n - 2];
    if (d[i - 1] * d[i] <= 0) return 0;
    return (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i]);
  });
  const f = (v: number) => v.toFixed(1);
  let line = `M0 ${f(ys[0])} L${f(xs[0])} ${f(ys[0])}`;
  for (let i = 0; i < n - 1; i++) {
    const h = (xs[i + 1] - xs[i]) / 3;
    line += ` C${f(xs[i] + h)} ${f(ys[i] + m[i] * h)} ${f(xs[i + 1] - h)} ${f(ys[i + 1] - m[i + 1] * h)} ${f(xs[i + 1])} ${f(ys[i + 1])}`;
  }
  line += ` L${W} ${f(ys[n - 1])}`;
  return (
    <svg className="eq-curve" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden>
      <defs>
        <linearGradient id="eqFill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" className="eq-stop-a" />
          <stop offset="1" className="eq-stop-b" />
        </linearGradient>
      </defs>
      <line x1="0" x2={W} y1={H / 2} y2={H / 2} className="eq-zero" />
      <path d={`${line} L${W} ${H} L0 ${H} Z`} fill="url(#eqFill)" />
      <path d={line} className="eq-line" />
    </svg>
  );
}
