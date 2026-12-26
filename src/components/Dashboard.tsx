import { AutoSubmit } from "./Client";
import { Bars, Daily, Hours } from "./Charts";
import type { analytics } from "@/lib/analytics";
import { NEEDS } from "@/lib/catalog";
import { duration, number } from "@/lib/text";

export const PERIODS = { 7: "7 días", 30: "30 días", 90: "90 días" } as const;
export function readRange(q: Record<string, string | undefined>) {
  const c = Number(q.canton), d = Number(q.dias);
  return { canton: Number.isInteger(c) && c >= 1 && c <= 7 ? c : undefined, days: d in PERIODS ? d : 30 };
}
export function RangeForm({ cantons, canton, days }: { cantons: { id: number; name: string }[]; canton?: number; days: number }) {
  return <form className="filters" data-auto="1"><AutoSubmit />
    <label>Cantón<select name="canton" defaultValue={canton ?? ""}><option value="">Toda la provincia</option>{cantons.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
    <label>Periodo<select name="dias" defaultValue={days}>{Object.entries(PERIODS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
    <noscript><button className="btn">Filtrar</button></noscript></form>;
}
export const Kpi = ({ label, value, note }: { label: string; value: string; note?: string }) => <div><dt>{label}</dt><dd>{value}{note && <small className="soft">{note}</small>}</dd></div>;
export const Chart = ({ title, wide, children }: { title: string; wide?: boolean; children: React.ReactNode }) => <section className={`chart${wide ? " wide" : ""}`}><h2>{title}</h2>{children}</section>;

export function Dashboard({ data: d, canton }: { data: Awaited<ReturnType<typeof analytics>>; canton?: number }) {
  const k = d.kpi, share = k.total ? Math.round((k.done / k.total) * 100) : 0;
  return (
    <>
      <dl className="kpis">
        <Kpi label="Ayudas pedidas" value={number(k.total)} note={`para ${number(k.people)} personas`} />
        <Kpi label="Resueltas" value={`${share} %`} note={`${number(k.done)} ayudas, ${number(k.helped)} personas`} />
        <Kpi label="Sin atender" value={number(k.open)} note={k.late ? `${number(k.late)} eran para hoy y pasaron 24 h` : "ninguna urgente atrasada"} />
        <Kpi label="Primera respuesta" value={duration(k.respond)} note={k.resolve == null ? "mediana" : `mediana; resolver toma ${duration(k.resolve)}`} />
      </dl>
      <div className="charts">
        <Chart title="Pedidas y resueltas por día" wide><Daily rows={[...d.daily]} /></Chart>
        <Chart title="Qué hace falta"><Bars rows={d.needs.map((n) => ({ label: NEEDS[n.need], total: n.total, open: n.open }))} /></Chart>
        {!canton && <Chart title="Por cantón"><Bars rows={[...d.cantons]} /></Chart>}
        <Chart title="Barrios con más pedidos"><Bars rows={[...d.places]} /></Chart>
        <Chart title="Personas por pedido"><Bars rows={[...d.sizes]} /></Chart>
        <Chart title="A qué hora piden"><Hours rows={[...d.hours]} /></Chart>
      </div>
    </>
  );
}
