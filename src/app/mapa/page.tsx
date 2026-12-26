import type { Metadata } from "next";
import Link from "next/link";
import { MapView, type Pin } from "@/components/MapView";
import { needList, publicBoard } from "@/lib/requests";
import { number } from "@/lib/text";

export const metadata: Metadata = { title: "Mapa de ayudas" };
export default async function Page() {
  const items = await publicBoard({ limit: 1000 });
  const pins = new Map<string, Pin>();
  for (const r of items) {
    if (!r.point) continue;
    const key = `${r.point.lat},${r.point.lng}`;
    const pin = pins.get(key) ?? { ...r.point, total: 0, urgent: 0, place: r.place, items: [] };
    pin.total++; if (r.urgency === "hoy" && r.status === "abierta") pin.urgent++;
    if (pin.items.length < 5) pin.items.push({ code: r.code, text: needList(r.needs) });
    pins.set(key, pin);
  }
  const without = items.filter((r) => !r.point).length;
  return (
    <div className="stack">
      <div className="stack-s"><h1>Mapa de ayudas</h1><p className="meta"><span className="tag tag--hoy">Hay algo para hoy</span><span className="tag tag--resuelta">Sin urgencias</span><span>Ubicaciones aproximadas</span></p></div>
      <MapView pins={[...pins.values()]} />
      <p>{without > 0 && `${number(without)} ${without === 1 ? "ayuda no tiene" : "ayudas no tienen"} ubicación en el mapa. `}<Link href="/">Ver todo en lista</Link></p>
    </div>
  );
}
