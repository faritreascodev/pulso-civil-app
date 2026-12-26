// Mejora progresiva del formulario. Sin este archivo, el envío y el recibo funcionan igual.
(() => {
  "use strict";
  const form = document.querySelector("[data-report-form]");
  if (!form || !window.fetch) return;
  const view = document.querySelector("[data-form-view]");
  const $ = (selector, root = document) => root.querySelector(selector);
  const field = (name) => form.elements.namedItem(name);
  const TIMEOUT_MS = 20000;
  const MAX_PHOTO = 8 * 1024 * 1024;

  let sending = false;
  let uncertain = false; // Se envió, pero no sabemos si llegó.
  let photo = null;

  /* Estaciones y contador */
  const story = field("story");
  const count = $("[data-count]");
  const max = Number(count.dataset.max);
  const mark = (name, done) => $(`[data-stop="${name}"]`).classList.toggle("is-done", done);
  const refresh = () => {
    const used = story.value.trim().length;
    mark("story", used > 0 && used <= max);
    mark("place", field("place").value.trim() !== "" || field("latitude").value !== "");
    mark("photo", photo !== null);
    const left = max - used;
    count.classList.toggle("is-over", left < 0);
    if (left < 0) count.textContent = `Sobran ${-left} caracteres`;
    else count.textContent = used ? `Quedan ${left} caracteres` : `Hasta ${max} caracteres`;
  };
  form.addEventListener("input", refresh);

  /* Errores */
  const summary = $("[data-summary]");
  const problem = $("[data-problem]");
  const TARGET = { form: "story", location: "place", photo: "story" };
  const clearErrors = () => {
    summary.hidden = problem.hidden = true;
    form.querySelectorAll("[data-error]").forEach((el) => { el.hidden = true; });
    form.querySelectorAll("[aria-invalid]").forEach((el) => el.removeAttribute("aria-invalid"));
  };
  const showErrors = (errors) => {
    const list = $("ul", summary);
    list.replaceChildren();
    for (const [name, message] of Object.entries(errors)) {
      const link = document.createElement("a");
      link.href = `#${TARGET[name] || name}`;
      link.textContent = message;
      const item = document.createElement("li");
      item.append(link);
      list.append(item);
      const slot = $(`[data-error="${name}"]`, form);
      if (slot) { slot.textContent = message; slot.hidden = false; }
      field(name)?.setAttribute?.("aria-invalid", "true");
    }
    summary.hidden = false;
    summary.focus();
  };
  const showProblem = (title, text) => {
    $("[data-problem-title]").textContent = title;
    $("[data-problem-text]").textContent = text;
    problem.hidden = false;
    problem.focus();
  };

  /* Ubicación, solo cuando se pide */
  const status = $("[data-location-status]");
  const chip = $("[data-location-chip]");
  const locate = $("[data-locate]");
  const showLocation = () => {
    const has = field("latitude").value !== "";
    chip.hidden = !has;
    $("[data-location]").hidden = has || !navigator.geolocation;
    if (has) $("[data-location-text]").textContent = `Precisión de ${Math.ceil(field("accuracy").value)} metros`;
    refresh();
  };
  const setLocation = (lat, lon, acc) => {
    field("latitude").value = lat;
    field("longitude").value = lon;
    field("accuracy").value = acc;
    showLocation();
  };
  locate.addEventListener("click", () => {
    if (locate.getAttribute("aria-disabled") === "true") return;
    locate.setAttribute("aria-disabled", "true");
    status.textContent = "Buscando tu ubicación…";
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        locate.removeAttribute("aria-disabled");
        status.textContent = "";
        setLocation(coords.latitude.toFixed(5), coords.longitude.toFixed(5), Math.min(100000, Math.ceil(coords.accuracy)));
        $("[data-location-clear]").focus();
      },
      (error) => {
        locate.removeAttribute("aria-disabled");
        status.textContent = error.code === 1
          ? "No hay permiso para usar la ubicación. Escribe una referencia del lugar o envía sin ella."
          : "No pudimos obtener la ubicación. Escribe una referencia del lugar o envía sin ella.";
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 30000 }
    );
  });
  $("[data-location-clear]").addEventListener("click", () => {
    setLocation("", "", "");
    status.textContent = "Ubicación quitada.";
    locate.focus();
  });

  /* Foto: se prepara aquí y se envía después del relato */
  const input = $("[data-photo-input]");
  const photoError = $('[data-error="photo"]');
  const preview = $("[data-photo-preview]");
  $("[data-photo-pick]").hidden = false;
  $("[data-without-js]").hidden = true;
  $("[data-photo-camera]").addEventListener("click", () => { input.setAttribute("capture", "environment"); input.click(); });
  $("[data-photo-gallery]").addEventListener("click", () => { input.removeAttribute("capture"); input.click(); });

  // Reducirla ahorra datos en redes débiles. El servidor la sanea siempre, venga como venga.
  const shrink = async (file) => {
    if (file.size < 1.5 * 1024 * 1024 || !window.createImageBitmap) return file;
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
      const scale = Math.min(1, 2048 / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(bitmap.width * scale);
      canvas.height = Math.round(bitmap.height * scale);
      canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      bitmap.close();
      const blob = await new Promise((done) => canvas.toBlob(done, "image/jpeg", 0.85));
      return blob && blob.size < file.size ? blob : file;
    } catch {
      return file;
    }
  };
  const setPhoto = (value) => {
    if (preview.src) URL.revokeObjectURL(preview.src);
    photo = value;
    $("[data-photo-chip]").hidden = !photo;
    $("[data-photo-pick]").hidden = Boolean(photo);
    if (photo) {
      preview.src = URL.createObjectURL(photo);
      $("[data-photo-name]").textContent = "Foto lista. Se enviará después del relato.";
    } else {
      preview.removeAttribute("src");
    }
    refresh();
  };
  input.addEventListener("change", async () => {
    const file = input.files[0];
    input.value = "";
    if (!file) return;
    photoError.hidden = true;
    const ready = await shrink(file);
    if (!["image/jpeg", "image/png", "image/webp"].includes(ready.type) || ready.size > MAX_PHOTO) {
      photoError.textContent = ready.size > MAX_PHOTO
        ? "La foto supera los 8 MB. Elige una más pequeña."
        : "El archivo no es una foto JPEG, PNG o WebP.";
      photoError.hidden = false;
      return;
    }
    setPhoto(ready);
    $("[data-photo-clear]").focus();
  });
  $("[data-photo-clear]").addEventListener("click", () => { setPhoto(null); $("[data-photo-gallery]").focus(); });

  /* Envío */
  const button = $("[data-submit]");
  const progress = $("[data-progress]");
  const setSending = (value) => {
    sending = value;
    if (value) button.setAttribute("aria-disabled", "true");
    else button.removeAttribute("aria-disabled");
    button.textContent = value ? "Enviando…" : uncertain ? "Reintentar envío" : "Enviar reporte";
    if (!value) progress.textContent = "";
  };
  const slowNotice = () => setTimeout(() => { progress.textContent = "La conexión está lenta. Seguimos intentando."; }, 5000);

  const renewCsrf = async () => {
    const page = await fetch("/", { headers: { Accept: "text/html" } }).then((r) => r.text());
    const token = new DOMParser().parseFromString(page, "text/html").querySelector("[name=csrfmiddlewaretoken]");
    if (token) field("csrfmiddlewaretoken").value = token.value;
  };

  const lost = () => {
    uncertain = true;
    showProblem(
      "No pudimos confirmar la recepción",
      "Reintenta sin cerrar esta página. Tu texto sigue aquí y no se duplicará si ya había llegado."
    );
  };

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (sending) return;
    clearErrors();
    const used = story.value.trim().length;
    if (!used) return showErrors({ story: "Escribe qué pasó para poder enviar el reporte." });
    if (used > max) return showErrors({ story: `El relato tiene ${used} caracteres. El máximo es ${max}.` });

    setSending(true);
    const slow = slowNotice();
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), TIMEOUT_MS);
    let response = null;
    let body = {};
    try {
      response = await fetch(form.action, {
        method: "POST",
        body: new URLSearchParams(new FormData(form)),
        headers: { Accept: "application/json" },
        signal: abort.signal,
      });
      body = await response.json();
    } catch {
      response = null;
    }
    clearTimeout(timer);
    clearTimeout(slow);

    if (response && (response.status === 200 || response.status === 201) && body.code) {
      uncertain = false;
      sending = false;
      return showReceipt(body);
    }
    if (!response || response.status >= 500) lost();
    else if (response.status === 422) showErrors(body.fields || { form: body.message });
    else if (response.status === 429) showProblem("Espera un momento", `${body.message} Tu texto sigue aquí. Si es urgente, llama al servicio local de emergencias.`);
    else if (response.status === 409) {
      field("idempotency_key").value = body.new_key;
      uncertain = false;
      showProblem("Ya recibimos una versión anterior", "Tu primer envío llegó. Si quieres enviar también lo que cambiaste, pulsa «Enviar reporte» y quedará como un reporte nuevo.");
    } else if (response.status === 403) {
      await renewCsrf().catch(() => {});
      showProblem("El formulario había vencido", "No se envió nada. Ya lo renovamos y tu texto sigue aquí: pulsa «Enviar reporte» otra vez.");
    } else showProblem("No se pudo enviar", body.message || "Reintenta en unos segundos.");
    setSending(false);
  });

  window.addEventListener("beforeunload", (event) => { if (sending || uncertain) event.preventDefault(); });

  /* Recibo sin salir de la página, para conservar la foto en memoria */
  const showReceipt = (receipt) => {
    const main = $("main");
    main.replaceChildren($("[data-receipt-template]").content.cloneNode(true));
    $("[data-receipt-code]").textContent = receipt.code;
    $("[data-receipt-time]").textContent = receipt.received_at;
    $("[data-receipt-pending]").hidden = !receipt.awaiting_review;
    document.title = "Reporte recibido · Pulso Civil";
    history.replaceState(null, "", "/recibo");
    window.pulsoCopyButtons(main);
    window.scrollTo(0, 0);
    $("[data-receipt-title]").focus();
    if (photo) sendPhoto(receipt.photo_authorization);
  };

  const csrf = field("csrfmiddlewaretoken").value;
  const sendPhoto = (authorization) => {
    const box = $("[data-photo-state]");
    const text = $("[data-photo-status]");
    const bar = $("[data-photo-progress]");
    const retry = $("[data-photo-retry]");
    box.hidden = bar.hidden = false;
    retry.hidden = true;
    text.textContent = "Foto pendiente. No cierres esta página.";
    uncertain = true;

    const data = new FormData();
    data.append("csrfmiddlewaretoken", csrf);
    data.append("authorization", authorization);
    data.append("photo", photo, "foto");
    const request = new XMLHttpRequest(); // fetch no informa el avance de subida.
    const finish = (message, canRetry) => {
      uncertain = false;
      bar.hidden = true;
      text.textContent = message;
      retry.hidden = !canRetry;
      retry.onclick = () => sendPhoto(authorization);
    };
    request.open("POST", "/reportes/foto");
    request.setRequestHeader("Accept", "application/json");
    request.timeout = 90000;
    request.upload.onprogress = (e) => { if (e.lengthComputable) bar.value = (e.loaded / e.total) * 100; };
    request.onload = () => {
      let answer = {};
      try { answer = JSON.parse(request.responseText); } catch { /* respuesta sin JSON */ }
      if (request.status === 201) return finish("Foto recibida.", false);
      const retryable = request.status >= 500 || request.status === 429;
      finish(`La foto no se agregó. ${answer.message || "Reintenta en unos segundos."} Tu reporte sí está recibido.`, retryable);
    };
    request.onerror = request.ontimeout = () => finish("La foto no se agregó por la conexión. Tu reporte sí está recibido.", true);
    request.send(data);
  };

  showLocation();
})();
