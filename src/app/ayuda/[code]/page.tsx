import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { FlagForm, OfferForm } from "@/components/OfferForm";
import { Needs, people, Tag } from "@/components/RequestCard";
import { needList, publicBoard } from "@/lib/requests";
import { ago } from "@/lib/text";

type Props = { params: Promise<{ code: string }> };
const find = cache(async (code: string) => (/^[0-9A-Z]{6}$/.test(code) ? (await publicBoard({ code }))[0] : undefined));
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const r = await find((await params).code);
  return r ? { title: `${needList(r.needs)} en ${r.place}`, description: `Se necesita para ${people(r.people)} en ${r.place}, ${r.canton}.`, robots: { index: false } } : {};
}
export default async function Page({ params }: Props) {
  const r = await find((await params).code);
  if (!r) notFound();
  const open = r.status === "abierta" || r.status === "en_camino";
  return (
    <div className="split stack">
      <article className="stack">
        <p><Link href="/">Todas las ayudas</Link></p>
        <h1>{r.name} necesita ayuda en {r.place}</h1>
        <p className="meta"><Tag r={r} /><span>{ago(r.created_at)}</span><span>Código {r.code}</span></p>
        <Needs needs={r.needs} />
        {r.details && <p>{r.details}</p>}
        {r.photo && <img src={`/api/foto/${r.photo}`} alt="Foto enviada con la ayuda" style={{ borderRadius: 6 }} />}
        <dl className="facts"><div><dt>Para</dt><dd>{people(r.people)}</dd></div><div><dt>Lugar</dt><dd>{[r.place, r.parish, r.canton].filter((x, i, a) => x && a.indexOf(x) === i).join(", ")}</dd></div>{r.institution && <div><dt>A cargo</dt><dd>{r.institution}</dd></div>}</dl>
        <p className="soft">La información la publicó la comunidad y puede no estar verificada.</p>
        <FlagForm code={r.code} />
      </article>
      {open ? <OfferForm code={r.code} name={r.name} /> : <p className="note">Esta ayuda ya se cerró. <Link href="/">Mira quién más necesita</Link></p>}
    </div>
  );
}
