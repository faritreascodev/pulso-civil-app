// Común a todas las páginas: PWA, enfoque de avisos y botones de copiar.
(() => {
  "use strict";
  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => navigator.serviceWorker.register("/sw.js").catch(() => {}));
  }
  document.querySelector("[data-autofocus]")?.focus();

  window.pulsoCopyButtons = (root) => {
    if (!navigator.clipboard) return;
    root.querySelectorAll("[data-copy]").forEach((button) => {
      const label = button.textContent;
      button.hidden = false;
      button.addEventListener("click", async () => {
        const source = document.querySelector(button.dataset.copy);
        const items = source.querySelectorAll("li");
        const text = items.length ? [...items].map((i) => i.textContent).join("\n") : source.value ?? source.textContent;
        try {
          await navigator.clipboard.writeText(text.trim());
          button.textContent = "Copiado";
        } catch {
          button.textContent = "No se pudo copiar";
        }
        setTimeout(() => { button.textContent = label; }, 2500);
      });
    });
  };
  window.pulsoCopyButtons(document);
})();
