import { NextResponse } from "next/server";
import { z } from "zod";
import { fail, sameSite, tooMany } from "@/lib/http";
import { addPhoto, PhotoError } from "@/lib/requests";
import { allow, origin } from "@/lib/security";

const MAX = 8 * 1024 * 1024;
export async function POST(req: Request) {
  if (!sameSite(req)) return fail(403, "Solicitud no permitida");
  const token = req.headers.get("x-ayuda") ?? "";
  const key = z.uuid().safeParse(req.headers.get("x-clave"));
  if (!key.success || token.length < 20) return fail(400, "No se entendió el envío");
  if (Number(req.headers.get("content-length") ?? MAX + 1) > MAX) return fail(413, "La foto pesa más de 8 MB");
  if (!(await allow("photo", await origin(), 120, 3600))) return tooMany();
  const bytes = Buffer.from(await req.arrayBuffer());
  if (bytes.length > MAX) return fail(413, "La foto pesa más de 8 MB");
  try {
    await addPhoto(token, key.data, bytes);
    return new NextResponse(null, { status: 204 });
  } catch (e) {
    if (e instanceof PhotoError) return fail(422, e.message);
    throw e;
  }
}
