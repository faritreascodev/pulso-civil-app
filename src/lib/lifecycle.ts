import "server-only";
import type { Status } from "./catalog";
import { sql, type Tx } from "./db";
import { addEvent, tellRequester } from "./requests";
import { sha } from "./security";
import type { User } from "./session";

export type StaffAction = "tomar" | "soltar" | "resolver" | "cancelar" | "ocultar" | "mostrar" | "fotos";
type Locked = { id: string; status: Status; institution_id: string | null; hidden: boolean };
const OPEN: Status[] = ["abierta", "en_camino"];

const lock = async (tx: Tx, where: { id: string } | { token: string }) =>
  (await tx<Locked[]>`select id, status, institution_id, hidden from requests
    where ${"id" in where ? tx`id = ${where.id}` : tx`token_hash = ${sha(where.token)}`} for update`)[0];

/** Cambia una ayuda desde el panel. Devuelve un mensaje si no se pudo. */
export async function staffAction(id: string, action: StaffAction, user: User, note = ""): Promise<string | null> {
  return sql.begin(async (tx) => {
    const r = await lock(tx, { id });
    if (!r) return "La ayuda ya no existe";
    const admin = user.role === "admin", mine = r.institution_id !== null && r.institution_id === user.institution_id;
    const who = user.institution ?? "Administración";
    switch (action) {
      case "tomar":
        if (admin) return "Solo una institución puede hacerse cargo";
        if (r.status !== "abierta") return mine ? "Tu institución ya la tiene" : "Otra institución ya la tomó o se cerró";
        await tx`update requests set status = 'en_camino', institution_id = ${user.institution_id}, taken_at = now(),
          first_response_at = coalesce(first_response_at, now()) where id = ${id}`;
        await tellRequester(tx, id, "Tu ayuda está en camino", `${who} se hizo cargo. Te contactarán pronto.`);
        break;
      case "soltar":
        if (r.status !== "en_camino" || !(mine || admin)) return "Solo quien la tiene puede soltarla";
        await tx`update requests set status = 'abierta', institution_id = null, taken_at = null where id = ${id}`;
        await tellRequester(tx, id, "Buscamos a alguien más", `${who} no pudo continuar. Tu ayuda vuelve a estar visible.`);
        break;
      case "resolver": case "cancelar":
        if (!OPEN.includes(r.status)) return "Esta ayuda ya está cerrada";
        if (!(admin || mine)) return "Primero hazte cargo de la ayuda";
        await tx`update requests set status = ${action === "resolver" ? "resuelta" : "cancelada"}, closed_at = now() where id = ${id}`;
        await tellRequester(tx, id, action === "resolver" ? "Marcaron tu ayuda como resuelta" : "Cerraron tu ayuda", "Si no es así, ábrela de nuevo desde Mis ayudas.");
        break;
      case "ocultar": case "mostrar":
        if (!admin) return "Solo la administración puede hacerlo";
        await tx`update requests set hidden = ${action === "ocultar"} where id = ${id}`;
        await tx`delete from flags where request_id = ${id}`;
        break;
      case "fotos":
        await tx`update requests set photos_ok = not photos_ok where id = ${id}`;
        break;
    }
    await addEvent(tx, id, action, who, user, note);
    return null;
  });
}

export type OwnerAction = "resuelta" | "cancelada" | "abierta";
export async function ownerAction(token: string, action: OwnerAction): Promise<string | null> {
  return sql.begin(async (tx) => {
    const r = await lock(tx, { token });
    if (!r) return "No encontramos esa ayuda";
    if (action === "abierta" ? OPEN.includes(r.status) : !OPEN.includes(r.status)) return "Esa ayuda ya cambió. Actualiza la página";
    if (action === "abierta") {
      const [kept] = await tx`update requests set status = 'abierta', closed_at = null, institution_id = null, taken_at = null
        where id = ${r.id} and purged_at is null returning id`;
      if (!kept) return "Ya borramos los datos de esa ayuda. Publica una nueva";
    } else await tx`update requests set status = ${action}, closed_at = now() where id = ${r.id}`;
    await addEvent(tx, r.id, `dueno_${action}`, "Quien pidió la ayuda");
    return null;
  });
}

/** Tareas periódicas: vence lo abandonado y borra los datos personales de lo cerrado. */
export async function housekeeping() {
  const expired = await sql`
    with old as (update requests set status = 'vencida', closed_at = now()
      where status = 'abierta' and created_at < now() - interval '21 days'
        and not exists (select 1 from request_events e where e.request_id = requests.id and e.at > now() - interval '21 days') returning id)
    insert into request_events (request_id, kind, actor) select id, 'vencida', 'Sistema' from old returning id`;
  const purged = await sql.begin(async (tx) => {
    const rows = await tx`update requests set name = null, phone = null, details = '', reference = '', groups = '{}',
        lat = round(lat::numeric, 2), lng = round(lng::numeric, 2), accuracy = null, photos_ok = false, purged_at = now()
      where purged_at is null and closed_at < now() - interval '60 days' returning id`;
    const ids = rows.map((r) => r.id);
    await tx`delete from request_photos where request_id = any(${ids}::uuid[])`;
    await tx`delete from offers where request_id = any(${ids}::uuid[])`;
    await tx`delete from push_subscriptions where request_id = any(${ids}::uuid[])`;
    return ids.length;
  });
  await sql`delete from outbox where status <> 'pending' and created_at < now() - interval '30 days'`;
  await sql`delete from rate_hits where resets_at < now()`;
  await sql`delete from password_resets where expires_at < now()`;
  return { expired: expired.length, purged };
}
