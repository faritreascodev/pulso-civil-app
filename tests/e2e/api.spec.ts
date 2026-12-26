import { randomUUID } from "node:crypto";
import { expect, test, type APIRequestContext } from "@playwright/test";
import sharp from "sharp";
import { db, ip, PASSWORD, TASKS, URL_BASE } from "./env";

const headers = (from = ip()) => ({ origin: URL_BASE, "x-forwarded-for": from });
const body = (patch: object = {}) => ({ clientKey: randomUUID(), needs: ["agua", "comida"], urgency: "hoy", people: 5, groups: ["ninos"], details: "Llamar al 0998887776, entró agua", name: "Rosa Quiñónez", phone: "0991234567", cantonId: 1, placeName: "Propicia 1", placeId: null as number | null, reference: "Calle Secreta 123", lat: 0.95921, lng: -79.65391, accuracy: 12, ...patch });
async function publish(request: APIRequestContext, patch = {}) {
  const [p] = await db`select id from places where name = 'Propicia 1'`;
  const res = await request.post("/api/ayudas", { headers: headers(), data: body({ placeId: p!.id, ...patch }) });
  expect(res.status(), await res.text()).toBe(201);
  return (await res.json()) as { code: string; token: string };
}
const jpeg = () => sharp({ create: { width: 900, height: 600, channels: 3, background: "#8a5a00" } }).withExif({ IFD0: { Make: "TelefonoSecreto" }, IFD3: { GPSLatitude: "0/1 57/1 0/1" } }).jpeg().toBuffer();

test("la misma clave enviada a la vez publica una sola ayuda", async ({ request }) => {
  const data = body(), from = headers();
  const all = await Promise.all(Array.from({ length: 8 }, () => request.post("/api/ayudas", { headers: from, data })));
  const codes = new Set(await Promise.all(all.map(async (r) => (await r.json()).code)));
  expect(all.map((r) => r.status())).toEqual(Array(8).fill(201));
  expect(codes.size).toBe(1);
  const [n] = await db`select count(*)::int as n from requests where client_key = ${data.clientKey}`;
  expect(n!.n).toBe(1);
});
test("lo público no muestra teléfono, apellido, calle, grupos ni ubicación exacta", async ({ request }) => {
  const { code } = await publish(request);
  for (const url of [`/ayuda/${code}`, "/", "/mapa"]) {
    const html = await (await request.get(url)).text();
    for (const secret of ["99123456", "0998887776", "Quiñónez", "Calle Secreta", "0.95921", "79.65391"]) expect(html, `${url} ${secret}`).not.toContain(secret);
  }
  expect(await (await request.get(`/ayuda/${code}`)).text()).toContain("Rosa");
});
test("rechaza otro origen, campos inválidos y cuerpos grandes sin guardar nada", async ({ request }) => {
  const bad = body();
  expect((await request.post("/api/ayudas", { headers: { ...headers(), origin: "https://malo.example" }, data: bad })).status()).toBe(403);
  const res = await request.post("/api/ayudas", { headers: headers(), data: { ...bad, phone: "123" } });
  expect(res.status()).toBe(422);
  expect((await res.json()).fields).toHaveProperty("phone");
  expect((await request.post("/api/ayudas", { headers: headers(), data: { ...bad, details: "x".repeat(30_000) } })).status()).toBe(413);
  expect(await db`select 1 from requests where client_key = ${bad.clientKey}`).toHaveLength(0);
});
test("la cuota frena el abuso y no afecta a otros", async ({ request }) => {
  const from = headers(), other = headers();
  const [p] = await db`select id from places where name = 'Propicia 1'`;
  let last = 0;
  for (let i = 0; i < 41; i++) last = (await request.post("/api/ayudas", { headers: from, data: body({ placeId: p!.id, details: "cuota" }) })).status();
  expect(last).toBe(429);
  expect((await request.post("/api/ayudas", { headers: other, data: body({ placeId: p!.id }) })).status()).toBe(201);
});
test("la foto pierde EXIF y GPS, y no es pública hasta revisarla", async ({ request, playwright }) => {
  const { code, token } = await publish(request);
  const send = (data: Buffer, key = randomUUID()) => request.post("/api/ayudas/foto", { headers: { ...headers(), "x-ayuda": token, "x-clave": key }, data });
  expect((await send(await jpeg())).status()).toBe(204);
  expect((await send(Buffer.from("<svg onload=alert(1)>"))).status()).toBe(422);
  const [ph] = await db`select p.id, p.image, r.id as request from request_photos p join requests r on r.id = p.request_id where r.code = ${code}`;
  const meta = await sharp(ph!.image).metadata();
  expect(meta.format).toBe("webp"); expect(meta.exif).toBeUndefined();
  const anon = await playwright.request.newContext({ baseURL: URL_BASE });
  expect((await anon.get(`/api/foto/${ph!.id}`)).status()).toBe(404);
  await db`update requests set photos_ok = true where id = ${ph!.request}`;
  expect((await anon.get(`/api/foto/${ph!.id}`)).status()).toBe(200);
  expect((await send(await jpeg())).status()).toBe(204); expect((await send(await jpeg())).status()).toBe(204);
  expect((await send(await jpeg())).status()).toBe(422);
});
test("una oferta llega solo a quien pidió, y no se duplica", async ({ request }) => {
  const { code, token } = await publish(request);
  const offer = { clientKey: randomUUID(), name: "Luis Prado", phone: "0987654321", message: "Tengo agua" };
  for (let i = 0; i < 2; i++) expect((await request.post(`/api/ayudas/${code}/ofrecer`, { headers: headers(), data: offer })).status()).toBe(201);
  expect(await (await request.get(`/ayuda/${code}`)).text()).not.toContain("Prado");
  const { items } = await (await request.post("/api/mis-ayudas", { headers: headers(), data: { tokens: [token] } })).json();
  expect(items[0].offers).toHaveLength(1); expect(items[0].offers[0].shown).toBe("098 765 4321");
  expect((await (await request.post("/api/mis-ayudas", { headers: headers(), data: { tokens: ["x".repeat(43)] } })).json()).items).toHaveLength(0);
  expect((await request.post("/api/mis-ayudas/accion", { headers: headers(), data: { token, action: "resuelta" } })).ok()).toBe(true);
  expect((await request.post(`/api/ayudas/${code}/ofrecer`, { headers: headers(), data: { ...offer, clientKey: randomUUID() } })).status()).toBe(409);
});
test("avisa a las instituciones de la zona y a nadie más", async ({ request }) => {
  const { code } = await publish(request);
  const got = await db`select i.name from notifications n join users u on u.id = n.user_id join institutions i on i.id = u.institution_id join requests r on n.url = '/panel/' || r.id where r.code = ${code}`;
  expect(got.map((g) => g.name)).toEqual(["Fundación Marea (ficticia)"]);
});
test("el push solo acepta servicios reales", async ({ request }) => {
  const sub = (endpoint: string) => request.post("/api/push", { headers: headers(), data: { endpoint, p256dh: "a", auth: "b", audience: "helper" } });
  for (const url of ["http://169.254.169.254/latest", "https://localhost/x", "https://fcm.googleapis.com.malo.example/x", "https://fcm.googleapis.com:8443/x"]) expect((await sub(url)).status(), url).toBe(422);
  expect((await sub("https://fcm.googleapis.com/fcm/send/prueba-" + randomUUID())).status()).toBe(201);
  expect((await request.post("/api/push", { headers: headers(), data: { endpoint: "https://fcm.googleapis.com/x", p256dh: "a", auth: "b", audience: "staff" } })).status()).toBe(403);
  await db`delete from push_subscriptions`;
});
test("un aviso sin destinatario no cuenta como enviado", async ({ request }) => {
  const [row] = await db`insert into outbox (channel, target, payload) values ('push', ${randomUUID()}, ${db.json({ title: "x", body: "x", url: "/" })}) returning id`;
  await request.post("/api/tareas", { headers: { authorization: `Bearer ${TASKS}` } });
  await expect.poll(async () => (await db`select status from outbox where id = ${row!.id}`)[0]!.status).toBe("skipped");
});
test("las rutas privadas exigen sesión y las tareas su clave", async ({ request }) => {
  const [r] = await db`select id from requests limit 1`;
  for (const url of ["/panel", `/panel/${r!.id}`, "/panel/datos", "/panel/admin", "/panel/avisos"]) {
    const res = await request.get(url, { maxRedirects: 0 });
    expect(await res.text(), url).not.toContain("099 000 0000");
    expect(res.status() === 307 || (await request.get(url)).url().endsWith("/ingresar"), url).toBeTruthy();
  }
  expect((await request.get("/panel/exportar")).status()).toBe(401);
  expect((await request.post("/api/tareas")).status()).toBe(401);
});
test("borra los datos personales 60 días después del cierre y conserva la cifra", async ({ request }) => {
  const { code, token } = await publish(request);
  await request.post("/api/ayudas/foto", { headers: { ...headers(), "x-ayuda": token, "x-clave": randomUUID() }, data: await jpeg() });
  await db`update requests set status = 'resuelta', closed_at = now() - interval '61 days' where code = ${code}`;
  const res = await request.post("/api/tareas?limpieza", { headers: { authorization: `Bearer ${TASKS}` } });
  expect((await res.json()).purged).toBeGreaterThanOrEqual(1);
  const [r] = await db`select r.*, (select count(*)::int from request_photos p where p.request_id = r.id) as photos from requests r where code = ${code}`;
  expect([r!.name, r!.phone, r!.reference, r!.details, r!.photos]).toEqual([null, null, "", "", 0]);
  expect(r!.lat).toBeCloseTo(0.96, 5); expect(r!.needs).toEqual(["agua", "comida"]);
  expect((await request.post("/api/mis-ayudas/accion", { headers: headers(), data: { token, action: "abierta" } })).status()).toBe(409);
});
test("un aviso que falla se reintenta y no se pierde", async ({ request }) => {
  const [row] = await db`insert into outbox (channel, target, payload) values ('email', 'dirección inválida', ${db.json({ title: "x", body: "x", url: "/" })}) returning id`;
  await request.post("/api/tareas", { headers: { authorization: `Bearer ${TASKS}` } });
  await expect.poll(async () => (await db`select status, attempts, last_error from outbox where id = ${row!.id}`)[0]).toMatchObject({ status: "pending", attempts: 1 });
  await db`update outbox set attempts = 7, next_at = now() where id = ${row!.id}`;
  await request.post("/api/tareas", { headers: { authorization: `Bearer ${TASKS}` } });
  await expect.poll(async () => (await db`select status from outbox where id = ${row!.id}`)[0]!.status).toBe("failed");
});
test("la contraseña se guarda con hash", async () => {
  const [u] = await db`select password_hash from users limit 1`;
  expect(u!.password_hash).not.toContain(PASSWORD);
});
