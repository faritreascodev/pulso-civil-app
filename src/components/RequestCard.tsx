import Link from "next/link";
import { NEEDS, STATUS, URGENCY, type Need } from "@/lib/catalog";
import type { BoardItem } from "@/lib/requests";
import { ago } from "@/lib/text";
import { Icon } from "./Icon";

export const Needs = ({ needs }: { needs: Need[] }) => (
  <ul className="needs" aria-label="Necesita">{needs.map((n) => <li key={n}><Icon name={n} />{NEEDS[n]}</li>)}</ul>
);
export const Tag = ({ r }: { r: Pick<BoardItem, "status" | "urgency"> }) =>
  r.status === "abierta" ? <span className={`tag tag--${r.urgency}`}>{URGENCY[r.urgency]}</span> : <span className={`tag tag--${r.status}`}>{STATUS[r.status]}</span>;
export const people = (n: number) => (n === 1 ? "1 persona" : `${n} personas`);

export function RequestCard({ r, href }: { r: BoardItem; href: string }) {
  return (
    <li className="item">
      <h2><Link href={href}>{r.place || r.canton}</Link></h2>
      <Needs needs={r.needs} />
      {r.details && <p className="item__text">{r.details}</p>}
      <p className="meta"><Tag r={r} /><span>{people(r.people)}</span><span>{r.canton}</span><span>{ago(r.created_at)}</span>{r.offers > 0 && <span>{r.offers} {r.offers === 1 ? "oferta" : "ofertas"}</span>}</p>
      {r.photo && <img className="item__photo" src={`/api/foto/${r.photo}?m`} alt="" loading="lazy" />}
    </li>
  );
}
