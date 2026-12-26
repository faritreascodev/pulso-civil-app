import { NextResponse } from "next/server";
import { z } from "zod";
import { sql } from "@/lib/db";
import { fail, readJson, tooMany } from "@/lib/http";
import { pushInput } from "@/lib/schemas";
import { allow, origin, sha } from "@/lib/security";
import { canSeeContacts, currentUser } from "@/lib/session";

/** Solo servicios de push reales: evita que alguien use el servidor para llamar a otras direcciones. */
const HOSTS = /(^|\.)(fcm\.googleapis\.com|push\.services\.mozilla\.com|push\.apple\.com|notify\.windows\.com)$/;

/** Clave pública con la que el navegador se suscribe. */
export function GET() {
  const key = process.env.VAPID_PUBLIC_KEY;
  return key ? NextResponse.json({ key }) : fail(503, "Los avisos no están configurados");
}
export async function POST(req: Request) {
  const input = await readJson(req, pushInput);
  if ("error" in input) return input.error;
  const s = input.data;
  const url = new URL(s.endpoint);
  if (url.protocol !== "https:" || url.port || !HOSTS.test(url.hostname)) return fail(422, "Este navegador no permite avisos compatibles");
  if (!(await allow("push", await origin(), 60, 3600))) return tooMany();
  let userId: string | null = null, requestId: string | null = null;
  if (s.audience === "staff") {
    const u = await currentUser();
    if (!u || !canSeeContacts(u)) return fail(403, "Ingresa primero");
    userId = u.id;
  } else if (s.audience === "request") {
    const [r] = await sql`select id from requests where token_hash = ${sha(s.token ?? "")}`;
    if (!r) return fail(404, "No encontramos esa ayuda");
    requestId = r.id;
  }
  await sql`insert into push_subscriptions (endpoint, p256dh, auth, user_id, request_id, cantons, needs)
    values (${s.endpoint}, ${s.p256dh}, ${s.auth}, ${userId}, ${requestId}, ${s.cantons}, ${s.needs})
    on conflict (endpoint, user_id, request_id) do update set p256dh = excluded.p256dh, auth = excluded.auth, cantons = excluded.cantons, needs = excluded.needs`;
  return NextResponse.json({ ok: true }, { status: 201 });
}
export async function DELETE(req: Request) {
  const input = await readJson(req, z.object({ endpoint: z.url().max(1000) }));
  if ("error" in input) return input.error;
  await sql`delete from push_subscriptions where endpoint = ${input.data.endpoint}`;
  return NextResponse.json({ ok: true });
}
