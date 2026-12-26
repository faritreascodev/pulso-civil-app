import type { Metadata } from "next";
import { reviewInstitution, reviewPlace } from "@/app/actions";
import { KINDS, type InstitutionKind } from "@/lib/catalog";
import { sql } from "@/lib/db";
import { requireAdmin } from "@/lib/session";
import { ago, showPhone } from "@/lib/text";
export const metadata: Metadata = { title: "Administración" };
const LABEL = { pending: "Por revisar", approved: "Con acceso", suspended: "Suspendida" } as const;
export default async function Page() {
  await requireAdmin();
  const [list, places] = await Promise.all([
    sql<{ id: string; name: string; kind: InstitutionKind; contact_name: string; phone: string; email: string; about: string; status: keyof typeof LABEL; created_at: Date }[]>`
      select id, name, kind, contact_name, phone, email, about, status, created_at from institutions order by array_position(array['pending', 'approved', 'suspended'], status), created_at desc limit 200`,
    sql<{ id: number; name: string; canton: string; n: number }[]>`select l.id, l.name, c.name as canton, count(r.id)::int as n from places l join cantons c on c.id = l.canton_id left join requests r on r.place_id = l.id
      where not l.approved and l.source = 'Comunidad' group by l.id, c.name order by n desc, l.id desc limit 100`,
  ]);
  return (
    <div className="stack-l">
      <section className="stack"><h1>Instituciones</h1>
        {list.length ? <ul className="board" style={{ gridTemplateColumns: "minmax(0,1fr)" }}>{list.map((i) => <li key={i.id} className="item"><h2>{i.name}</h2><p>{KINDS[i.kind]}. {i.contact_name}, {showPhone(i.phone)}, {i.email}</p>{i.about && <p>{i.about}</p>}<p className="meta"><strong>{LABEL[i.status]}</strong><span>{ago(i.created_at)}</span></p>
          <form action={reviewInstitution} className="row"><input type="hidden" name="id" value={i.id} />{i.status !== "approved" && <button className="btn btn--main" name="status" value="approved">Dar acceso<span className="vh"> a {i.name}</span></button>}{i.status !== "suspended" && <button className="btn btn--red" name="status" value="suspended">{i.status === "pending" ? "Rechazar" : "Suspender"}<span className="vh"> {i.name}</span></button>}</form></li>)}</ul> : <p>Nadie se ha registrado todavía.</p>}
      </section>
      <section className="stack"><h2>Barrios que escribió la gente</h2>
        {places.length ? <ul className="timeline">{places.map((p) => <li key={p.id} style={{ gridTemplateColumns: "minmax(0,1fr) auto" }}><div><strong>{p.name}</strong><br /><small>{p.canton}, {p.n === 1 ? "1 pedido" : `${p.n} pedidos`}</small></div><form action={reviewPlace} className="row"><input type="hidden" name="id" value={p.id} /><button className="btn" name="action" value="aprobar">Agregar<span className="vh"> {p.name}</span></button><button className="btn" name="action" value="descartar">Descartar<span className="vh"> {p.name}</span></button></form></li>)}</ul> : <p>No hay sugerencias pendientes.</p>}
      </section>
    </div>
  );
}
