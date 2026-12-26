import { NextResponse } from "next/server";
import { z } from "zod";
import { sql } from "@/lib/db";
import { fail, readJson } from "@/lib/http";
import { inProvince } from "@/lib/schemas";

/** Barrio más próximo. La posición va en el cuerpo para que no quede en registros. */
export async function POST(req: Request) {
  const input = await readJson(req, z.object({ lat: z.number(), lng: z.number() }));
  if ("error" in input) return input.error;
  const { lat, lng } = input.data;
  if (!inProvince(lat, lng)) return fail(422, "Parece que estás fuera de Esmeraldas. Elige el lugar a mano.");
  const rows = await sql`
    select id, name, canton_id, round((111.32 * sqrt(power(lat - ${lat}, 2) + power(lng - ${lng}, 2)))::numeric, 2)::float as km
    from places where approved and lat is not null order by power(lat - ${lat}, 2) + power(lng - ${lng}, 2) limit 4`;
  return NextResponse.json({ places: rows });
}
