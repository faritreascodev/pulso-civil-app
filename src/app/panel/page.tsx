import type { Metadata } from "next";
import Link from "next/link";
import { AutoSubmit } from "@/components/Client";
import { PushButton } from "@/components/PushButton";
import { Needs, people, Tag } from "@/components/RequestCard";
import { NEEDS, type Need, type Status, type Urgency } from "@/lib/catalog";
import { sql } from "@/lib/db";
import { requireStaff } from "@/lib/session";
import { ago } from "@/lib/text";

export const metadata: Metadata = { title: "Panel" };
type Row = { id: string; needs: Need[]; urgency: Urgency; people: number; details: string; status: Status; created_at: Date; place: string; canton: string; institution: string | null; offers: number; photos: number; flags: number; hidden: boolean };
const VIEWS = { zona: "En mi zona", mias: "A nuestro cargo", todas: "Todas", cerradas: "Cerradas" } as const;

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const u = await requireStaff();
  const q = await searchParams;
  const admin = u.role === "admin";
  const view = q.ver && q.ver in VIEWS ? (q.ver as keyof typeof VIEWS) : admin ? "todas" : "zona";
  const canton = Number(q.canton) >= 1 && Number(q.canton) <= 7 ? Math.trunc(Number(q.canton)) : null;
  const need = q.ayuda && q.ayuda in NEEDS ? (q.ayuda as Need) : null;
  const [rows, cantons] = await Promise.all([
    sql<Row[]>`
      select r.id, r.needs, r.urgency, r.people, r.details, r.status, r.created_at, r.hidden, coalesce(l.name, '') as place, c.name as canton, i.name as institution,
        (select count(*)::int from offers o where o.request_id = r.id) as offers, (select count(*)::int from request_photos p where p.request_id = r.id) as photos,
        (select count(*)::int from flags f where f.request_id = r.id) as flags
      from requests r join cantons c on c.id = r.canton_id left join places l on l.id = r.place_id left join institutions i on i.id = r.institution_id
        left join institutions me on me.id = ${u.institution_id}
      where ${view === "cerradas" ? sql`r.status in ('resuelta', 'cancelada', 'vencida')` : view === "mias" ? sql`r.institution_id = ${u.institution_id} and r.status = 'en_camino'` : sql`r.status in ('abierta', 'en_camino')`}
        ${view === "zona" ? sql`and r.status = 'abierta' and (cardinality(me.cantons) = 0 or r.canton_id = any(me.cantons)) and (cardinality(me.needs) = 0 or r.needs && me.needs)` : sql``}
        ${canton ? sql`and r.canton_id = ${canton}` : sql``} ${need ? sql`and r.needs @> ${[need]}` : sql``} ${admin ? sql`` : sql`and not r.hidden`}
      order by ${view === "cerradas" ? sql`r.closed_at desc` : sql`(r.status = 'abierta') desc, array_position(array['hoy', 'semana', 'puede_esperar'], r.urgency), r.created_at`} limit 100`,
    sql<{ id: number; name: string }[]>`select id, name from cantons order by name`,
  ]);
  return (
    <div className="stack">
      <h1>Ayudas</h1>
      <PushButton audience="staff" label="Recibir avisos en este equipo" done="Listo. Los pedidos de tu zona llegarán a este equipo." />
      <form className="filters" data-auto="1"><AutoSubmit />
        <label>Ver<select name="ver" defaultValue={view}>{Object.entries(VIEWS).filter(([k]) => !admin || (k !== "zona" && k !== "mias")).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <label>Cantón<select name="canton" defaultValue={canton ?? ""}><option value="">Todos</option>{cantons.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
        <label>Ayuda<select name="ayuda" defaultValue={need ?? ""}><option value="">Todas</option>{Object.entries(NEEDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <noscript><button className="btn">Filtrar</button></noscript></form>
      {rows.length ? <ul className="board">{rows.map((r) => <li key={r.id} className="item"><h2><Link href={`/panel/${r.id}`}>{r.place || r.canton}</Link></h2><Needs needs={r.needs} />{r.details && <p className="item__text">{r.details}</p>}
        <p className="meta"><Tag r={r} /><span>{people(r.people)}</span><span>{r.canton}</span><span>{ago(r.created_at)}</span>{r.institution && <span>{r.institution}</span>}{r.offers > 0 && <span>{r.offers} ofertas</span>}{r.photos > 0 && <span>{r.photos} fotos</span>}{r.hidden && <strong>Oculta</strong>}{r.flags > 0 && admin && <strong className="error">{r.flags} reportes</strong>}</p></li>)}</ul>
        : <div className="empty"><p>{view === "mias" ? "Tu institución no tiene ayudas a cargo." : "No hay ayudas en esta vista."}</p>{view !== "todas" && <Link className="btn" href="/panel?ver=todas">Ver todas</Link>}</div>}
      {rows.length === 100 && <p className="soft">Se muestran las primeras 100. Usa los filtros para ver otras.</p>}
    </div>
  );
}
