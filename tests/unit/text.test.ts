import { describe, expect, it } from "vitest";
import geo from "../../data/geo.json";
import { ago, duration, ecuadorMobile, firstName, normalize, publicPoint, redact } from "@/lib/text";

describe("celular de Ecuador", () => {
  it.each(["0991234567", "099 123 4567", "+593 99 123 4567", "00593991234567", "991234567"])("acepta %s", (v) => expect(ecuadorMobile(v)).toBe("593991234567"));
  it.each(["", "062712345", "12345", "09912345678", "+57 3001234567"])("rechaza %s", (v) => expect(ecuadorMobile(v)).toBeNull());
});
describe("lo público no identifica", () => {
  it("oculta teléfonos, cédulas y correos", () => {
    const t = redact("Llama al 099 123 4567 o +593-99-123-4567, cédula 0801234567, ana@correo.com. Somos 12 en 3 casas.");
    expect(t).not.toMatch(/\d{4}|@/);
    expect(t).toContain("Somos 12 en 3 casas");
  });
  it("deja solo el primer nombre", () => { expect(firstName("  Rosa María Quiñónez ")).toBe("Rosa"); expect(firstName(null)).toBe("Alguien"); });
  it("mueve el punto, siempre al mismo lugar", () => {
    const a = publicPoint(0.95921, -79.65391)!, b = publicPoint(0.95935, -79.65399)!;
    expect(a).toEqual(b);
    expect(a).not.toEqual({ lat: 0.95921, lng: -79.65391 });
    expect(Math.abs(a.lat - 0.95921)).toBeLessThan(0.0016);
    expect(publicPoint(null, null)).toBeNull();
  });
});
it("busca sin tildes ni mayúsculas", () => expect(normalize("Barrio ÑUÑO, Quinindé")).toBe("barrio nuno quininde"));
it("escribe tiempos cortos", () => {
  const now = new Date("2026-12-26T12:00:00Z");
  expect(ago(new Date("2026-12-26T11:59:40Z"), now)).toBe("hace un momento");
  expect(ago(new Date("2026-12-25T11:00:00Z"), now)).toBe("hace 1 día");
  expect(duration(null)).toBe("Sin datos"); expect(duration(90)).toBe("1,5 h");
});
describe("catálogo de lugares", () => {
  it("cubre los siete cantones y sus 64 parroquias", () => {
    expect(geo.cantons.map((c) => c.name).sort()).toEqual(["Atacames", "Eloy Alfaro", "Esmeraldas", "Muisne", "Quinindé", "Rioverde", "San Lorenzo"]);
    expect(geo.parishes).toHaveLength(64);
    for (const c of geo.cantons) expect(geo.places.filter((p) => p.canton === c.id).length).toBeGreaterThan(40);
  });
  it("cada lugar cae en una parroquia de su cantón", () => {
    const canton = new Map(geo.parishes.map((p) => [p.id, p.canton]));
    for (const p of [...geo.places, ...geo.streets]) expect(canton.get(p.parish), p.name).toBe(p.canton);
  });
});
