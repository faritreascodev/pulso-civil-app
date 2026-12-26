import { sql } from "@/lib/db";
import { readJson } from "@/lib/http";
import { metricInput } from "@/lib/schemas";
import { allow, origin } from "@/lib/security";

export async function POST(req: Request) {
  const input = await readJson(req, metricInput);
  if ("error" in input) return input.error;
  if (await allow("metric", await origin(), 1500, 3600)) {
    const device = /Mobi|Android|iPhone/.test(req.headers.get("user-agent") ?? "") ? "movil" : "escritorio";
    await sql`insert into metrics (name, visit, canton_id, device) values (${input.data.name}, ${input.data.visit}, ${input.data.cantonId}, ${device})`;
  }
  return new Response(null, { status: 204 });
}
