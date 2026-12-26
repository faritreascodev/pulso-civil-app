// Datos ficticios para probar. Se niega a correr fuera del modo de demostración o sobre datos existentes.
import { randomBytes, randomUUID } from "node:crypto";
import { sql } from "./db.mjs";
import { hashPassword } from "./password.mjs";
if (process.env.DEMO_MODE !== "true") throw new Error("Solo con DEMO_MODE=true");
const [{ n }] = await sql`select count(*)::int as n from requests`;
if (n) { console.log("Ya hay ayudas. No se cambió nada."); await sql.end(); process.exit(); }

let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const pick = (l) => l[Math.floor(rnd() * l.length)];
const PASSWORD = "esmeraldas-demo-local";
const hash = hashPassword(PASSWORD);
const TEXTS = {
  agua: ["Se dañó la bomba y no llega el tanquero.", "Llevamos tres días sin agua limpia."], comida: ["Se mojó todo lo que había en la cocina.", "Cocinamos juntas cuatro familias."],
  medicinas: ["Falta medicina para la presión.", ""], salud: ["Hay varias personas con fiebre.", ""], albergue: ["El agua llegó a la cama y no podemos volver todavía."], ropa: ["Perdimos los colchones y la ropa de los niños."],
  higiene: ["Faltan pañales talla M y jabón."], limpieza: ["Queda lodo hasta la rodilla en dos cuartos.", "Necesitamos palas y manos."], transporte: ["La vía está cortada y hay que sacar cosas."], construccion: ["El viento se llevó seis hojas de zinc."], mascotas: ["Dos perros quedaron en la terraza."], otra: ["Buscamos un generador prestado por dos días."],
};
await sql.begin(async (tx) => {
  await tx`insert into users (name, email, password_hash, role) values ('Admin Demo', 'admin@example.test', ${hash}, 'admin')`;
  const inst = [];
  for (const [name, kind, cantons, needs, status] of [
    ["Fundación Marea (ficticia)", "ong", [1, 6], [], "approved"], ["Parroquia San Ficticio", "iglesia", [4], ["comida", "ropa", "higiene"], "approved"],
    ["Brigada Río Verde (ficticia)", "barrial", [7, 2], ["limpieza", "transporte", "agua"], "approved"], ["Ferretería Ejemplo", "empresa", [], ["construccion"], "pending"],
  ]) {
    const email = `${name.split(" ")[0].normalize("NFD").replace(/[^A-Za-z]/g, "").toLowerCase()}@example.test`;
    const [i] = await tx`insert into institutions (name, kind, contact_name, phone, email, about, cantons, needs, status, approved_at)
      values (${name}, ${kind}, 'Contacto Demo', '593990000000', ${email}, 'Institución de ejemplo.', ${cantons}, ${needs}, ${status}, ${status === "approved" ? new Date() : null}) returning id, name`;
    await tx`insert into users (institution_id, name, email, password_hash, role) values (${i.id}, 'Contacto Demo', ${email}, ${hash}, 'member')`;
    if (status === "approved") inst.push(i);
  }
  const places = await tx`select id, canton_id, parish_id, lat, lng from places where approved and (kind in ('barrio', 'ciudad') or random() < 0.12) order by id`;
  const weight = { 1: 5, 6: 3, 4: 3, 3: 2, 2: 2, 5: 2, 7: 1 };
  const bag = places.flatMap((p) => Array(weight[p.canton_id]).fill(p));
  for (let i = 0; i < 260; i++) {
    const p = pick(bag), needs = [...new Set([pick(["agua", "comida", "limpieza", "albergue", "ropa", "agua", "comida"]), ...(rnd() < 0.55 ? [pick(Object.keys(TEXTS))] : [])])];
    const age = Math.floor(rnd() ** 1.6 * 29 * 1440) + 4, created = new Date(Date.now() - age * 60000);
    const chance = Math.min(0.85, 0.15 + age / 14000), roll = rnd();
    const status = roll < chance ? "resuelta" : roll < chance + 0.12 ? "en_camino" : "abierta";
    const respond = new Date(created.getTime() + Math.min(age * 0.5, 20 + rnd() * 600) * 60000), closed = new Date(respond.getTime() + Math.min(age * 0.45, 60 + rnd() * 2400) * 60000);
    const team = status === "abierta" ? null : pick(inst);
    const [r] = await tx`insert into requests (code, client_key, token_hash, needs, urgency, people, groups, details, name, phone, canton_id, parish_id, place_id, lat, lng, status, institution_id, created_at, first_response_at, taken_at, closed_at)
      values (${"D" + String(i).padStart(5, "2").replace(/[01]/g, "Z") + ""}, ${randomUUID()}, ${randomBytes(16).toString("hex")}, ${needs}, ${pick(["hoy", "hoy", "semana", "puede_esperar"])}, ${1 + Math.floor(rnd() ** 2 * 14)}, ${rnd() < 0.4 ? [pick(["ninos", "mayores", "discapacidad", "embarazo"])] : []},
        ${pick(TEXTS[needs[0]])}, ${pick(["Rosa", "Luis", "Carmen", "Jairo", "Nelly", "Washington", "Yadira", "Kevin"]) + " Ejemplo"}, '593990000000', ${p.canton_id}, ${p.parish_id}, ${p.id}, ${p.lat}, ${p.lng},
        ${status}, ${team?.id ?? null}, ${created}, ${team ? respond : null}, ${team ? respond : null}, ${status === "resuelta" ? closed : null}) on conflict (code) do nothing returning id`;
    if (!r) continue;
    await tx`insert into request_events (request_id, kind, actor, at) values (${r.id}, 'publicada', 'Comunidad', ${created})`;
    if (team) await tx`insert into request_events (request_id, kind, actor, institution_id, at) values (${r.id}, 'tomar', ${team.name}, ${team.id}, ${respond})`;
    if (status === "resuelta") await tx`insert into request_events (request_id, kind, actor, institution_id, at) values (${r.id}, 'resolver', ${team.name}, ${team.id}, ${closed})`;
  }
});
const [t] = await sql`select count(*)::int as n from requests`;
console.log(`${t.n} ayudas ficticias.\nCuentas: admin@example.test, fundacion@example.test, parroquia@example.test, brigada@example.test\nContraseña: ${PASSWORD}`);
await sql.end();
