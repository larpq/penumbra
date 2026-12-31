import { useState } from "react";
import { errText } from "../api";
import { auth, login, REDIRECT_URI } from "../auth";
import { toast } from "../toast";
import { Icon, Spinner } from "../ui";

export function Connect() {
  const [cid, setCid] = useState(auth.get().clientId);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const go = async () => {
    setBusy(true);
    setErr(null);
    try {
      await login(cid);
    } catch (e) {
      const m = errText(e);
      if (m !== "cancelled") setErr(m);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="connect">
      <div className="connect-card glass">
        <div className="brand-mark big" />
        <h1>penumbra</h1>
        <p className="sub">a quiet, fast spotify client. sign in with your own spotify developer app.</p>

        <label className="field">
          <span>client id</span>
          <input className="input" value={cid} spellCheck={false} placeholder="32 characters from the developer dashboard"
            onChange={(e) => setCid(e.target.value)} onKeyDown={(e) => e.key === "Enter" && go()} />
        </label>

        <div className="field">
          <span>redirect uri, add it to your app exactly like this</span>
          <div className="copy-row">
            <code>{REDIRECT_URI}</code>
            <button className="icon-btn" aria-label="copy redirect uri"
              onClick={() => navigator.clipboard.writeText(REDIRECT_URI).then(() => toast("copied", "good"))}>
              <Icon name="copy" size={15} />
            </button>
          </div>
        </div>

        <button className="btn primary lg" onClick={go} disabled={busy || !cid.trim()}>
          {busy ? <><Spinner /> waiting for your browser…</> : "sign in with spotify"}
        </button>
        {busy && <p className="muted small">finish signing in in the browser window that just opened.</p>}
        {err && <p className="err">{err}</p>}
        <p className="muted small">playback needs spotify premium. penumbra only talks to spotify's official web api and web playback sdk.</p>

        <div className="or"><span>or</span></div>
        <button className="btn lg" onClick={() => auth.set({ guest: true })}><Icon name="folder" size={16} /> use without login</button>
        <p className="muted small">only plays the music files on this computer. you can sign in later in settings.</p>
      </div>
    </div>
  );
}
