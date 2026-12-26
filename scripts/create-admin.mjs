// Uso: npm run admin -- correo@dominio "Nombre". Imprime una contraseña única que debes cambiar con «Olvidé mi contraseña».
import { randomBytes } from "node:crypto";
import { sql } from "./db.mjs";
import { hashPassword } from "./password.mjs";
const [email, name] = process.argv.slice(2);
if (!email?.includes("@") || !name) { console.error('Uso: npm run admin -- correo@dominio "Nombre"'); process.exit(1); }
const pw = randomBytes(15).toString("base64url");
const [u] = await sql`insert into users (name, email, password_hash, role) values (${name}, ${email.toLowerCase()}, ${hashPassword(pw)}, 'admin') on conflict do nothing returning id`;
if (u) console.log(`Cuenta creada para ${email.toLowerCase()}\nContraseña: ${pw}`);
else { console.error("Ese correo ya tiene una cuenta"); process.exitCode = 1; }
await sql.end();
