import { readFileSync, readdirSync } from "node:fs";
import { sql } from "./db.mjs";

const root = new URL("../", import.meta.url);
await sql.begin(async (tx) => {
  await tx`select pg_advisory_xact_lock(4207)`;
  await tx`create table if not exists migrations (name text primary key, at timestamptz not null default now())`;
  const done = new Set((await tx`select name from migrations`).map((r) => r.name));
  for (const name of readdirSync(new URL("db/migrations/", root)).sort()) {
    if (done.has(name)) continue;
    await tx.unsafe(readFileSync(new URL(`db/migrations/${name}`, root), "utf8"));
    await tx`insert into migrations (name) values (${name})`;
    console.log("Aplicada", name);
  }
  const geo = JSON.parse(readFileSync(new URL("data/geo.json", root), "utf8"));
  await tx`insert into cantons ${tx(geo.cantons)} on conflict (id) do update set name = excluded.name`;
  await tx`insert into parishes ${tx(geo.parishes.map(({ canton, ...p }) => ({ ...p, canton_id: canton })))}
    on conflict (id) do update set name = excluded.name, lat = excluded.lat, lng = excluded.lng`;
  const flat = (l) => l.map(({ canton, parish, ...p }) => ({ ...p, canton_id: canton, parish_id: parish }));
  await tx`insert into places ${tx(flat(geo.places))} on conflict do nothing`;
  await tx`insert into streets ${tx(flat(geo.streets))} on conflict do nothing`;
});
const [n] = await sql`select (select count(*)::int from places) as lugares, (select count(*)::int from streets) as calles`;
console.log("Catálogo listo:", n);
await sql.end();
