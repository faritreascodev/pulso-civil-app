import { NextResponse } from "next/server";
import { fail } from "@/lib/http";
import { housekeeping } from "@/lib/lifecycle";
import { deliver } from "@/lib/outbox";
import { sameSecret } from "@/lib/security";

/** La llama el worker cada pocos segundos, o un cron del proveedor. */
export async function POST(req: Request) {
  const secret = process.env.TASKS_SECRET;
  if (!secret || secret.length < 32) return fail(503, "Falta TASKS_SECRET");
  if (!sameSecret(req.headers.get("authorization") ?? "", `Bearer ${secret}`)) return fail(401, "No autorizado");
  const daily = new URL(req.url).searchParams.has("limpieza");
  return NextResponse.json({ ...(await deliver()), ...(daily ? await housekeeping() : {}) });
}
