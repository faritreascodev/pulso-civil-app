"use client";
import { useEffect, useRef, useState } from "react";
import { number } from "@/lib/text";

export function Bars({ rows, unit = "ayudas" }: { rows: { label: string; total: number; open?: number }[]; unit?: string }) {
  const max = Math.max(1, ...rows.map((r) => r.total));
  if (!rows.some((r) => r.total)) return <p className="soft">Sin datos en este periodo.</p>;
  return (
    <ul className="bars">{rows.map((r) => (
      <li key={r.label}><span>{r.label}</span>
        <span className="bars__track"><span className="bars__bar" style={{ width: `${(r.total / max) * 82}%` }} />{number(r.total)}</span>
        <span className="tip">{number(r.total)} {unit}{r.open !== undefined && `, ${number(r.open)} sin atender`}</span></li>
    ))}</ul>
  );
}

export function Hours({ rows }: { rows: { hour: number; total: number }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.total));
  return (
    <div className="stack-s">
      <div className="hours" role="img" aria-label={`Hora con más pedidos: ${rows.reduce((a, b) => (b.total > a.total ? b : a)).hour}:00`}>
        {rows.map((r) => <div key={r.hour}><i style={{ height: `${(r.total / max) * 100}%` }} /><span className="tip">{r.hour}:00, {number(r.total)}</span></div>)}
      </div>
      <div className="hours__axis" aria-hidden="true"><span>0:00</span><span>6:00</span><span>12:00</span><span>18:00</span><span>23:00</span></div>
    </div>
  );
}

const H = 230, L = 36, B = 26, T = 10;
const day = (s: string) => new Date(`${s}T12:00:00`).toLocaleDateString("es-EC", { day: "numeric", month: "short" });
export function Daily({ rows }: { rows: { day: string; created: number; done: number }[] }) {
  const [at, setAt] = useState<number | null>(null);
  const [W, setW] = useState(720);
  const box = useRef<HTMLDivElement>(null);
  // Un píxel del dibujo es un píxel de pantalla: el texto se lee igual en el teléfono.
  useEffect(() => {
    const o = new ResizeObserver(([e]) => setW(Math.max(260, Math.round(e!.contentRect.width))));
    o.observe(box.current!);
    return () => o.disconnect();
  }, []);
  const top = Math.max(4, ...rows.map((r) => Math.max(r.created, r.done)));
  const stepY = Math.ceil(top / 4), max = stepY * 4;
  const x = (i: number) => L + (i / Math.max(1, rows.length - 1)) * (W - L - 12), y = (v: number) => T + (1 - v / max) * (H - T - B);
  const path = (k: "created" | "done") => rows.map((r, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(r[k]).toFixed(1)}`).join("");
  const move = (e: React.PointerEvent<SVGSVGElement>) => {
    const b = e.currentTarget.getBoundingClientRect();
    setAt(Math.max(0, Math.min(rows.length - 1, Math.round((((e.clientX - b.left) / b.width) * W - L) / (W - L - 12) * (rows.length - 1)))));
  };
  const r = at === null ? null : rows[at]!;
  return (
    <div className="stack-s">
      <p className="legend"><span style={{ "--c": "var(--s1)" } as React.CSSProperties}>Pedidas</span><span style={{ "--c": "var(--s2)" } as React.CSSProperties}>Resueltas</span></p>
      <div className="line" ref={box}>
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Ayudas pedidas y resueltas por día. Los valores están en la tabla." onPointerMove={move} onPointerDown={move} onPointerLeave={() => setAt(null)}>
          {[0, 1, 2, 3, 4].map((n) => <g key={n}><line x1={L} x2={W - 12} y1={y(n * stepY)} y2={y(n * stepY)} stroke={n ? "var(--rule)" : "var(--edge)"} /><text x={L - 8} y={y(n * stepY) + 4} textAnchor="end">{n * stepY}</text></g>)}
          {[0, Math.floor((rows.length - 1) / 2), rows.length - 1].map((i, n) => <text key={n} x={x(i)} y={H - 6} textAnchor={n === 0 ? "start" : n === 1 ? "middle" : "end"}>{day(rows[i]!.day)}</text>)}
          {at !== null && <line x1={x(at)} x2={x(at)} y1={T} y2={H - B} stroke="var(--edge)" />}
          <path d={path("created")} fill="none" stroke="var(--s1)" strokeWidth="2" strokeLinejoin="round" /><path d={path("done")} fill="none" stroke="var(--s2)" strokeWidth="2" strokeLinejoin="round" />
          {r && at !== null && <><circle cx={x(at)} cy={y(r.created)} r="5" fill="var(--s1)" stroke="var(--paper)" strokeWidth="2" /><circle cx={x(at)} cy={y(r.done)} r="5" fill="var(--s2)" stroke="var(--paper)" strokeWidth="2" /></>}
        </svg>
        {r && at !== null && <span className="tip" style={{ top: 0, left: `${(x(at) / W) * 100}%`, transform: `translateX(${at > rows.length / 2 ? "calc(-100% - 10px)" : "10px"})` }}>{day(r.day)}<br />{r.created} pedidas<br />{r.done} resueltas</span>}
      </div>
      <details><summary>Ver tabla</summary><div className="scroll"><table><thead><tr><th>Día</th><th className="n">Pedidas</th><th className="n">Resueltas</th></tr></thead><tbody>{[...rows].reverse().map((d) => <tr key={d.day}><td>{day(d.day)}</td><td className="n">{d.created}</td><td className="n">{d.done}</td></tr>)}</tbody></table></div></details>
    </div>
  );
}
