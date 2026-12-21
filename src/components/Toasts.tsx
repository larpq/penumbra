import { toasts } from "../toast";

export function Toasts() {
  const list = toasts.use((s) => s.list);
  return (
    <div className="toasts">
      {list.map((t) => (
        <div key={t.id} className={"toast " + t.kind}>
          <span className="dot" />
          {t.msg}
        </div>
      ))}
    </div>
  );
}
