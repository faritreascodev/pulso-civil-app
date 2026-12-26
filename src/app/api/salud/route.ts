import { NextResponse } from "next/server";
import { sql } from "@/lib/db";

export const dynamic = "force-dynamic";
export async function GET() {
  try {
    const [q] = await sql`select coalesce(extract(epoch from now() - min(created_at) filter (where status = 'pending' and channel <> 'digest')), 0)::int as wait,
      count(*) filter (where status = 'failed' and created_at > now() - interval '1 day')::int as failed from outbox`;
    const late = q!.wait > 300;
    return NextResponse.json({ status: late ? "avisos_atrasados" : "ok", failed: q!.failed }, { status: late ? 503 : 200 });
  } catch {
    return NextResponse.json({ status: "sin_base" }, { status: 503 });
  }
}
