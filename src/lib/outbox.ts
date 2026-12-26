import "server-only";
import nodemailer, { type Transporter } from "nodemailer";
import * as webpush from "web-push";
import { sql, type Tx } from "./db";

export type Message = { title: string; body: string; url: string };
const MAX_ATTEMPTS = 8;

export const queuePush = (tx: Tx, subscriptions: string[], m: Message) =>
  subscriptions.length
    ? tx`insert into outbox (channel, target, payload) select 'push', unnest(${subscriptions}::text[]), ${tx.json(m)}`
    : null;
export const queueEmail = (tx: Tx, to: string, m: Message) =>
  tx`insert into outbox (channel, target, payload) values ('email', ${to}, ${tx.json(m)})`;
/** Un correo por institución cada 30 minutos como máximo, con todo lo acumulado. */
export const queueDigests = (tx: Tx, institutionIds: string[]) =>
  institutionIds.length
    ? tx`insert into outbox (channel, target, payload, dedupe, next_at)
         select 'digest', i.id::text, '{}', 'digest:' || i.id, greatest(now(), coalesce(i.last_digest_at + interval '30 minutes', now()))
         from institutions i where i.id = any(${institutionIds}::uuid[])
         on conflict (dedupe) where status = 'pending' do nothing`
    : null;

type Row = { id: string; channel: "push" | "email" | "digest"; target: string; payload: Message; attempts: number };
const link = (path: string) => new URL(path, process.env.APP_URL ?? "http://localhost:3000").href;

let mailer: Transporter | undefined;
async function email(to: string, m: Message) {
  mailer ??= nodemailer.createTransport(process.env.SMTP_URL, { from: process.env.MAIL_FROM });
  await mailer.sendMail({ to, subject: m.title, text: `${m.body}\n\n${link(m.url)}\n\nPulso Civil` });
}
/** Devuelven false cuando ya no hay a quién avisar. */
async function push(id: string, m: Message): Promise<boolean> {
  const [s] = await sql`select endpoint, p256dh, auth from push_subscriptions where id = ${id}`;
  if (!s) return false;
  try {
    await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(m), {
      TTL: 6 * 3600, timeout: 10_000,
      vapidDetails: { subject: process.env.VAPID_SUBJECT!, publicKey: process.env.VAPID_PUBLIC_KEY!, privateKey: process.env.VAPID_PRIVATE_KEY! },
    });
    return true;
  } catch (e) {
    const status = (e as { statusCode?: number }).statusCode;
    if (status !== 404 && status !== 410) throw e;
    await sql`delete from push_subscriptions where id = ${id}`; // El navegador anuló la suscripción.
    return false;
  }
}
async function digest(institutionId: string): Promise<boolean> {
  const [i] = await sql`
    select i.email, i.last_digest_at, count(r.id)::int as total, count(r.id) filter (where r.urgency = 'hoy')::int as urgent
    from institutions i left join requests r on r.status = 'abierta' and not r.hidden
      and r.created_at > coalesce(i.last_digest_at, now() - interval '1 day')
      and (cardinality(i.cantons) = 0 or r.canton_id = any(i.cantons)) and (cardinality(i.needs) = 0 or r.needs && i.needs)
    where i.id = ${institutionId} and i.status = 'approved' group by i.id`;
  if (!i?.total) return false;
  await email(i.email, {
    title: i.total === 1 ? "Hay una ayuda nueva en tu zona" : `Hay ${i.total} ayudas nuevas en tu zona`,
    body: i.urgent ? `${i.urgent} ${i.urgent === 1 ? "se necesita" : "se necesitan"} hoy mismo. Entra al panel para ver el contacto.` : "Entra al panel para ver el contacto.",
    url: "/panel",
  });
  await sql`update institutions set last_digest_at = now() where id = ${institutionId}`;
  return true;
}

/** Envía lo pendiente. El arrendamiento de 2 min evita envíos dobles y recupera procesos caídos. */
export async function deliver(limit = 50) {
  const rows = await sql<Row[]>`
    update outbox set attempts = attempts + 1, next_at = now() + interval '2 minutes'
    where id in (select id from outbox where status = 'pending' and next_at <= now() order by next_at limit ${limit} for update skip locked)
    returning id, channel, target, payload, attempts`;
  let sent = 0;
  const one = async (r: Row) => {
    try {
      let done = true;
      if (r.channel === "push") done = await push(r.target, r.payload);
      else if (r.channel === "email") await email(r.target, r.payload);
      else done = await digest(r.target);
      await sql`update outbox set status = ${done ? "sent" : "skipped"}, sent_at = ${done ? sql`now()` : null}, last_error = null where id = ${r.id}`;
      if (done) sent++;
    } catch (e) {
      const code = String((e as { statusCode?: number }).statusCode ?? (e as { code?: string }).code ?? "error").slice(0, 40);
      const wait = Math.min(3600, 15 * 2 ** r.attempts);
      await sql`update outbox set last_error = ${code}, status = ${r.attempts >= MAX_ATTEMPTS ? "failed" : "pending"},
        next_at = now() + make_interval(secs => ${wait}) where id = ${r.id}`;
      console.error(JSON.stringify({ event: "notice_failed", channel: r.channel, code, attempts: r.attempts }));
    }
  };
  for (let i = 0; i < rows.length; i += 10) await Promise.all(rows.slice(i, i + 10).map(one));
  return { taken: rows.length, sent };
}
