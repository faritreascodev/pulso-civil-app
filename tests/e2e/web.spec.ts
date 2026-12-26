import AxeBuilder from "@axe-core/playwright";
import { expect, test as base, type Page } from "@playwright/test";
import { db, ip, PASSWORD } from "./env";

const test = base.extend({ context: async ({ context }, run) => { await context.setExtraHTTPHeaders({ "x-forwarded-for": ip() }); await run(context); } });
const shot = async (page: Page, name: string) => page.screenshot({ path: `artifacts/${name}-${test.info().project.name}.png`, fullPage: await page.evaluate(() => document.documentElement.scrollHeight < 7000) });
async function login(page: Page, email: string) {
  await page.goto("/ingresar");
  await page.getByLabel("Correo").fill(email); await page.getByLabel("Contraseña", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Ingresar" }).click();
  await expect(page.getByRole("heading", { name: "Ayudas", exact: true })).toBeVisible();
}
async function fill(page: Page, details = "Entró agua a la casa") {
  await page.goto("/pedir");
  await page.getByText("Agua", { exact: true }).click(); await page.getByText("Hoy mismo").click();
  await page.getByRole("button", { name: "Una más" }).click();
  await page.getByLabel("Cantón").selectOption({ label: "Esmeraldas" });
  await page.getByRole("combobox", { name: "Barrio, recinto o sector" }).fill("propicia 1");
  await page.getByRole("option", { name: "Propicia 1" }).first().click();
  await page.getByLabel(/Algo más/).fill(details);
  await page.getByLabel("Tu nombre").fill("Rosa Prueba"); await page.getByLabel("Tu celular").fill("0991234567");
}
const publish = (page: Page) => page.getByRole("button", { name: "Publicar ayuda" }).click();

test("pide ayuda, recibe una oferta y la cierra @escritorio", async ({ page, browser }) => {
  await fill(page); await shot(page, "formulario");
  await publish(page);
  await expect(page.getByRole("heading", { name: "Tu ayuda ya está publicada" })).toBeFocused();
  const code = (await page.locator(".code").textContent())!; await shot(page, "publicada");
  const helper = await (await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": ip() } })).newPage();
  await helper.goto(`/ayuda/${code}`); await shot(helper, "detalle");
  await helper.getByLabel("Tu nombre").fill("Luis"); await helper.getByLabel("Tu celular").fill("0987654321");
  await helper.getByRole("button", { name: "Ofrecer ayuda" }).click();
  await expect(helper.getByText("ya puede ver tu número")).toBeVisible();
  await page.goto("/mis-ayudas");
  await expect(page.getByRole("link", { name: "Llamar al 098 765 4321" })).toBeVisible(); await shot(page, "mis-ayudas");
  await page.getByRole("button", { name: "Ya recibí la ayuda" }).click();
  await expect(page.getByText("Resuelta")).toBeVisible();
});
test("marca lo que falta y lleva al campo", async ({ page }) => {
  await page.goto("/pedir"); await publish(page);
  const alert = page.locator(".note--bad"); await expect(alert).toBeFocused(); await shot(page, "errores");
  await alert.getByRole("link", { name: "Escribe tu nombre" }).click();
  await expect(page.getByLabel("Tu nombre")).toBeFocused();
});
test.describe("señal inestable", () => {
// Con service worker, WebKit no deja interceptar el envío.
test.use({ serviceWorkers: "block" });
test("si se pierde la respuesta, reintenta solo y no duplica", async ({ page }) => {
  await fill(page, "Prueba de señal perdida " + test.info().project.name);
  let lost = 0;
  await page.route("**/api/ayudas", async (r) => { if (lost++) return r.continue(); await r.fetch(); await r.abort(); });
  await publish(page);
  await expect(page.getByText("Todavía no se publicó.")).toBeVisible(); await shot(page, "sin-senal");
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect(page.getByRole("heading", { name: "Tu ayuda ya está publicada" })).toBeVisible();
  const [n] = await db`select count(*)::int as n from requests where details = ${"Prueba de señal perdida " + test.info().project.name}`;
  expect(n!.n).toBe(1);
});
});
test("recupera lo escrito al volver", async ({ page }) => {
  await fill(page); await page.reload();
  await expect(page.getByText("Recuperamos lo que habías escrito")).toBeVisible();
  await expect(page.getByLabel("Tu nombre")).toHaveValue("Rosa Prueba");
});
test("la ubicación del teléfono completa cantón y barrio", async ({ page, context }) => {
  await context.grantPermissions(["geolocation"]); await context.setGeolocation({ latitude: 0.8691, longitude: -79.8468, accuracy: 15 });
  await page.goto("/pedir"); await page.getByRole("button", { name: "Usar mi ubicación" }).click();
  await expect(page.getByLabel("Cantón").locator("option:checked")).toHaveText("Atacames");
  await expect(page.getByRole("combobox", { name: "Barrio, recinto o sector" })).not.toHaveValue("");
});
test("acepta un barrio que no está en la lista y sube fotos", async ({ page }) => {
  await fill(page); const name = `Barrio Inventado ${test.info().project.name}`;
  await page.getByRole("combobox", { name: "Barrio, recinto o sector" }).fill(name);
  await page.locator("#photos").setInputFiles("public/icons/icon-512.png");
  await expect(page.getByAltText("Foto 1")).toBeVisible(); await publish(page);
  await expect(page.getByText("Fotos recibidas.")).toBeVisible();
  const [p] = await db`select approved from places where name = ${name}`; expect(p!.approved).toBe(false);
});
test("una institución toma la ayuda y otra ya no puede @escritorio", async ({ page, browser }) => {
  await fill(page, "Caso del panel"); await publish(page);
  const code = (await page.locator(".code").textContent())!;
  const [r] = await db`select id from requests where code = ${code}`;
  const open = async (email: string) => { const p = await (await browser.newContext({ ...test.info().project.use, extraHTTPHeaders: { "x-forwarded-for": ip() } })).newPage(); await login(p, email); return p; };
  const [a, b] = await Promise.all([open("fundacion@example.test"), open("brigada@example.test")]);
  await shot(a, "panel");
  await Promise.all([a.goto(`/panel/${r!.id}`), b.goto(`/panel/${r!.id}`)]);
  await expect(a.getByText("099 123 4567")).toBeVisible(); await shot(a, "panel-detalle");
  await a.getByRole("button", { name: "Hacernos cargo" }).click(); await expect(a.getByRole("button", { name: "Marcar resuelta" })).toBeVisible();
  await b.getByRole("button", { name: "Hacernos cargo" }).click(); await expect(b.getByText("Otra institución ya la tomó")).toBeVisible();
  await a.getByRole("button", { name: "Marcar resuelta" }).click(); await expect(a.locator(".tag--resuelta")).toBeVisible();
  const kinds = (await db`select kind from request_events where request_id = ${r!.id}`).map((e) => e.kind);
  for (const k of ["publicada", "consulta", "tomar", "resolver"]) expect(kinds).toContain(k);
});
test("institución nueva espera la aprobación antes de ver contactos", async ({ page, browser }) => {
  const id = `${test.info().project.name}${Date.now()}`;
  await page.goto("/instituciones/registro"); await shot(page, "registro");
  await page.getByLabel("Nombre de la institución").fill(`Fundación ${id}`); await page.getByLabel("Tipo").selectOption("ong"); await page.getByLabel("Persona de contacto").fill("Ana Prueba");
  await page.getByLabel("Celular").fill("0991112223"); await page.getByLabel("Correo").fill(`${id}@example.test`); await page.getByLabel("Contraseña").fill("una-clave-larga-1");
  await page.getByRole("button", { name: "Registrar institución" }).click();
  await expect(page.getByRole("heading", { name: "Estamos revisando tu institución" })).toBeVisible();
  const [r] = await db`select id from requests limit 1`;
  await page.goto(`/panel/${r!.id}`); await expect(page.getByRole("heading", { name: "Estamos revisando tu institución" })).toBeVisible();
  expect((await page.request.get("/panel/exportar")).status()).toBe(401);
  const admin = await (await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": ip() } })).newPage();
  await login(admin, "admin@example.test"); await admin.goto("/panel/admin"); await shot(admin, "administracion");
  await admin.getByRole("button", { name: `Dar acceso a Fundación ${id}` }).click();
  await expect(admin.getByRole("button", { name: `Suspender Fundación ${id}` })).toBeVisible();
  await page.goto("/panel"); await expect(page.getByRole("heading", { name: "Ayudas", exact: true })).toBeVisible();
  await admin.getByRole("button", { name: `Suspender Fundación ${id}` }).click(); await expect(admin.getByRole("button", { name: `Dar acceso a Fundación ${id}` })).toBeVisible();
  await page.goto("/panel"); await expect(page).toHaveURL(/ingresar/);
});
test("limita los intentos de ingreso", async ({ page }) => {
  await page.goto("/ingresar"); const email = `nadie-${test.info().project.name}@example.test`;
  for (let i = 0; i < 11; i++) {
    await page.getByLabel("Correo").fill(email); await page.getByLabel("Contraseña", { exact: true }).fill("incorrecta-" + i);
    const done = page.waitForResponse((r) => r.request().method() === "POST" && r.url().endsWith("/ingresar"));
    await page.getByRole("button", { name: "Ingresar" }).click(); await done;
  }
  await expect(page.getByText("Demasiados intentos.")).toBeVisible();
});
test("cumple WCAG 2.2 AA y cabe a 320 px @escritorio", async ({ page }) => {
  test.setTimeout(90_000);
  const check = async (url: string, name: string) => {
    await page.goto(url); await page.waitForLoadState("networkidle").catch(() => {}); await shot(page, name);
    const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).exclude(".leaflet-control-container").analyze();
    expect(violations.map((v) => `${url} ${v.id}: ${v.nodes.map((n) => n.target).join(" | ")}`)).toEqual([]);
    const size = page.viewportSize()!;
    if (size.width < 760) { await page.setViewportSize({ width: 320, height: 700 }); await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth), url).toBeLessThanOrEqual(320); await page.setViewportSize(size); }
  };
  for (const [u, n] of [["/", "inicio"], ["/pedir", "pedir"], ["/mapa", "mapa"], ["/datos", "datos"], ["/avisos", "avisos"], ["/instituciones", "instituciones"], ["/ingresar", "ingresar"], ["/privacidad", "privacidad"]] as const) await check(u, n);
  await login(page, "admin@example.test");
  for (const [u, n] of [["/panel", "panel-admin"], ["/panel/datos", "analitica"], ["/panel/admin", "admin"], ["/panel/avisos", "panel-avisos"]] as const) await check(u, n);
});
test("sin conexión abre el formulario y no guarda nada privado", async ({ page, context, browserName }) => {
  test.skip(browserName !== "chromium", "Playwright solo simula esto de forma fiable en Chromium");
  await page.goto("/"); await page.evaluate(() => navigator.serviceWorker.ready);
  await expect.poll(() => page.evaluate(async () => (await (await caches.open("pulso-v1")).keys()).length), { timeout: 15_000 }).toBeGreaterThan(9);
  await page.goto("/ingresar");
  await context.setOffline(true); await page.goto("/pedir");
  await page.getByText("Agua", { exact: true }).click();
  await page.getByLabel("Cantón").selectOption({ label: "Muisne" }); await page.getByRole("combobox", { name: "Barrio, recinto o sector" }).fill("mompiche");
  await expect(page.getByRole("option", { name: /Mompiche/ }).first()).toBeVisible();
  const urls = await page.evaluate(async () => (await (await caches.open("pulso-v1")).keys()).map((r) => new URL(r.url).pathname));
  expect(urls.filter((u) => !/^\/(_next\/static|fonts|icons)\/|^\/(pedir|sin-conexion|api\/lugares)$/.test(u))).toEqual([]);
});
