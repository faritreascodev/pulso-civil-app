import { randomBytes, scryptSync } from "node:crypto";
/** Mismo formato que src/lib/security.ts. */
export function hashPassword(pw) {
  const salt = randomBytes(16);
  const key = scryptSync(pw.normalize("NFKC"), salt, 32, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
  return `${salt.toString("base64url")}.${key.toString("base64url")}`;
}
