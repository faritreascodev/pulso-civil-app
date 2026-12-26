"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { NEEDS, STATUS, type Need, type Status } from "@/lib/catalog";
import { api, KEYS, load, measure, type ApiError, type Mine } from "@/lib/client";
import { ago } from "@/lib/text";
import { PushButton } from "./PushButton";

type Item = { token: string; code: string; needs: Need[]; place: string; canton: string; status: Status; createdAt: string; institution: string | null; photos: number; offers: { name: string; phone: string; shown: string; message: string; at: string }[] };

export function MyRequests() {
  const [items, setItems] = useState<Item[] | null>(null);
  const [problem, setProblem] = useState("");
  const refresh = useCallback(async () => {
    const tokens = load<Mine[]>(KEYS.mine, []).map((m) => m.token).slice(0, 20);
    try { setItems(tokens.length ? (await api<{ items: Item[] }>("/api/mis-ayudas", { tokens })).items : []); setProblem(""); }
    catch (e) { setProblem((e as ApiError).message); }
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refresh();
    const t = setInterval(() => { if (!document.hidden) void refresh(); }, 20_000);
    return () => clearInterval(t);
  }, [refresh]);
  async function act(token: string, action: "resuelta" | "cancelada" | "abierta") {
    try { await api("/api/mis-ayudas/accion", { token, action }); await refresh(); } catch (e) { setProblem((e as ApiError).message); }
  }
  return (
    <div className="stack-l">
      {problem && <p role="alert" className="note note--bad">{problem}</p>}
      {items === null && !problem && <p>Cargando…</p>}
      {items?.length === 0 && <div className="empty"><p>No hay ayudas publicadas desde este teléfono.</p><Link className="btn btn--main" href="/pedir">Pedir ayuda</Link></div>}
      {items?.map((i) => {
        const open = i.status === "abierta" || i.status === "en_camino";
        return (
          <article key={i.code} className="stack">
            <div className="stack-s"><h2>{i.needs.map((n) => NEEDS[n]).join(", ")}</h2><p className="meta"><span className={`tag tag--${i.status}`}>{STATUS[i.status]}</span><span>{i.place}, {i.canton}</span><span>{ago(new Date(i.createdAt))}</span><span>{i.code}</span></p></div>
            {i.status === "en_camino" && <p className="note note--ok"><strong>{i.institution}</strong> se hizo cargo y tiene tu celular.</p>}
            {i.offers.length > 0 ? <section className="stack-s"><h3>Quieren ayudarte</h3>
              <ul className="board" style={{ gridTemplateColumns: "minmax(0,1fr)" }}>{i.offers.map((o) => <li key={o.at + o.phone} className="item" style={{ gridTemplateColumns: "minmax(0,1fr)" }}><p><strong>{o.name}</strong> <small>{ago(new Date(o.at))}</small></p>{o.message && <p>{o.message}</p>}<p className="row"><a className="btn" href={`tel:+${o.phone}`}>Llamar al {o.shown}</a><a className="btn" href={`https://wa.me/${o.phone}`} target="_blank" rel="noreferrer" onClick={() => measure("whatsapp_open")}>WhatsApp</a></p></li>)}</ul>
              <p className="hint">Son personas particulares, sin verificar. Acuerda la entrega en un lugar visible y no envíes dinero.</p></section>
              : open && i.status === "abierta" && <p className="soft">Todavía nadie respondió.</p>}
            {open && <PushButton audience="request" token={i.token} label="Avisarme cuando respondan" done="Listo. Te avisaremos en este teléfono." />}
            <p className="row">{open ? <><button className="btn btn--main" onClick={() => act(i.token, "resuelta")}>Ya recibí la ayuda</button><button className="btn" onClick={() => act(i.token, "cancelada")}>Ya no la necesito</button></> : <button className="btn" onClick={() => act(i.token, "abierta")}>Volver a publicarla</button>}<Link href={`/ayuda/${i.code}`}>Ver publicación</Link></p>
          </article>
        );
      })}
    </div>
  );
}
