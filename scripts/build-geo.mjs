// Genera data/geo.json. Uso: node scripts/build-geo.mjs <carpeta con las descargas>
// Descargas: adm3-esm.geojson (HDX COD-AB), places.json, poi.json y streets.json (Overpass), EC.txt (GeoNames).
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const dir = process.argv[2];
const read = (f) => JSON.parse(readFileSync(join(dir, f), "utf8"));
const key = (s) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

// Nombres con tilde y forma de uso. La fuente oficial viene sin tildes.
const PARISHES = {
  "001": ["Esmeraldas", ["Esmeraldas (ciudad)", "Camarones", "Carlos Concha Torres", "Chinca", "Majua", "San Mateo", "Tabiazo", "Tachina", "Vuelta Larga"]],
  "002": ["Eloy Alfaro", ["Valdez (Limones)", "Anchayacu", "Atahualpa", "Borbón", "La Tola", "Luis Vargas Torres", "Maldonado", "Pampanal de Bolívar", "San Francisco de Ónzole", "Santo Domingo de Ónzole", "Selva Alegre", "Telembí", "Colón Eloy del María", "San José de Cayapas", "Timbiré", "Santa Lucía de las Peñas"]],
  "003": ["Muisne", ["Muisne", "Bolívar", "Daule", "Galera", "Quingue", "Sálima", "San Francisco", "San Gregorio", "San José de Chamanga"]],
  "004": ["Quinindé", ["Rosa Zárate (Quinindé)", "Cube", "Chura", "Malimpia", "Viche", "La Unión"]],
  "005": ["San Lorenzo", ["San Lorenzo", "Alto Tambo", "Ancón", "Calderón", "Carondelet", "5 de Junio", "Concepción", "Mataje", "San Javier de Cachaví", "Santa Rita", "Tambillo", "Tululbí", "Urbina"]],
  "006": ["Atacames", ["Atacames", "La Unión de Atacames", "Súa", "Tonchigüe", "Tonsupa"]],
  "007": ["Rioverde", ["Rioverde", "Chontaduro", "Chumundé", "Lagarto", "Montalvo", "Rocafuerte"]],
};

const inRing = (x, y, r) => {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, yi] = r[i], [xj, yj] = r[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
};
const inside = (x, y, g) =>
  (g.type === "Polygon" ? [g.coordinates] : g.coordinates).some(
    ([outer, ...holes]) => inRing(x, y, outer) && !holes.some((h) => inRing(x, y, h)),
  );
const center = (g) => {
  const rings = (g.type === "Polygon" ? [g.coordinates] : g.coordinates).map((p) => p[0]);
  const ring = rings.sort((a, b) => b.length - a.length)[0];
  const xs = ring.map((p) => p[0]), ys = ring.map((p) => p[1]);
  return [(Math.min(...ys) + Math.max(...ys)) / 2, (Math.min(...xs) + Math.max(...xs)) / 2].map((n) => +n.toFixed(5));
};

const cantons = [], parishes = [];
const shapes = [];
for (const f of read("adm3-esm.geojson").features) {
  const [, , c, p] = f.properties.adm3_pcode.split(".");
  if (!PARISHES[c]) continue; // La Concordia pertenece a Santo Domingo de los Tsáchilas desde 2013.
  const [canton, names] = PARISHES[c];
  if (!cantons.some((x) => x.id === +c)) cantons.push({ id: +c, name: canton });
  const id = +c * 100 + +p;
  const [lat, lng] = center(f.geometry);
  parishes.push({ id, canton: +c, name: names[+p - 1], lat, lng });
  shapes.push({ id, canton: +c, g: f.geometry });
}
const locate = (lat, lng) => shapes.find((s) => inside(lng, lat, s.g));

const KIND = { neighbourhood: "barrio", quarter: "barrio", city: "ciudad", town: "ciudad", village: "recinto", hamlet: "recinto", locality: "sector", island: "isla" };
const places = [];
const near = (a, b) => Math.hypot(a.lat - b.lat, a.lng - b.lng) < 0.03;
const strip = (s) => key(s).replace(/^(barrio|ciudadela|cdla|urbanizacion|recinto|cooperativa|sector) /, "");
function add(p) {
  const twin = places.find((q) => q.canton === p.canton && strip(q.name) === strip(p.name) &&
    (q.lat == null || p.lat == null ? q.parish === p.parish : near(q, p)));
  if (!twin) return places.push(p);
  if (twin.lat == null && p.lat != null) Object.assign(twin, { lat: p.lat, lng: p.lng });
}
for (const line of readFileSync(new URL("../data/barrios.txt", import.meta.url), "utf8").split("\n")) {
  if (!line.trim() || line.startsWith("#")) continue;
  const [canton, parish, source, names] = line.split("|").map((s) => s.trim());
  const c = cantons.find((x) => x.name === canton);
  const p = parishes.find((x) => x.canton === c.id && key(x.name).startsWith(key(parish)));
  if (!p) throw new Error(`Parroquia desconocida: ${canton} / ${parish}`);
  for (const name of names.split(";")) add({ name: name.trim(), kind: "barrio", canton: c.id, parish: p.id, lat: null, lng: null, source });
}
const bad = /^(s\/n|cooperativa|isla|sihabitad|manzana \d+|plantel educativo|campamento.*)$/i;
const point = (e) => e.center ?? { lat: e.lat, lon: e.lon };
for (const e of [...read("places.json").elements, ...read("poi.json").elements.filter((e) => e.tags.landuse)]) {
  const kind = e.tags.landuse ? "barrio" : KIND[e.tags.place];
  const name = e.tags.name.replace(/\s+/g, " ").trim();
  if (!kind || bad.test(name)) continue;
  const { lat, lon } = point(e);
  const s = locate(lat, lon);
  if (s) add({ name, kind, canton: s.canton, parish: s.id, lat: +lat.toFixed(5), lng: +lon.toFixed(5), source: "OpenStreetMap" });
}
for (const row of readFileSync(join(dir, "EC.txt"), "utf8").split("\n")) {
  const f = row.split("\t");
  if (f[10] !== "08" || f[6] !== "P") continue;
  const [lat, lng] = [+f[4], +f[5]];
  const s = locate(lat, lng);
  if (s) add({ name: f[1], kind: "recinto", canton: s.canton, parish: s.id, lat, lng, source: "GeoNames" });
}

const streets = new Map();
for (const e of read("streets.json").elements) {
  const { lat, lon } = point(e);
  const s = locate(lat, lon);
  const name = e.tags.name.replace(/\s+/g, " ").trim();
  if (!s || name.length < 3) continue;
  const k = `${s.id}|${key(name)}`;
  if (!streets.has(k)) streets.set(k, { name, canton: s.canton, parish: s.id, lat: +lat.toFixed(5), lng: +lon.toFixed(5) });
}

cantons.sort((a, b) => a.name.localeCompare(b.name, "es"));
places.sort((a, b) => a.canton - b.canton || a.name.localeCompare(b.name, "es"));
const out = { cantons, parishes, places, streets: [...streets.values()] };
writeFileSync(new URL("../data/geo.json", import.meta.url), JSON.stringify(out, null, 0).replace(/\},\{/g, "},\n{"));
const by = (l) => cantons.map((c) => `${c.name} ${l.filter((x) => x.canton === c.id).length}`).join(", ");
console.log(`Parroquias ${parishes.length}\nLugares ${places.length}: ${by(places)}\nBarrios ${places.filter((p) => p.kind === "barrio").length}: ${by(places.filter((p) => p.kind === "barrio"))}\nCalles ${streets.size}: ${by([...streets.values()])}`);
