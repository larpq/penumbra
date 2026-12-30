import { dismiss, toasts } from "../toast";
import { Icon } from "../ui";

export function Toasts() {
  const list = toasts.use((s) => s.list);
  return (
    <div className="toasts">
      {list.map((t) => (
        <div key={t.id} className={"toast " + t.kind}>
          <span className="dot" />
          <span className="grow">{t.msg}</span>
          {t.action && (
            <>
              <button className="btn sm primary" onClick={() => (dismiss(t.id), t.action!.run())}>{t.action.label}</button>
              <button className="toast-x" onClick={() => dismiss(t.id)} aria-label="close"><Icon name="x" size={12} /></button>
            </>
          )}
        </div>
      ))}
    </div>
  );
}
