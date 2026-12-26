import postgres from "postgres";
if (!process.env.DATABASE_URL) throw new Error("Falta DATABASE_URL. Copia .env.example a .env.");
export const sql = postgres(process.env.DATABASE_URL, { max: 1, onnotice: () => {} });
