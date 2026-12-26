"use client";
import type { METRICS } from "./schemas";

/** crypto.randomUUID solo existe en HTTPS; esto también sirve al probar por red local. */
export function uuid() {
  if (crypto.randomUUID) return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6]! & 15) | 64; b[8] = (b[8]! & 63) | 128;
  const h = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
export const load = <T,>(key: string, fallback: T): T => {
  try { return JSON.parse(localStorage.getItem(key) ?? "") as T; } catch { return fallback; }
};
export const save = (key: string, value: unknown) => {
  try { if (value === null) localStorage.removeItem(key); else localStorage.setItem(key, JSON.stringify(value)); } catch { /* Sin almacenamiento el envío funciona igual. */ }
};

export type ApiError = { message: string; fields?: Record<string, string>; offline?: boolean };
export async function api<T>(url: string, body: unknown, method = "POST"): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(25_000) });
  } catch {
    throw { message: "No hay señal o la conexión es muy lenta.", offline: true } satisfies ApiError;
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw { message: data.message ?? "Algo falló de nuestro lado. Intenta otra vez.", fields: data.fields, offline: res.status >= 500 } satisfies ApiError;
  return data as T;
}

let visit = "";
/** Cuenta pasos de uso. El identificador vive solo mientras la página está abierta. */
export function measure(name: (typeof METRICS)[number], cantonId: number | null = null) {
  visit ||= uuid();
  void fetch("/api/medir", { method: "POST", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, visit, cantonId }) }).catch(() => {});
}

export const KEYS = { mine: "pulso:mis-ayudas", draft: "pulso:borrador", me: "pulso:contacto" };
export type Mine = { code: string; token: string };
