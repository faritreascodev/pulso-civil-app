import "server-only";
import { randomInt } from "node:crypto";
import sharp from "sharp";
import { NEEDS, type Group, type Need, type Status, type Urgency } from "./catalog";
import { sql, type Tx } from "./db";
import { queueDigests, queuePush } from "./outbox";
import type { RequestInput } from "./schemas";
import { sha, sign } from "./security";
import type { User } from "./session";
import { firstName, publicPoint, redact } from "./text";

const ALPHABET = "23456789ABCDEFGHJKMNPQRSTVWXYZ";
const newCode = () => Array.from({ length: 6 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
export const needList = (needs: Need[]) => needs.map((n) => NEEDS[n]).join(", ");
export const addEvent = (tx: Tx, requestId: string, kind: string, actor: string, user?: User | null, note = "") =>
  tx`insert into request_events (request_id, kind, actor, user_id, institution_id, note)
     values (${requestId}, ${kind}, ${actor}, ${user?.id ?? null}, ${user?.institution_id ?? null}, ${note})`;

/** Publica una ayuda. Repetir la misma clave devuelve la misma ayuda, nunca otra. */
export async function createRequest(input: RequestInput) {
  const token = sign("request", input.clientKey);
  const created = await sql.begin(async (tx) => {
    let placeId = input.placeId, parishId: number | null = null, placeName = input.placeName;
    let point = input.lat != null ? { lat: input.lat, lng: input.lng } : null;
    if (placeId) {
      const [p] = await tx`select name, parish_id, lat, lng from places where id = ${placeId} and canton_id = ${input.cantonId}`;
      if (!p) return null;
      parishId = p.parish_id; placeName = p.name;
      if (!point && p.lat != null) point = { lat: p.lat, lng: p.lng };
    } else {
      // Un barrio que falta entra como sugerencia y lo revisa la administración.
      const [p] = await tx`
        insert into places (canton_id, name, kind, source, approved) values (${input.cantonId}, ${placeName}, 'barrio', 'Comunidad', false)
        on conflict (canton_id, parish_id, name) do update set name = excluded.name returning id`;
      placeId = p!.id;
    }
    const [r] = await tx<{ id: string; code: string }[]>`
      insert into requests (code, client_key, token_hash, needs, urgency, people, groups, details, name, phone,
        canton_id, parish_id, place_id, reference, lat, lng, accuracy)
      values (${newCode()}, ${input.clientKey}, ${sha(token)}, ${input.needs}, ${input.urgency}, ${input.people}, ${input.groups},
        ${input.details}, ${input.name}, ${input.phone}, ${input.cantonId}, ${parishId}, ${placeId}, ${input.reference},
        ${point?.lat ?? null}, ${point?.lng ?? null}, ${input.lat != null ? Math.round(input.accuracy ?? 0) : null})
      on conflict (client_key) do nothing returning id, code`;
    if (!r) return tx<{ id: string; code: string }[]>`select id, code from requests where client_key = ${input.clientKey}`.then((x) => x[0]!);
    await addEvent(tx, r.id, "publicada", "Comunidad");
    await announce(tx, r.id, r.code, input, placeName);
    return r;
  });
  return created && { ...created, token };
}

async function announce(tx: Tx, id: string, code: string, input: RequestInput, place: string) {
  const title = input.urgency === "hoy" ? `Urgente en ${place}` : `Ayuda nueva en ${place}`;
  const body = `${needList(input.needs)} para ${input.people} ${input.people === 1 ? "persona" : "personas"}`;
  const match = (alias: string) => tx`
    (cardinality(${tx(alias)}.cantons) = 0 or ${input.cantonId} = any(${tx(alias)}.cantons))
    and (cardinality(${tx(alias)}.needs) = 0 or ${tx(alias)}.needs && ${input.needs}::text[])`;
  const users = await tx`
    insert into notifications (user_id, title, body, url)
    select u.id, ${title}, ${body}, ${`/panel/${id}`} from users u join institutions i on i.id = u.institution_id
    where i.status = 'approved' and ${match("i")} returning user_id`;
  const staff = await tx`select id from push_subscriptions where user_id = any(${users.map((u) => u.user_id)}::uuid[])`;
  const helpers = await tx`select p.id from push_subscriptions p where p.user_id is null and p.request_id is null and ${match("p")}`;
  await queuePush(tx, staff.map((s) => s.id), { title, body, url: `/panel/${id}` });
  await queuePush(tx, helpers.map((s) => s.id), { title, body, url: `/ayuda/${code}` });
  const institutions = await tx`select i.id from institutions i where i.status = 'approved' and ${match("i")}`;
  await queueDigests(tx, institutions.map((i) => i.id));
}

/** Avisa a quien pidió la ayuda, si activó las notificaciones. */
export async function tellRequester(tx: Tx, requestId: string, title: string, body: string) {
  const subs = await tx`select id from push_subscriptions where request_id = ${requestId}`;
  await queuePush(tx, subs.map((s) => s.id), { title, body, url: "/mis-ayudas" });
}

export const MAX_PHOTOS = 3;
export class PhotoError extends Error {}
/** Recodifica la foto: elimina EXIF y GPS, y descarta lo que no sea una imagen normal. */
export async function addPhoto(token: string, clientKey: string, bytes: Buffer) {
  const [r] = await sql`select id from requests where token_hash = ${sha(token)} and purged_at is null`;
  if (!r) throw new PhotoError("No encontramos la ayuda");
  let image: Buffer, thumb: Buffer;
  try {
    const source = sharp(bytes, { limitInputPixels: 40_000_000, failOn: "error" });
    if (!["jpeg", "png", "webp"].includes((await source.metadata()).format ?? "")) throw new Error("formato");
    image = await source.clone().rotate().resize(1600, 1600, { fit: "inside", withoutEnlargement: true }).webp({ quality: 76 }).toBuffer();
    thumb = await sharp(image).resize(320, 240, { fit: "cover" }).webp({ quality: 68 }).toBuffer();
  } catch {
    throw new PhotoError("No pudimos leer esa foto. Prueba con otra en JPG o PNG.");
  }
  await sql.begin(async (tx) => {
    await tx`select 1 from requests where id = ${r.id} for update`;
    const [n] = await tx`select count(*)::int as n from request_photos where request_id = ${r.id} and client_key <> ${clientKey}`;
    if (n!.n >= MAX_PHOTOS) throw new PhotoError(`Puedes subir hasta ${MAX_PHOTOS} fotos`);
    await tx`insert into request_photos (request_id, client_key, image, thumb) values (${r.id}, ${clientKey}, ${image}, ${thumb}) on conflict (client_key) do nothing`;
  });
}

export type BoardItem = {
  id: string; code: string; needs: Need[]; urgency: Urgency; people: number; details: string; name: string;
  canton: string; place: string; parish: string | null; status: Status; created_at: Date; institution: string | null;
  offers: number; photo: string | null; point: { lat: number; lng: number } | null;
};
export type BoardFilter = { canton?: number; need?: Need; status?: Status; urgency?: Urgency; q?: string; before?: Date; limit?: number; code?: string };

/** Única puerta de salida pública: aquí se recortan nombre, texto y ubicación. */
export async function publicBoard(f: BoardFilter): Promise<BoardItem[]> {
  const rows = await sql`
    select r.id, r.code, r.needs, r.urgency, r.people, r.details, r.name, r.lat, r.lng, r.status, r.created_at,
      c.name as canton, p.name as parish, coalesce(l.name, '') as place, i.name as institution,
      (select count(*)::int from offers o where o.request_id = r.id) as offers,
      case when r.photos_ok then (select ph.id from request_photos ph where ph.request_id = r.id order by ph.created_at limit 1) end as photo
    from requests r join cantons c on c.id = r.canton_id left join parishes p on p.id = r.parish_id
      left join places l on l.id = r.place_id left join institutions i on i.id = r.institution_id
    where not r.hidden
      ${f.code ? sql`and r.code = ${f.code}` : f.status ? sql`and r.status = ${f.status}` : sql`and r.status in ('abierta', 'en_camino')`}
      ${f.canton ? sql`and r.canton_id = ${f.canton}` : sql``} ${f.need ? sql`and r.needs @> ${[f.need]}` : sql``}
      ${f.urgency ? sql`and r.urgency = ${f.urgency}` : sql``} ${f.q ? sql`and l.name ilike ${`%${f.q.replace(/[%_\\]/g, "\\$&")}%`}` : sql``}
      ${f.before ? sql`and r.created_at < ${f.before}` : sql``}
    order by r.created_at desc limit ${f.limit ?? 30}`;
  return rows.map((r) => ({
    id: r.id, code: r.code, needs: r.needs, urgency: r.urgency, people: r.people, status: r.status, created_at: r.created_at,
    canton: r.canton, parish: r.parish, place: redact(r.place), institution: r.institution, offers: r.offers, photo: r.photo,
    details: redact(r.details), name: redact(firstName(r.name)), point: publicPoint(r.lat, r.lng),
  }));
}

export type FullRequest = Omit<BoardItem, "point" | "photo" | "name"> & {
  name: string | null; phone: string | null; groups: Group[]; reference: string; lat: number | null; lng: number | null; accuracy: number | null;
  hidden: boolean; photos_ok: boolean; institution_id: string | null; photos: string[];
};
export async function fullRequest(where: { id: string } | { token: string }): Promise<FullRequest | null> {
  const [r] = await sql<FullRequest[]>`
    select r.id, r.code, r.needs, r.urgency, r.people, r.groups, r.details, r.name, r.phone, r.reference, r.lat, r.lng, r.accuracy,
      r.status, r.hidden, r.photos_ok, r.created_at, r.institution_id, c.name as canton, p.name as parish, coalesce(l.name, '') as place,
      i.name as institution, (select count(*)::int from offers o where o.request_id = r.id) as offers,
      array(select ph.id from request_photos ph where ph.request_id = r.id order by ph.created_at) as photos
    from requests r join cantons c on c.id = r.canton_id left join parishes p on p.id = r.parish_id
      left join places l on l.id = r.place_id left join institutions i on i.id = r.institution_id
    where ${"id" in where ? sql`r.id = ${where.id}` : sql`r.token_hash = ${sha(where.token)}`}`;
  return r ?? null;
}
