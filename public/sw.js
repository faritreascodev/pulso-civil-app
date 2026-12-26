// Guarda solo archivos públicos: el formulario abre sin señal y nada personal queda en caché.
const CACHE = "pulso-v1";
const PAGES = ["/pedir", "/sin-conexion"];
// Guarda el formulario con sus archivos y los barrios de los siete cantones. Va sin sesión.
async function keep() {
  const cache = await caches.open(CACHE);
  for (const page of PAGES) {
    const res = await fetch(page, { credentials: "omit", cache: "reload" });
    if (!res.ok) continue;
    const files = new Set((await res.clone().text()).match(/\/_next\/static\/[^"\\\s]+/g) ?? []);
    await Promise.all([...files].map(async (f) => { if (!(await cache.match(f))) await cache.add(f); }));
    await cache.put(page, res);
  }
}
const places = () => caches.open(CACHE).then((c) => c.addAll([1, 2, 3, 4, 5, 6, 7].map((n) => "/api/lugares?canton=" + n)));
self.addEventListener("install", (e) => { e.waitUntil(Promise.all([keep(), places()]).then(() => self.skipWaiting())); });
self.addEventListener("activate", (e) => { e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x !== CACHE).map((x) => caches.delete(x)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  if (/^\/(_next\/static|fonts|icons)\//.test(url.pathname) || url.pathname === "/api/lugares") {
    e.respondWith(caches.match(e.request).then((hit) => hit ?? fetch(e.request).then((r) => {
      if (r.ok) { const copy = r.clone(); e.waitUntil(caches.open(CACHE).then((c) => c.put(e.request, copy))); }
      return r;
    })));
  } else if (e.request.mode === "navigate") {
    if (url.pathname === "/pedir") e.waitUntil(keep().catch(() => {}));
    e.respondWith(fetch(e.request).catch(async () => (await caches.match(url.pathname === "/pedir" ? "/pedir" : "/sin-conexion")) ?? Response.error()));
  }
});
self.addEventListener("push", (e) => {
  const m = e.data?.json() ?? { title: "Pulso Civil", body: "Hay novedades", url: "/" };
  e.waitUntil(self.registration.showNotification(m.title, { body: m.body, icon: "/icons/icon-192.png", badge: "/icons/icon-192.png", tag: m.url, data: { url: m.url } }));
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = new URL(e.notification.data?.url ?? "/", location.origin);
  if (url.origin !== location.origin) return;
  e.waitUntil(self.clients.matchAll({ type: "window" }).then((w) => (w[0] ? w[0].focus().then((c) => c.navigate(url.href)) : self.clients.openWindow(url.href))));
});
