import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { sql } from "./db";
import { randomToken, sha } from "./security";

export type User = {
  id: string; name: string; email: string; role: "admin" | "member";
  institution_id: string | null; institution: string | null; status: "pending" | "approved" | "suspended" | null;
};
const COOKIE = "pulso_sesion";
const HOURS = 12;

export async function startSession(userId: string) {
  const token = randomToken();
  await sql`delete from sessions where expires_at < now()`;
  await sql`insert into sessions (token_hash, user_id, expires_at) values (${sha(token)}, ${userId}, now() + make_interval(hours => ${HOURS}))`;
  (await cookies()).set(COOKIE, token, {
    httpOnly: true, sameSite: "lax", path: "/", maxAge: HOURS * 3600, secure: (process.env.APP_URL ?? "").startsWith("https://"),
  });
}
export async function endSession() {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) await sql`delete from sessions where token_hash = ${sha(token)}`;
  jar.delete(COOKIE);
}
export const currentUser = cache(async (): Promise<User | null> => {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const [u] = await sql<User[]>`
    select u.id, u.name, u.email, u.role, u.institution_id, i.name as institution, i.status
    from sessions s join users u on u.id = s.user_id left join institutions i on i.id = u.institution_id
    where s.token_hash = ${sha(token)} and s.expires_at > now()`;
  return u ?? null;
});
/** Ve datos de contacto: administración o institución aprobada. El permiso se lee en cada solicitud. */
export const canSeeContacts = (u: User | null) => u?.role === "admin" || u?.status === "approved";
export async function requireUser() {
  return (await currentUser()) ?? redirect("/ingresar");
}
export async function requireStaff() {
  const u = await requireUser();
  return canSeeContacts(u) ? u : redirect("/panel/espera");
}
export async function requireAdmin() {
  const u = await requireUser();
  return u.role === "admin" ? u : redirect("/panel");
}
