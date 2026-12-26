export const normalize = (s: string) =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** Celular ecuatoriano en formato internacional, o null si no es válido. */
export function ecuadorMobile(input: string): string | null {
  const digits = input.replace(/\D/g, "").replace(/^(00)?593/, "").replace(/^0/, "");
  return /^9\d{8}$/.test(digits) ? `593${digits}` : null;
}
export const showPhone = (p: string) => `0${p.slice(3, 5)} ${p.slice(5, 8)} ${p.slice(8)}`;

/** Lo público nunca lleva apellidos, teléfonos, cédulas ni correos. */
export const firstName = (name: string | null) => name?.trim().split(/\s+/)[0] ?? "Alguien";
export const redact = (text: string) =>
  text.replace(/\S+@\S+\.\S+/g, "[correo oculto]").replace(/\+?\d(?:[\s.-]?\d){6,}/g, "[número oculto]");

/** Mueve el punto al centro de una celda de unos 300 m. */
export function publicPoint(lat: number | null, lng: number | null) {
  if (lat == null || lng == null) return null;
  const cell = 0.003;
  const snap = (n: number) => Number(((Math.floor(n / cell) + 0.5) * cell).toFixed(4));
  return { lat: snap(lat), lng: snap(lng) };
}

export function ago(date: Date, now = new Date()) {
  const min = Math.max(0, Math.floor((now.getTime() - date.getTime()) / 60000));
  if (min < 1) return "hace un momento";
  if (min < 60) return `hace ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `hace ${h} h`;
  const d = Math.floor(h / 24);
  return d === 1 ? "hace 1 día" : `hace ${d} días`;
}
export function duration(minutes: number | null) {
  if (minutes == null) return "Sin datos";
  if (minutes < 60) return `${Math.max(1, Math.round(minutes))} min`;
  if (minutes < 60 * 48) return `${(minutes / 60).toLocaleString("es-EC", { maximumFractionDigits: 1 })} h`;
  return `${Math.round(minutes / 1440)} días`;
}
export const dateTime = (d: Date) =>
  d.toLocaleString("es-EC", { timeZone: "America/Guayaquil", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false });
export const number = (n: number) => n.toLocaleString("es-EC");
