import type { Metadata } from "next";
import { Bars } from "@/components/Charts";
import { Chart, Dashboard, RangeForm, readRange } from "@/components/Dashboard";
import { analytics, internalAnalytics } from "@/lib/analytics";
import { GROUPS, type Group } from "@/lib/catalog";
import { sql } from "@/lib/db";
import { requireStaff } from "@/lib/session";
import { duration, number } from "@/lib/text";
export const metadata: Metadata = { title: "Analítica" };
const CHANNELS: Record<string, string> = { push: "Avisos al teléfono", email: "Correos", digest: "Resúmenes por correo" };
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireStaff();
  const range = readRange(await searchParams);
  const [data, inside, cantons] = await Promise.all([analytics(range), internalAnalytics(range), sql<{ id: number; name: string }[]>`select id, name from cantons order by name`]);
  const f = inside.funnel;
  const csv = `/panel/exportar?dias=${range.days}${range.canton ? `&canton=${range.canton}` : ""}`;
  return (
    <div className="stack-l">
      <div className="row between"><h1>Analítica</h1><a className="btn" href={csv}>Descargar CSV</a></div>
      <RangeForm cantons={[...cantons]} {...range} />
      <Dashboard data={data} canton={range.canton} />
      <div className="charts">
        <Chart title="Formulario: hasta dónde llegan"><Bars unit="visitas" rows={[["Lo abren", f.form_open], ["Llegan al lugar", f.form_place], ["Llegan al contacto", f.form_contact], ["Publican", f.form_sent]].map(([label, n]) => ({ label: label as string, total: (n as number) ?? 0 }))} /><p className="hint">Toda la provincia. {number(f.offer_sent ?? 0)} visitas ofrecieron ayuda y {number(f.push_on ?? 0)} activaron avisos.</p></Chart>
        <Chart title="Pedidos con atención especial"><Bars rows={inside.groups.map((g) => ({ label: GROUPS[g.name as Group], total: g.total }))} /></Chart>
        <Chart title="Respuesta por institución" wide><div className="scroll"><table><thead><tr><th>Institución</th><th className="n">A cargo</th><th className="n">Resueltas</th><th className="n">Tiempo hasta resolver</th></tr></thead><tbody>{inside.teams.map((t) => <tr key={t.name}><td>{t.name}</td><td className="n">{number(t.taken)}</td><td className="n">{number(t.done)}</td><td className="n">{duration(t.minutes)}</td></tr>)}</tbody></table></div></Chart>
        <Chart title="Entrega de avisos"><div className="scroll"><table><thead><tr><th>Canal</th><th className="n">Enviados</th><th className="n">En cola</th><th className="n">Fallidos</th></tr></thead><tbody>{inside.notices.map((n) => <tr key={n.channel}><td>{CHANNELS[n.channel]}</td><td className="n">{number(n.sent)}</td><td className="n">{number(n.waiting)}</td><td className="n">{number(n.failed)}</td></tr>)}</tbody></table></div></Chart>
        <Chart title="Desde qué equipo entran"><Bars unit="visitas" rows={inside.devices.map((d) => ({ label: d.device === "movil" ? "Teléfono" : "Computadora", total: d.visits }))} /></Chart>
      </div>
    </div>
  );
}
