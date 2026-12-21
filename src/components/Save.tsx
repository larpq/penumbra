import { useEffect, useState } from "react";
import { api, bust, errText } from "../api";
import { toast } from "../toast";
import { Icon } from "../ui";

/** Heart that saves any uri (track, album, playlist, artist) to the library. */
export function Save({ uri, what = "your library", big }: { uri: string; what?: string; big?: boolean }) {
  const [saved, setSaved] = useState<boolean | null>(null);
  useEffect(() => {
    let live = true;
    setSaved(null);
    api<boolean[]>(`/me/library/contains?uris=${encodeURIComponent(uri)}`)
      .then((r) => live && setSaved(Array.isArray(r) ? !!r[0] : null))
      .catch(() => live && setSaved(null));
    return () => {
      live = false;
    };
  }, [uri]);
  if (saved === null) return null;
  const flip = async () => {
    const want = !saved;
    setSaved(want);
    try {
      await api(`/me/library?uris=${encodeURIComponent(uri)}`, { method: want ? "PUT" : "DELETE" });
      bust("/me/");
      toast(want ? `added to ${what}` : `removed from ${what}`, "good");
    } catch (e) {
      setSaved(!want);
      toast(errText(e), "bad");
    }
  };
  return (
    <button className={(big ? "btn" : "icon-btn") + " like" + (saved ? " on" : "")} onClick={flip} aria-label={saved ? `remove from ${what}` : `save to ${what}`}>
      <Icon name={saved ? "heartFill" : "heart"} size={18} />
    </button>
  );
}
