// Entrega avisos cada 5 s y hace la limpieza una vez al día.
const url = process.env.WORKER_URL ?? process.env.APP_URL ?? "http://localhost:3000";
let cleaned = "";
let stop = false;
for (const s of ["SIGTERM", "SIGINT"]) process.on(s, () => { stop = true; });
while (!stop) {
  const today = new Date().toISOString().slice(0, 10);
  try {
    const r = await fetch(`${url}/api/tareas${cleaned === today ? "" : "?limpieza"}`, {
      method: "POST", headers: { Authorization: `Bearer ${process.env.TASKS_SECRET}` }, signal: AbortSignal.timeout(60_000),
    });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    cleaned = today;
    const body = await r.json();
    if (body.taken) console.log(JSON.stringify({ event: "delivered", ...body }));
  } catch (e) {
    console.error(JSON.stringify({ event: "worker_error", error: String(e.message) }));
  }
  await new Promise((ok) => setTimeout(ok, 5000));
}
