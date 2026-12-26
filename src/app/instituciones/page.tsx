import type { Metadata } from "next";
import Link from "next/link";
import { KINDS, NEEDS, type InstitutionKind, type Need } from "@/lib/catalog";
import { sql } from "@/lib/db";
export const metadata: Metadata = { title: "Instituciones" };
export default async function Page() {
  const list = await sql<{ id: string; name: string; kind: InstitutionKind; about: string; needs: Need[]; zones: string[]; done: number }[]>`
    select i.id, i.name, i.kind, i.about, i.needs, array(select name from cantons c where c.id = any(i.cantons) order by name) as zones,
      (select count(*)::int from requests r where r.institution_id = i.id and r.status = 'resuelta') as done
    from institutions i where i.status = 'approved' order by done desc, i.name`;
  return (
    <div className="stack-l">
      <div className="hero"><div className="stack-s"><h1>Instituciones que ayudan</h1><p>Revisadas antes de darles acceso a los contactos.</p></div><div className="row"><Link className="btn btn--main" href="/instituciones/registro">Registrar la mía</Link><Link className="btn" href="/ingresar">Ingresar</Link></div></div>
      {list.length ? <ul className="board">{list.map((i) => <li key={i.id} className="item"><h2>{i.name}</h2>{i.about && <p>{i.about}</p>}<p className="meta"><span>{KINDS[i.kind]}</span><span>{i.zones.length ? i.zones.join(", ") : "Toda la provincia"}</span><span>{i.needs.length ? i.needs.map((n) => NEEDS[n]).join(", ") : "Cualquier ayuda"}</span><span>{i.done === 1 ? "1 ayuda resuelta" : `${i.done} ayudas resueltas`}</span></p></li>)}</ul> : <p>Todavía no hay instituciones aprobadas.</p>}
    </div>
  );
}
