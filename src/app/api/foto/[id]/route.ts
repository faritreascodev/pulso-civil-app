import { z } from "zod";
import { sql } from "@/lib/db";
import { fail } from "@/lib/http";
import { canSeeContacts, currentUser } from "@/lib/session";

/** Pública solo cuando una institución revisó la foto. Antes, solo la ve el personal aprobado. */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const id = z.uuid().safeParse((await ctx.params).id);
  if (!id.success) return fail(404, "No encontramos la foto");
  const small = new URL(req.url).searchParams.has("m");
  const [p] = await sql`select ${small ? sql`ph.thumb` : sql`ph.image`} as bytes, (r.photos_ok and not r.hidden) as public
    from request_photos ph join requests r on r.id = ph.request_id where ph.id = ${id.data}`;
  if (!p || (!p.public && !canSeeContacts(await currentUser()))) return fail(404, "No encontramos la foto");
  return new Response(new Uint8Array(p.bytes), {
    headers: { "Content-Type": "image/webp", "Cache-Control": p.public ? "public, max-age=300" : "private, no-store", "Content-Security-Policy": "default-src 'none'" },
  });
}
