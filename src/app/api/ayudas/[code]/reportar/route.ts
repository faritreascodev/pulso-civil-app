import { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { fail, readJson, tooMany } from "@/lib/http";
import { flagInput } from "@/lib/schemas";
import { allow, origin } from "@/lib/security";

/** Avisa a la administración. Nunca oculta sola: así nadie puede silenciar una ayuda real. */
export async function POST(req: Request, ctx: { params: Promise<{ code: string }> }) {
  const input = await readJson(req, flagInput);
  if ("error" in input) return input.error;
  const who = await origin();
  if (!(await allow("flag", who, 10, 3600))) return tooMany();
  const { code } = await ctx.params;
  const done = await sql.begin(async (tx) => {
    const [r] = await tx`select id from requests where code = ${code}`;
    if (!r) return false;
    const [added] = await tx`insert into flags (request_id, origin, reason) values (${r.id}, ${who}, ${input.data.reason}) on conflict do nothing returning request_id`;
    if (added)
      await tx`insert into notifications (user_id, title, body, url)
        select id, 'Reportaron una ayuda', ${`Ayuda ${code}`}, ${`/panel/${r.id}`} from users where role = 'admin'`;
    return true;
  });
  return done ? NextResponse.json({ ok: true }) : fail(404, "No encontramos esa ayuda");
}
