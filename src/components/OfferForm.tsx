"use client";
import { useEffect, useRef, useState } from "react";
import { FLAG_REASONS, keysOf } from "@/lib/catalog";
import { api, KEYS, load, measure, save, uuid, type ApiError } from "@/lib/client";

export function OfferForm({ code, name: who }: { code: string; name: string }) {
  const [v, setV] = useState({ name: "", phone: "", message: "" });
  const [state, setState] = useState<"loading" | "idle" | "busy" | "sent">("loading");
  const [error, setError] = useState<ApiError | null>(null);
  const key = useRef("");
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { key.current = uuid(); setV((o) => ({ ...o, ...load(KEYS.me, {}) })); setState("idle"); }, []);
  async function send(e: React.FormEvent) {
    e.preventDefault(); setState("busy"); setError(null);
    try {
      await api(`/api/ayudas/${code}/ofrecer`, { ...v, clientKey: key.current });
      save(KEYS.me, { name: v.name, phone: v.phone }); measure("offer_sent"); setState("sent");
    } catch (x) { setError(x as ApiError); setState("idle"); }
  }
  if (state === "sent") return <p role="status" className="note note--ok"><strong>Gracias.</strong> {who} ya puede ver tu número y decidirá si te llama.</p>;
  const field = (k: "name" | "phone", label: string, type: string, auto: string) => (
    <div className="field"><label htmlFor={`o-${k}`}>{label}</label><input id={`o-${k}`} type={type} autoComplete={auto} required value={v[k]} aria-invalid={!!error?.fields?.[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} />{error?.fields?.[k] && <p className="error">{error.fields[k]}</p>}</div>
  );
  return (
    <form className="note note--side stack" onSubmit={send} noValidate>
      <div className="stack-s"><h2>Quiero ayudar</h2><p>Deja tu número. Solo lo verá {who}, y te llamará si le sirve.</p></div>
      {error && <p role="alert" className="error">{error.message}</p>}
      <fieldset className="stack" disabled={state !== "idle"}>
      {field("name", "Tu nombre", "text", "name")}{field("phone", "Tu celular", "tel", "tel")}
      <div className="field"><label htmlFor="o-m">¿Qué puedes dar? <span className="hint">(opcional)</span></label><textarea id="o-m" maxLength={300} value={v.message} onChange={(e) => setV({ ...v, message: e.target.value })} /></div>
      <button className="btn btn--main">{state === "busy" ? "Enviando…" : "Ofrecer ayuda"}</button>
      </fieldset>
    </form>
  );
}
export function FlagForm({ code }: { code: string }) {
  const [done, setDone] = useState("");
  return (
    <details><summary>Reportar un problema</summary>
      {done ? <p role="status">{done}</p> : <div className="row">{keysOf(FLAG_REASONS).map((r) => <button key={r} className="btn" onClick={() => api(`/api/ayudas/${code}/reportar`, { reason: r }).then(() => setDone("Gracias. Lo revisará la administración."), (e: ApiError) => setDone(e.message))}>{FLAG_REASONS[r]}</button>)}</div>}
    </details>
  );
}
