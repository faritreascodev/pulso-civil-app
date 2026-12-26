import type { Metadata } from "next";
import Link from "next/link";
import { markRead } from "@/app/actions";
import { sql } from "@/lib/db";
import { requireStaff } from "@/lib/session";
import { ago } from "@/lib/text";
export const metadata: Metadata = { title: "Avisos" };
export default async function Page() {
  const u = await requireStaff();
  const list = await sql`select id, title, body, url, created_at, read_at from notifications where user_id = ${u.id} order by created_at desc limit 80`;
  return <div className="narrow stack"><div className="row between"><h1>Avisos</h1>{list.some((n) => !n.read_at) && <form action={markRead}><button className="btn">Marcar como leídos</button></form>}</div>
    {list.length ? <ul className="board" style={{ gridTemplateColumns: "minmax(0,1fr)" }}>{list.map((n) => <li key={n.id} className="item"><h2><Link href={n.url}>{n.title}</Link></h2><p>{n.body}</p><p className="meta"><span>{ago(n.created_at)}</span>{!n.read_at && <strong>Sin leer</strong>}</p></li>)}</ul> : <p>Aquí verás los pedidos de tu zona.</p>}</div>;
}
