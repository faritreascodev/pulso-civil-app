// Bandeja: sondeo mientras está visible, aviso de cambios sin mover el foco y foto a pedido.
(() => {
  "use strict";
  const BASE_MS = 10000;
  const MAX_MS = 120000;
  let delay = BASE_MS;
  let timer = null;
  let polling = false;
  const ledger = () => document.querySelector("[data-ledger]");
  const part = (name) => ledger().querySelector(`[data-${name}]`);

  const announce = (received, changed) => {
    const button = part("arrivals");
    let label = "";
    if (received > 0) label = `${received} ${received === 1 ? "nuevo" : "nuevos"} · Mostrar`;
    else if (changed > 0) label = "Hay cambios en los casos · Mostrar";
    if (button.textContent !== label) button.textContent = label;
    button.hidden = !label;
    document.title = document.title.replace(/^\(\d+\) /, "");
    if (received > 0) document.title = `(${received}) ${document.title}`;
  };

  const schedule = () => {
    clearTimeout(timer);
    if (!document.hidden) timer = setTimeout(poll, delay);
  };
  const poll = async () => {
    if (polling || document.hidden) return;
    polling = true;
    const root = ledger();
    const query = new URLSearchParams({ since: root.dataset.since });
    try {
      const response = await fetch(`${root.dataset.changesUrl}?${query}`, {
        headers: { Accept: "application/json" }, signal: AbortSignal.timeout(8000),
      });
      if (response.status === 401 || response.status === 403) {
        part("expired").hidden = false;
        polling = false;
        return; // Sin sesión no tiene sentido insistir.
      }
      if (!response.ok) throw new Error("status");
      const now = await response.json();
      delay = BASE_MS;
      part("offline").hidden = true;
      part("sync").textContent = `Sincronizada ${now.synced_at}`;
      announce(now.received - Number(root.dataset.received), now.changed - Number(root.dataset.changed));
    } catch {
      delay = Math.min(delay * 2, MAX_MS);
      part("offline").hidden = false;
    }
    polling = false;
    schedule();
  };

  const reload = async () => {
    try {
      const response = await fetch("/panel" + location.search, { headers: { Accept: "text/html" } });
      const page = new DOMParser().parseFromString(await response.text(), "text/html");
      const fresh = page.querySelector("[data-ledger]");
      if (!response.ok || !fresh) throw new Error("session");
      const current = document.querySelector(".row a[aria-current]")?.closest("li").id;
      if (document.querySelector(".case")) {
        const heading = fresh.querySelector("h1"); // En el detalle, el h1 es el caso.
        const second = document.createElement("h2");
        for (const { name, value } of heading.attributes) second.setAttribute(name, value);
        second.textContent = heading.textContent;
        heading.replaceWith(second);
      }
      ledger().replaceWith(document.importNode(fresh, true));
      if (current) document.getElementById(current)?.querySelector("a").setAttribute("aria-current", "true");
      document.title = document.title.replace(/^\(\d+\) /, "");
      wire();
      part("ledger-title").focus();
      delay = BASE_MS;
      schedule();
    } catch {
      location.reload();
    }
  };
  const wire = () => {
    part("refresh").hidden = false;
    part("without-js").hidden = true;
    part("refresh").addEventListener("click", reload);
    part("arrivals").addEventListener("click", reload);
  };

  if (ledger()) {
    wire();
    schedule();
    document.addEventListener("visibilitychange", () => (document.hidden ? clearTimeout(timer) : poll()));
    window.addEventListener("focus", poll);
    window.addEventListener("online", poll);
  }

  document.querySelector("[data-photo-show]")?.addEventListener("click", (event) => {
    event.preventDefault();
    const link = event.currentTarget;
    const viewer = link.closest("[data-photo-viewer]");
    const image = new Image();
    image.alt = "Foto enviada con el reporte";
    const hide = document.createElement("button");
    hide.type = "button";
    hide.className = "btn btn--quiet";
    hide.textContent = "Ocultar foto";
    const original = [...viewer.childNodes];
    hide.addEventListener("click", () => { viewer.replaceChildren(...original); link.focus(); });
    image.onload = () => { viewer.replaceChildren(image, hide); hide.focus(); };
    image.onerror = () => { link.textContent = "No se pudo cargar. Reintentar"; };
    image.src = `${link.href}?t=${Date.now()}`;
  });

  // Un doble clic no debe enviar dos veces la misma acción.
  document.querySelectorAll("main form[method=post]").forEach((form) => {
    form.addEventListener("submit", (event) => {
      if (form.dataset.sent) return event.preventDefault();
      form.dataset.sent = "1";
    });
  });
  window.addEventListener("pageshow", () => document.querySelectorAll("form[data-sent]").forEach((f) => delete f.dataset.sent));
})();
