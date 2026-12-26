import { after, NextResponse } from "next/server";
import { fail, readJson, tooMany } from "@/lib/http";
import { deliver } from "@/lib/outbox";
import { createRequest } from "@/lib/requests";
import { requestInput } from "@/lib/schemas";
import { allow, origin } from "@/lib/security";

export async function POST(req: Request) {
  const input = await readJson(req, requestInput);
  if ("error" in input) return input.error;
  // Cuota amplia: en la provincia muchos teléfonos salen por la misma dirección.
  if (!(await allow("request", await origin(), 40, 3600))) return tooMany();
  const r = await createRequest(input.data);
  if (!r) return fail(422, "Revisa los campos marcados", { placeName: "Elige el barrio otra vez" });
  after(() => deliver());
  return NextResponse.json({ code: r.code, token: r.token }, { status: 201 });
}
