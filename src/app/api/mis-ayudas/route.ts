import { NextResponse } from "next/server";
import { z } from "zod";
import { sql } from "@/lib/db";
import { readJson } from "@/lib/http";
import { fullRequest } from "@/lib/requests";
import { showPhone } from "@/lib/text";

/** Estado y ofertas de las ayudas publicadas desde este teléfono. La llave viaja en el cuerpo, nunca en la URL. */
export async function POST(req: Request) {
  const input = await readJson(req, z.object({ tokens: z.array(z.string().min(20).max(100)).max(20) }));
  if ("error" in input) return input.error;
  const items = await Promise.all(input.data.tokens.map(async (token) => {
    const r = await fullRequest({ token });
    if (!r) return null;
    const offers = await sql`select name, phone, message, created_at from offers where request_id = ${r.id} order by created_at desc`;
    return {
      token, code: r.code, needs: r.needs, place: r.place, canton: r.canton, status: r.status, createdAt: r.created_at,
      institution: r.institution, photos: r.photos.length,
      offers: offers.map((o) => ({ name: o.name, phone: o.phone, shown: showPhone(o.phone), message: o.message, at: o.created_at })),
    };
  }));
  return NextResponse.json({ items: items.filter(Boolean) }, { headers: { "Cache-Control": "no-store" } });
}
