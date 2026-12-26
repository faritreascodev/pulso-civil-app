import { NEEDS, STATUS, URGENCY, type Need, type Status, type Urgency } from "@/lib/catalog";
import { readRange } from "@/components/Dashboard";
import { sql } from "@/lib/db";
import { canSeeContacts, currentUser } from "@/lib/session";

/** Una fila por ayuda, sin nombres, teléfonos, calles ni coordenadas. */
export async function GET(req: Request) {
  if (!canSeeContacts(await currentUser())) return new Response("No autorizado", { status: 401 });
  const { canton, days } = readRange(Object.fromEntries(new URL(req.url).searchParams));
  const rows = await sql<{ code: string; created_at: Date; canton: string; parish: string | null; place: string | null; needs: Need[]; urgency: Urgency; people: number; status: Status; respond: number | null; resolve: number | null; institution: string | null; offers: number }[]>`
    select r.code, r.created_at, c.name as canton, p.name as parish, case when l.approved then l.name end as place, r.needs, r.urgency, r.people, r.status,
      round(extract(epoch from r.first_response_at - r.created_at) / 60)::int as respond, round(extract(epoch from r.closed_at - r.created_at) / 60)::int as resolve,
      i.name as institution, (select count(*)::int from offers o where o.request_id = r.id) as offers
    from requests r join cantons c on c.id = r.canton_id left join parishes p on p.id = r.parish_id left join places l on l.id = r.place_id left join institutions i on i.id = r.institution_id
    where not r.hidden and r.created_at > now() - make_interval(days => ${days}) ${canton ? sql`and r.canton_id = ${canton}` : sql``} order by r.created_at desc limit 50000`;
  // El apóstrofo evita que una hoja de cálculo ejecute un nombre como fórmula.
  const cell = (v: unknown) => { const s = String(v ?? ""); return `"${(/^[=+\-@\t\r]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`; };
  const head = ["Código", "Fecha", "Cantón", "Parroquia", "Lugar", "Ayudas", "Para cuándo", "Personas", "Estado", "Minutos hasta responder", "Minutos hasta cerrar", "Institución", "Ofertas"];
  const body = rows.map((r) => [r.code, r.created_at.toISOString(), r.canton, r.parish, r.place, r.needs.map((n) => NEEDS[n]).join("; "), URGENCY[r.urgency], r.people, STATUS[r.status], r.respond, r.resolve, r.institution, r.offers]);
  return new Response("\uFEFF" + [head, ...body].map((l) => l.map(cell).join(",")).join("\r\n"), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="ayudas-esmeraldas.csv"', "Cache-Control": "no-store" },
  });
}
