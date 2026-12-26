import Link from "next/link";
import { AutoSubmit, Measure } from "@/components/Client";
import { RequestCard } from "@/components/RequestCard";
import { NEEDS, STATUS, URGENCY, type Need, type Status, type Urgency } from "@/lib/catalog";
import { sql } from "@/lib/db";
import { publicBoard } from "@/lib/requests";
import { number } from "@/lib/text";

type Query = Record<string, string | undefined>;
const PAGE = 30;
export default async function Home({ searchParams }: { searchParams: Promise<Query> }) {
  const q = await searchParams;
  const pick = <T extends string>(value: string | undefined, options: Record<T, string>) => (value && value in options ? (value as T) : undefined);
  const canton = Number(q.canton) >= 1 && Number(q.canton) <= 7 ? Math.trunc(Number(q.canton)) : undefined;
  const before = q.antes && !Number.isNaN(Date.parse(q.antes)) ? new Date(q.antes) : undefined;
  const filter = { canton, need: pick<Need>(q.ayuda, NEEDS), urgency: pick<Urgency>(q.urgencia, URGENCY), status: pick<Status>(q.estado, STATUS), before, limit: PAGE + 1 };
  const [found, cantons, [n]] = await Promise.all([
    publicBoard(filter),
    sql`select id, name from cantons order by name`,
    sql`select count(*) filter (where status = 'abierta')::int as open, count(*) filter (where status = 'en_camino')::int as going,
      count(*) filter (where status = 'resuelta')::int as done from requests where not hidden`,
  ]);
  const items = found.slice(0, PAGE);
  const filtered = Boolean(filter.canton || filter.need || filter.urgency || filter.status);
  const next = new URLSearchParams(Object.entries(q).filter((e): e is [string, string] => Boolean(e[1])));
  if (items.length) next.set("antes", items.at(-1)!.created_at.toISOString());
  return (
    <div className="stack-l">
      <Measure name="board_view" /><AutoSubmit />
      <section className="hero">
        <div className="stack-s">
          <h1>Ayudas en Esmeraldas</h1>
          <p className="pulse"><span><b>{number(n!.open)}</b> sin atender</span><span><b>{number(n!.going)}</b> en camino</span><span><b>{number(n!.done)}</b> resueltas</span></p>
        </div>
        <div className="hero__cta"><Link className="btn btn--main" href="/pedir">Necesito ayuda</Link><Link className="btn" href="/avisos">Quiero ayudar</Link></div>
      </section>
      <section className="stack" aria-label="Ayudas publicadas">
        <form className="filters" data-auto="1">
          <label>Cantón<select name="canton" defaultValue={canton ?? ""}><option value="">Todos</option>{cantons.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
          <label>Ayuda<select name="ayuda" defaultValue={filter.need ?? ""}><option value="">Todas</option>{Object.entries(NEEDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          <label>Para cuándo<select name="urgencia" defaultValue={filter.urgency ?? ""}><option value="">Cualquiera</option>{Object.entries(URGENCY).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          <label>Estado<select name="estado" defaultValue={filter.status ?? ""}><option value="">Activas</option>{(["abierta", "en_camino", "resuelta"] as const).map((k) => <option key={k} value={k}>{STATUS[k]}</option>)}</select></label>
          <noscript><button className="btn">Filtrar</button></noscript>
        </form>
        {items.length ? <ul className="board">{items.map((r) => <RequestCard key={r.id} r={r} href={`/ayuda/${r.code}`} />)}</ul>
          : <div className="empty"><p>{filtered ? "No hay ayudas con estos filtros." : "Todavía no hay ayudas publicadas."}</p>{filtered && <Link className="btn" href="/">Ver todas</Link>}</div>}
        {found.length > PAGE && <Link className="btn" href={`/?${next}`}>Ver más antiguas</Link>}
      </section>
    </div>
  );
}
