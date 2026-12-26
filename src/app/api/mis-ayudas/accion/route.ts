import { NextResponse } from "next/server";
import { z } from "zod";
import { fail, readJson } from "@/lib/http";
import { ownerAction } from "@/lib/lifecycle";

export async function POST(req: Request) {
  const input = await readJson(req, z.object({ token: z.string().min(20).max(100), action: z.enum(["resuelta", "cancelada", "abierta"]) }));
  if ("error" in input) return input.error;
  const problem = await ownerAction(input.data.token, input.data.action);
  return problem ? fail(409, problem) : NextResponse.json({ ok: true });
}
