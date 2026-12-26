import { execFileSync } from "node:child_process";
import postgres from "postgres";
import { DB } from "./env";

export default async function setup() {
  const admin = postgres(DB.replace(/\/[^/]+$/, "/postgres"), { max: 1 });
  await admin`drop database if exists pulso_prueba with (force)`;
  await admin`create database pulso_prueba`;
  await admin.end();
  const env = { ...process.env, DATABASE_URL: DB, DEMO_MODE: "true" };
  for (const s of ["migrate", "demo"]) execFileSync("node", [`scripts/${s}.mjs`], { env, stdio: "inherit" });
}
