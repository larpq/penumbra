import { useEffect, useState } from "react";
import { closeDialog, openDialog } from "../components/Dialog";
import { toast } from "../toast";
import { Icon } from "../ui";
import { Collage } from "./Cover";
import { addTo, loadMixes, mixes, newMix } from "./mixes";

/** Asks for a name; `done` gets it. */
export function NameIt({ title, is = "", button, done }: { title: string; is?: string; button: string; done: (name: string) => void }) {
  const [name, setName] = useState(is);
  const ok = () => {
    if (!name.trim()) return;
    closeDialog();
    done(name.trim());
  };
  return (
    <>
      <b>{title}</b>
      <input className="input" autoFocus value={name} maxLength={120} placeholder="name" spellCheck={false} onFocus={(e) => e.target.select()} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && ok()} />
      <div className="flex modal-foot">
        <button className="btn sm" onClick={closeDialog}>cancel</button>
        <button className="btn sm primary" disabled={!name.trim()} onClick={ok}>{button}</button>
      </div>
    </>
  );
}

/** Asks which playlist, and adds. */
export function addToMix(songs: string[]) {
  if (!songs.length) return toast("there are no songs in there", "info");
  openDialog(<Adder songs={songs} />);
}

function Adder({ songs }: { songs: string[] }) {
  const all = mixes.use((s) => s.all);
  const [name, setName] = useState("");
  useEffect(() => void (all ?? loadMixes()), []); // eslint-disable-line react-hooks/exhaustive-deps
  const many = songs.length === 1 ? "a song" : `${songs.length.toLocaleString("en")} songs`;
  const create = async () => {
    if (!name.trim()) return;
    closeDialog();
    if (await newMix(name.trim(), [...new Set(songs)])) toast(`"${name.trim()}" has ${many} now`, "good");
  };
  return (
    <>
      <b>add {many} to</b>
      {!!all?.length && (
        <div className="mix-list">
          {all.map((m) => (
            <button key={m.id} className="menu-item" onClick={() => (closeDialog(), addTo(m, songs))}>
              <div className="track-cover"><Collage paths={m.first.slice(0, 1)} /></div>
              <span className="grow">{m.name}</span>
              <span className="muted small">{m.count.toLocaleString("en")}</span>
            </button>
          ))}
        </div>
      )}
      <div className="flex">
        <input className="input" autoFocus value={name} maxLength={120} placeholder="a new playlist" spellCheck={false} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && create()} />
        <button className="btn primary" disabled={!name.trim()} onClick={create}><Icon name="plus" size={14} /> create</button>
      </div>
    </>
  );
}
