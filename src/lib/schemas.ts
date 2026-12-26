import { z } from "zod";
import { FLAG_REASONS, GROUPS, KINDS, NEED_KEYS, URGENCY, keysOf } from "./catalog";
import { ecuadorMobile } from "./text";

const text = (max: number) => z.string().transform((s) => s.replace(/\s+/g, " ").trim()).pipe(z.string().max(max, `Máximo ${max} caracteres`));
const required = (max: number, message: string) => text(max).pipe(z.string().min(2, message));
const phone = z.string().transform((v, ctx) => {
  const ok = ecuadorMobile(v);
  if (ok) return ok;
  ctx.addIssue({ code: "custom", message: "Escribe un celular de Ecuador, por ejemplo 0991234567" });
  return z.NEVER;
});
const email = z.string().trim().toLowerCase().pipe(z.email("Escribe un correo válido"));
const cantonId = z.coerce.number().int().min(1).max(7);
export const password = z.string().min(12, "Usa al menos 12 caracteres").max(200);

/** Caja aproximada de la provincia: descarta ubicaciones de otro lugar. */
export const inProvince = (lat: number, lng: number) => lat > -0.2 && lat < 1.6 && lng > -80.4 && lng < -78.3;

export const requestInput = z
  .object({
    clientKey: z.uuid(),
    needs: z.array(z.enum(NEED_KEYS)).min(1, "Elige al menos una ayuda").max(6, "Elige hasta 6").transform((a) => [...new Set(a)]),
    urgency: z.enum(keysOf(URGENCY), "Elige para cuándo"),
    people: z.coerce.number("Indica cuántas personas").int().min(1, "Indica cuántas personas").max(5000, "Máximo 5000"),
    groups: z.array(z.enum(keysOf(GROUPS))).max(4).default([]),
    details: text(400).default(""),
    name: required(80, "Escribe tu nombre"),
    phone,
    cantonId: z.coerce.number("Elige el cantón").int().min(1, "Elige el cantón").max(7),
    placeId: z.number().int().positive().nullable().default(null),
    placeName: text(80).default(""),
    reference: text(140).default(""),
    lat: z.number().nullable().default(null),
    lng: z.number().nullable().default(null),
    accuracy: z.number().min(0).max(1e6).nullable().default(null),
  })
  .superRefine((v, ctx) => {
    if (!v.placeId && v.placeName.length < 2)
      ctx.addIssue({ code: "custom", path: ["placeName"], message: "Escribe el barrio, recinto o sector" });
    if ((v.lat == null) !== (v.lng == null) || (v.lat != null && v.lng != null && !inProvince(v.lat, v.lng)))
      ctx.addIssue({ code: "custom", path: ["lat"], message: "La ubicación está fuera de Esmeraldas. Quítala o corrígela" });
    if (v.needs.includes("otra") && v.details.length < 5)
      ctx.addIssue({ code: "custom", path: ["details"], message: "Cuenta qué otra ayuda necesitan" });
  });
export type RequestInput = z.infer<typeof requestInput>;

export const offerInput = z.object({
  clientKey: z.uuid(), name: required(80, "Escribe tu nombre"), phone, message: text(300).default(""),
});
export const flagInput = z.object({ reason: z.enum(keysOf(FLAG_REASONS)) });
export const institutionInput = z.object({
  name: required(120, "Escribe el nombre de la institución"),
  kind: z.enum(keysOf(KINDS), "Elige el tipo"),
  contactName: required(80, "Escribe quién es el contacto"),
  phone, email, about: text(400).default(""),
  needs: z.array(z.enum(NEED_KEYS)).default([]),
  cantons: z.array(cantonId).default([]),
  password,
});
export const pushInput = z.object({
  endpoint: z.url().max(1000), p256dh: z.string().max(200), auth: z.string().max(100),
  cantons: z.array(cantonId).default([]), needs: z.array(z.enum(NEED_KEYS)).default([]),
  token: z.string().max(100).optional(), audience: z.enum(["request", "staff", "helper"]),
});
export const METRICS = ["form_open", "form_place", "form_contact", "form_sent", "form_error", "board_view", "offer_sent", "whatsapp_open", "push_on"] as const;
export const metricInput = z.object({ name: z.enum(METRICS), visit: z.uuid(), cantonId: cantonId.nullable().default(null) });

/** Primer mensaje de cada campo, listo para mostrarlo junto a él. */
export function fieldErrors(error: z.ZodError) {
  const out: Record<string, string> = {};
  for (const i of error.issues) out[String(i.path[0] ?? "form")] ??= i.message;
  return out;
}
