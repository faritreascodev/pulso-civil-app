"use client";
import { useActionState } from "react";
import { changeRequest } from "@/app/actions";
export type ActionButton = { action: string; label: string; style?: "main" | "red" };
export function StaffActions({ id, buttons, note }: { id: string; buttons: ActionButton[]; note?: boolean }) {
  const [s, go, busy] = useActionState(changeRequest, {});
  return (
    <form action={go} className={buttons.length || s.message ? "note stack-s" : undefined}>
      <input type="hidden" name="id" value={id} />
      {note && buttons.length > 0 && <div className="field"><label htmlFor="note">Nota interna <span className="hint">(opcional)</span></label><input id="note" name="note" type="text" maxLength={300} /></div>}
      <div className="row">{buttons.map((b) => <button key={b.action} name="action" value={b.action} disabled={busy} className={`btn${b.style ? ` btn--${b.style}` : ""}`}>{b.label}</button>)}</div>
      {s.message && <p role={s.ok ? "status" : "alert"} className={s.ok ? undefined : "error"}>{s.message}</p>}
    </form>
  );
}
