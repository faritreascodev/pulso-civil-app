import postgres from "postgres";
export const DB = process.env.TEST_DATABASE_URL ?? "postgres://pulso:pulso-local@localhost:5433/pulso_prueba";
export const PORT = 3100, URL_BASE = `http://localhost:${PORT}`, TASKS = "tareas-de-prueba-tareas-de-prueba-00";
export const PASSWORD = "esmeraldas-demo-local";
export const db = postgres(DB, { max: 2, onnotice: () => {} });
/** Cada prueba sale de una dirección distinta para no compartir cuota. */
export const ip = () => `10.${Math.floor(Math.random() * 255)}.${Math.floor(Math.random() * 255)}.${Math.floor(Math.random() * 255)}`;
