import "server-only";
import { NextResponse } from "next/server";
import type { z } from "zod";
import { fieldErrors } from "./schemas";

export const fail = (status: number, message: string, fields?: Record<string, string>) =>
  NextResponse.json({ message, fields }, { status });

const MAX_JSON = 20_000;
/** Lee un JSON del mismo sitio. Rechaza otros orígenes, cuerpos grandes y campos inválidos. */
export async function readJson<T extends z.ZodType>(req: Request, schema: T): Promise<{ data: z.output<T> } | { error: NextResponse }> {
  if (!sameSite(req)) return { error: fail(403, "Solicitud no permitida") };
  const raw = await req.text();
  if (raw.length > MAX_JSON) return { error: fail(413, "El envío es demasiado grande") };
  let body: unknown;
  try { body = JSON.parse(raw); } catch { return { error: fail(400, "No se entendió el envío") }; }
  const parsed = schema.safeParse(body);
  return parsed.success ? { data: parsed.data } : { error: fail(422, "Revisa los campos marcados", fieldErrors(parsed.error)) };
}
export function sameSite(req: Request) {
  const origin = req.headers.get("origin");
  try { return origin !== null && new URL(origin).host === (req.headers.get("x-forwarded-host") ?? req.headers.get("host")); } catch { return false; }
}
export const tooMany = () => fail(429, "Hay demasiados envíos desde esta conexión. Espera unos minutos e intenta otra vez.");
