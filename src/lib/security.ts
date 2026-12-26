import "server-only";
import { createHash, createHmac, randomBytes, scrypt as scryptCb, timingSafeEqual, type ScryptOptions } from "node:crypto";
import { headers } from "next/headers";
import { sql } from "./db";

function secret() {
  const s = process.env.APP_SECRET;
  if (!s || s.length < 32) throw new Error("APP_SECRET debe tener al menos 32 caracteres");
  return s;
}
export const sha = (s: string) => createHash("sha256").update(s).digest("hex");
export const sign = (scope: string, value: string) => createHmac("sha256", secret()).update(`${scope}\0${value}`).digest("base64url");
export const randomToken = () => randomBytes(32).toString("base64url");
export const sameSecret = (a: string, b: string) => timingSafeEqual(Buffer.from(sha(a)), Buffer.from(sha(b)));

const COST: ScryptOptions = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const scrypt = (pw: string, salt: Buffer) =>
  new Promise<Buffer>((ok, no) => scryptCb(pw.normalize("NFKC"), salt, 32, COST, (e, k) => (e ? no(e) : ok(k))));
export async function hashPassword(pw: string) {
  const salt = randomBytes(16);
  return `${salt.toString("base64url")}.${(await scrypt(pw, salt)).toString("base64url")}`;
}
const DUMMY = `${"A".repeat(22)}.${"A".repeat(43)}`;
/** Sin cuenta cuesta lo mismo que con cuenta: no revela qué correos existen. */
export async function checkPassword(pw: string, stored: string | undefined) {
  const [salt, key] = (stored ?? DUMMY).split(".") as [string, string];
  const same = timingSafeEqual(await scrypt(pw, Buffer.from(salt, "base64url")), Buffer.from(key, "base64url"));
  return same && stored !== undefined;
}

/** Huella diaria del origen. La IP nunca se guarda. */
export async function origin() {
  const hops = Number(process.env.TRUSTED_PROXIES ?? 0);
  const list = ((await headers()).get("x-forwarded-for") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const ip = hops > 0 ? (list.at(-hops) ?? "desconocida") : "local";
  return sign("origin", `${new Date().toISOString().slice(0, 10)}|${ip}`).slice(0, 24);
}
/** Cuota compartida entre procesos. Devuelve false al superarla. */
export async function allow(action: string, who: string, max: number, seconds: number) {
  const [row] = await sql<{ hits: number }[]>`
    insert into rate_hits (bucket, hits, resets_at) values (${`${action}:${who}`}, 1, now() + make_interval(secs => ${seconds}))
    on conflict (bucket) do update set
      hits = case when rate_hits.resets_at < now() then 1 else rate_hits.hits + 1 end,
      resets_at = case when rate_hits.resets_at < now() then excluded.resets_at else rate_hits.resets_at end
    returning hits`;
  return row!.hits <= max;
}
