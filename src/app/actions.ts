"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { sql } from "@/lib/db";
import { staffAction, type StaffAction } from "@/lib/lifecycle";
import { deliver, queueEmail } from "@/lib/outbox";
import { fieldErrors, institutionInput, password } from "@/lib/schemas";
import { allow, checkPassword, hashPassword, origin, randomToken, sha } from "@/lib/security";
import { endSession, requireAdmin, requireStaff, requireUser, startSession } from "@/lib/session";

export type FormState = { message?: string; ok?: boolean; fields?: Record<string, string>; values?: Record<string, string | string[]> };
const str = (d: FormData, k: string) => String(d.get(k) ?? "");
const BUSY = { message: "Demasiados intentos. Espera unos minutos." };

export async function login(_: FormState, d: FormData): Promise<FormState> {
  const email = str(d, "email").trim().toLowerCase().slice(0, 200);
  if (!(await allow("login", await origin(), 30, 900)) || !(await allow("login", sha(email), 10, 900))) return BUSY;
  const [u] = await sql`select id, password_hash from users where email = ${email}`;
  if (!(await checkPassword(str(d, "password").slice(0, 200), u?.password_hash))) return { message: "El correo o la contraseña no coinciden", values: { email } };
  await startSession(u!.id);
  redirect("/panel");
}
export async function logout() { await endSession(); redirect("/"); }

export async function register(_: FormState, d: FormData): Promise<FormState> {
  const raw = { name: str(d, "name"), kind: str(d, "kind"), contactName: str(d, "contactName"), phone: str(d, "phone"), email: str(d, "email"), about: str(d, "about"),
    needs: d.getAll("needs").map(String), cantons: d.getAll("cantons").map(String), password: str(d, "password") };
  const { password: _secret, ...values } = raw;
  void _secret;
  const p = institutionInput.safeParse(raw);
  if (!p.success) return { message: "Revisa los campos marcados", fields: fieldErrors(p.error), values };
  if (!(await allow("register", await origin(), 10, 3600))) return { ...BUSY, values };
  const i = p.data, hash = await hashPassword(i.password);
  const id = await sql.begin(async (tx) => {
    const [taken] = await tx`select 1 from users where email = ${i.email}`;
    if (taken) return null;
    const [inst] = await tx`insert into institutions (name, kind, contact_name, phone, email, about, needs, cantons)
      values (${i.name}, ${i.kind}, ${i.contactName}, ${i.phone}, ${i.email}, ${i.about}, ${i.needs}, ${i.cantons}) returning id`;
    const [u] = await tx`insert into users (institution_id, name, email, password_hash, role) values (${inst!.id}, ${i.contactName}, ${i.email}, ${hash}, 'member') returning id`;
    const admins = await tx`insert into notifications (user_id, title, body, url)
      select id, 'Institución por revisar', ${i.name}, '/panel/admin' from users where role = 'admin' returning user_id`;
    for (const a of await tx`select email from users where id = any(${admins.map((x) => x.user_id)}::uuid[])`)
      await queueEmail(tx, a.email, { title: "Institución por revisar", body: `${i.name} pidió acceso a Pulso Civil.`, url: "/panel/admin" });
    return u!.id as string;
  });
  if (!id) return { message: "Ese correo ya tiene una cuenta. Ingresa o recupera tu contraseña.", values };
  after(() => deliver());
  await startSession(id);
  redirect("/panel/espera");
}

export async function askReset(_: FormState, d: FormData): Promise<FormState> {
  const email = str(d, "email").trim().toLowerCase().slice(0, 200);
  if (!(await allow("reset", await origin(), 10, 3600)) || !(await allow("reset", sha(email), 3, 3600))) return BUSY;
  const token = randomToken();
  await sql.begin(async (tx) => {
    const [u] = await tx`select id from users where email = ${email}`;
    if (!u) return;
    await tx`insert into password_resets (token_hash, user_id, expires_at) values (${sha(token)}, ${u.id}, now() + interval '30 minutes')`;
    await queueEmail(tx, email, { title: "Cambia tu contraseña", body: "Abre este enlace para elegir una contraseña nueva. Vale 30 minutos y sirve una sola vez.", url: `/recuperar#${token}` });
  });
  after(() => deliver());
  return { ok: true, message: "Si ese correo tiene una cuenta, le enviamos un enlace. Revisa también el correo no deseado." };
}
export async function reset(_: FormState, d: FormData): Promise<FormState> {
  const p = password.safeParse(str(d, "password"));
  if (!p.success) return { message: p.error.issues[0]!.message };
  if (!(await allow("reset-use", await origin(), 20, 3600))) return BUSY;
  const hash = await hashPassword(p.data);
  const ok = await sql.begin(async (tx) => {
    const [r] = await tx`delete from password_resets where token_hash = ${sha(str(d, "token"))} and expires_at > now() returning user_id`;
    if (!r) return false;
    await tx`update users set password_hash = ${hash} where id = ${r.user_id}`;
    await tx`delete from sessions where user_id = ${r.user_id}`;
    await tx`delete from password_resets where user_id = ${r.user_id}`;
    return true;
  });
  return ok ? { ok: true, message: "Contraseña cambiada. Ya puedes ingresar." } : { message: "El enlace venció o ya se usó. Pide otro." };
}

const ACTIONS = ["tomar", "soltar", "resolver", "cancelar", "ocultar", "mostrar", "fotos"] as const satisfies readonly StaffAction[];
export async function changeRequest(_: FormState, d: FormData): Promise<FormState> {
  const user = await requireStaff();
  const p = z.object({ id: z.uuid(), action: z.enum(ACTIONS), note: z.string().trim().max(300) }).safeParse({ id: str(d, "id"), action: str(d, "action"), note: str(d, "note") });
  if (!p.success) return { message: "No se entendió la acción" };
  const problem = await staffAction(p.data.id, p.data.action, user, p.data.note);
  revalidatePath("/panel", "layout");
  after(() => deliver());
  return problem ? { message: problem } : { ok: true, message: "Guardado" };
}
export async function reviewInstitution(d: FormData) {
  await requireAdmin();
  const p = z.object({ id: z.uuid(), status: z.enum(["approved", "suspended"]) }).parse({ id: str(d, "id"), status: str(d, "status") });
  await sql.begin(async (tx) => {
    const [i] = await tx`update institutions set status = ${p.status}, approved_at = case when ${p.status} = 'approved' then now() else approved_at end
      where id = ${p.id} and status <> ${p.status} returning name, email`;
    if (i && p.status === "approved") await queueEmail(tx, i.email, { title: "Tu institución ya tiene acceso", body: `${i.name} ya puede ver los contactos y hacerse cargo de ayudas.`, url: "/panel" });
    if (p.status === "suspended") await tx`delete from sessions where user_id in (select id from users where institution_id = ${p.id})`;
  });
  revalidatePath("/panel/admin");
  after(() => deliver());
}
export async function reviewPlace(d: FormData) {
  await requireAdmin();
  const id = z.coerce.number().int().parse(d.get("id"));
  if (str(d, "action") === "aprobar") await sql`update places set approved = true, source = 'Comunidad, revisado' where id = ${id}`;
  else await sql`update places set source = 'Comunidad, descartado' where id = ${id} and not approved`;
  revalidatePath("/panel/admin");
}
export async function markRead() {
  const u = await requireUser();
  await sql`update notifications set read_at = now() where user_id = ${u.id} and read_at is null`;
  revalidatePath("/panel", "layout");
}
