import { after, NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { fail, readJson, tooMany } from "@/lib/http";
import { deliver } from "@/lib/outbox";
import { addEvent, tellRequester } from "@/lib/requests";
import { offerInput } from "@/lib/schemas";
import { allow, origin } from "@/lib/security";
import { firstName } from "@/lib/text";

export async function POST(req: Request, ctx: { params: Promise<{ code: string }> }) {
  const input = await readJson(req, offerInput);
  if ("error" in input) return input.error;
  if (!(await allow("offer", await origin(), 30, 3600))) return tooMany();
  const { code } = await ctx.params;
  const o = input.data;
  const ok = await sql.begin(async (tx) => {
    const [r] = await tx`select id from requests where code = ${code} and not hidden and status in ('abierta', 'en_camino') for update`;
    if (!r) return false;
    const [added] = await tx`insert into offers (request_id, client_key, name, phone, message)
      values (${r.id}, ${o.clientKey}, ${o.name}, ${o.phone}, ${o.message}) on conflict (client_key) do nothing returning id`;
    if (!added) return true;
    await tx`update requests set first_response_at = coalesce(first_response_at, now()) where id = ${r.id}`;
    await addEvent(tx, r.id, "oferta", "Comunidad");
    await tellRequester(tx, r.id, "Alguien quiere ayudarte", `${firstName(o.name)} dejó su número. Míralo en Mis ayudas.`);
    return true;
  });
  if (!ok) return fail(409, "Esta ayuda ya se cerró");
  after(() => deliver());
  return NextResponse.json({ ok: true }, { status: 201 });
}
