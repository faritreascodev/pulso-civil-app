import { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { fail } from "@/lib/http";

/** Catálogo de un cantón. Se guarda un día para que el formulario siga útil con mala señal. */
export async function GET(req: Request) {
  const canton = Number(new URL(req.url).searchParams.get("canton"));
  if (!Number.isInteger(canton) || canton < 1 || canton > 7) return fail(400, "Elige un cantón");
  const [places, streets] = await Promise.all([
    sql`select l.id, l.name, l.kind, p.name as parish from places l left join parishes p on p.id = l.parish_id
      where l.canton_id = ${canton} and l.approved order by (l.kind = 'barrio') desc, l.name`,
    sql`select distinct name from streets where canton_id = ${canton} order by name`,
  ]);
  return NextResponse.json({ places, streets: streets.map((s) => s.name) }, { headers: { "Cache-Control": "public, max-age=86400, stale-while-revalidate=604800" } });
}
