import "server-only";
import postgres from "postgres";

const store = globalThis as unknown as { sql?: postgres.Sql };

/** Conexión perezosa: compilar la aplicación no exige base de datos. */
function connect() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("Falta DATABASE_URL");
  return (store.sql ??= postgres(url, { max: 10, idle_timeout: 30, connect_timeout: 5, onnotice: () => {} }));
}
export const sql = new Proxy((() => {}) as unknown as postgres.Sql, {
  apply: (_t, _this, args) => Reflect.apply(connect() as never, undefined, args),
  get: (_t, prop) => Reflect.get(connect(), prop),
});
export type Tx = postgres.Sql | postgres.TransactionSql;
