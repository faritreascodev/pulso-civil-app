import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { Needs, people, Tag } from "@/components/RequestCard";
import { StaffActions, type ActionButton } from "@/components/StaffActions";
import { FLAG_REASONS, GROUPS, type FlagReason } from "@/lib/catalog";
import { sql } from "@/lib/db";
import { addEvent, fullRequest } from "@/lib/requests";
import { requireStaff } from "@/lib/session";
import { ago, dateTime, showPhone } from "@/lib/text";

export const metadata: Metadata = { title: "Detalle de ayuda" };
const EVENTS: Record<string, string> = {
  publicada: "Publicada", oferta: "Alguien se ofreció", tomar: "Se hizo cargo", soltar: "Dejó de atenderla", resolver: "La marcó resuelta", cancelar: "La canceló", ocultar: "La ocultó",
  mostrar: "La volvió a mostrar", fotos: "Cambió la visibilidad de las fotos", consulta: "Vio los datos de contacto", vencida: "Venció sin movimiento", dueno_resuelta: "Confirmó que recibió la ayuda", dueno_cancelada: "Avisó que ya no la necesita", dueno_abierta: "La volvió a publicar",
};
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const u = await requireStaff();
  const id = z.uuid().safeParse((await params).id);
  const r = id.success ? await fullRequest({ id: id.data }) : null;
  const admin = u.role === "admin";
  if (!r || (r.hidden && !admin)) notFound();
  // Cada apertura de datos personales deja rastro, una vez cada 10 minutos por persona.
  await sql.begin(async (tx) => {
    const [seen] = await tx`select 1 from request_events where request_id = ${r.id} and kind = 'consulta' and user_id = ${u.id} and at > now() - interval '10 minutes'`;
    if (!seen) await addEvent(tx, r.id, "consulta", u.institution ?? "Administración", u);
  });
  const mine = r.institution_id !== null && r.institution_id === u.institution_id;
  const [events, offers, flags] = await Promise.all([
    sql`select e.id, e.kind, e.actor, e.note, e.at, us.name from request_events e left join users us on us.id = e.user_id where e.request_id = ${r.id} order by e.at desc limit 60`,
    admin || mine ? sql`select id, name, phone, message, created_at from offers where request_id = ${r.id} order by created_at desc` : [],
    admin ? sql<{ reason: FlagReason; n: number }[]>`select reason, count(*)::int as n from flags where request_id = ${r.id} group by reason` : [],
  ]);
  const open = r.status === "abierta" || r.status === "en_camino";
  const buttons: ActionButton[] = [];
  if (!admin && r.status === "abierta") buttons.push({ action: "tomar", label: "Hacernos cargo", style: "main" });
  if (open && (mine || admin)) buttons.push({ action: "resolver", label: "Marcar resuelta", style: mine ? "main" : undefined });
  if (r.status === "en_camino" && (mine || admin)) buttons.push({ action: "soltar", label: "Soltar" });
  if (open && (mine || admin)) buttons.push({ action: "cancelar", label: "Cancelar", style: "red" });
  const side: ActionButton[] = admin ? [r.hidden ? { action: "mostrar", label: "Volver a mostrar" } : { action: "ocultar", label: "Ocultar al público", style: "red" }] : [];
  return (
    <div className="split stack">
      <article className="stack">
        <p><Link href="/panel">Volver a las ayudas</Link></p>
        <h1>{r.place || r.canton}</h1>
        <p className="meta"><Tag r={r} /><span>{ago(r.created_at)}</span><span>Código {r.code}</span>{r.hidden && <strong>Oculta al público</strong>}</p>
        <Needs needs={r.needs} />
        {r.details && <p>{r.details}</p>}
        {flags.length > 0 && <p className="note note--warn">Reportada: {flags.map((f) => `${FLAG_REASONS[f.reason]} (${f.n})`).join(", ")}</p>}
        {r.phone ? <div className="note stack-s"><p><strong>{r.name}</strong>, {showPhone(r.phone)}</p><p className="row"><a className="btn" href={`tel:+${r.phone}`}>Llamar</a><a className="btn" href={`https://wa.me/${r.phone}`} target="_blank" rel="noreferrer">WhatsApp</a></p></div> : <p className="note">Los datos de contacto ya se borraron.</p>}
        <dl className="facts">
          <div><dt>Para</dt><dd>{people(r.people)}</dd></div>
          {r.groups.length > 0 && <div><dt>Incluye</dt><dd>{r.groups.map((g) => GROUPS[g]).join(", ")}</dd></div>}
          <div><dt>Lugar</dt><dd>{[r.place, r.parish, r.canton].filter((x, i, a) => x && a.indexOf(x) === i).join(", ")}</dd></div>
          {r.reference && <div><dt>Referencia</dt><dd>{r.reference}</dd></div>}
          {r.lat !== null && <div><dt>Ubicación</dt><dd><a href={`https://www.google.com/maps/search/?api=1&query=${r.lat},${r.lng}`} target="_blank" rel="noreferrer">Abrir en Google Maps</a><br /><small>{r.accuracy !== null ? `Del teléfono, unos ${r.accuracy} m de margen` : "Centro aproximado del barrio"}</small></dd></div>}
          {r.institution && <div><dt>A cargo</dt><dd>{r.institution}</dd></div>}
        </dl>
        {r.photos.length > 0 && <section className="stack-s"><h2>Fotos</h2><ul className="shots">{r.photos.map((p, i) => <li key={p}><a href={`/api/foto/${p}`} target="_blank"><img src={`/api/foto/${p}?m`} alt={`Foto ${i + 1}, abrir grande`} /></a></li>)}</ul><p className="hint">{r.photos_ok ? "El público ve la primera foto." : "Solo la ven instituciones. Revisa que no muestre caras ni documentos antes de publicarla."}</p><StaffActions id={r.id} buttons={[{ action: "fotos", label: r.photos_ok ? "Dejar de mostrar" : "Mostrar al público" }]} /></section>}
      </article>
      <div className="stack-l">
        {(buttons.length > 0 || side.length > 0) && <section className="note"><StaffActions id={r.id} buttons={[...buttons, ...side]} note={open} /></section>}
        {offers.length > 0 && <section className="stack-s"><h2>Personas que se ofrecieron</h2><ul className="timeline">{offers.map((o) => <li key={o.id}><time>{dateTime(o.created_at)}</time><div><strong>{o.name}</strong>, <a href={`tel:+${o.phone}`}>{showPhone(o.phone)}</a>{o.message && <p>{o.message}</p>}</div></li>)}</ul></section>}
        <section className="stack-s"><h2>Historial</h2><ul className="timeline">{events.map((e) => <li key={e.id}><time>{dateTime(e.at)}</time><div>{EVENTS[e.kind] ?? e.kind}<br /><small>{e.actor}{e.name && `, ${e.name}`}</small>{e.note && <p>{e.note}</p>}</div></li>)}</ul></section>
      </div>
    </div>
  );
}
