"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { GROUPS, NEEDS, URGENCY, keysOf, type Group as GroupKey, type Need, type Urgency } from "@/lib/catalog";
import { api, KEYS, load, measure, save, uuid, type ApiError, type Mine } from "@/lib/client";
import { ecuadorMobile, normalize } from "@/lib/text";
import { Group } from "./Group";
import { Icon } from "./Icon";
import { PlaceField, type Place } from "./PlaceField";
import { PushButton } from "./PushButton";

type Form = {
  clientKey: string; needs: Need[]; urgency: Urgency | ""; people: number; groups: GroupKey[]; details: string; name: string; phone: string;
  cantonId: number | null; placeId: number | null; placeName: string; reference: string; lat: number | null; lng: number | null; accuracy: number | null;
};
type Photo = { key: string; blob: Blob; url: string; state: "ready" | "sent" | "failed"; problem?: string };
type Catalog = { places: Place[]; streets: string[] };
type Nearby = { id: number; name: string; canton_id: number; km: number };
const EMPTY: Form = { clientKey: "", needs: [], urgency: "", people: 1, groups: [], details: "", name: "", phone: "", cantonId: null, placeId: null, placeName: "", reference: "", lat: null, lng: null, accuracy: null };
const ORDER = ["needs", "urgency", "people", "cantonId", "placeName", "reference", "lat", "details", "name", "phone"];

/** Achica la foto en el teléfono: gasta menos datos y sale sin ubicación. */
async function shrink(file: File): Promise<Blob> {
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
    const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
    return (await new Promise<Blob | null>((ok) => c.toBlob(ok, "image/jpeg", 0.78))) ?? file;
  } catch { return file; }
}

export function RequestForm({ cantons }: { cantons: { id: number; name: string }[] }) {
  const [f, setF] = useState<Form>(EMPTY);
  const [catalog, setCatalog] = useState<Catalog>({ places: [], streets: [] });
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState<ApiError | null>(null);
  const [busy, setBusy] = useState(false);
  const [locating, setLocating] = useState("");
  const [nearby, setNearby] = useState<Nearby[]>([]);
  const [sent, setSent] = useState<Mine | null>(null);
  const [restored, setRestored] = useState(false);
  const [ready, setReady] = useState(false);
  const title = useRef<HTMLHeadingElement>(null);
  const alertBox = useRef<HTMLDivElement>(null);
  const seen = useRef(new Set<string>());
  const set = (patch: Partial<Form>) => setF((old) => ({ ...old, ...patch }));
  const step = (name: "form_place" | "form_contact") => { if (!seen.current.has(name)) { seen.current.add(name); measure(name, f.cantonId); } };

  useEffect(() => {
    const draft = load<Form | null>(KEYS.draft, null), me = load(KEYS.me, { name: "", phone: "" });
    // El borrador solo existe en el teléfono, por eso se lee después de pintar.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setF({ ...EMPTY, ...me, ...draft, clientKey: draft?.clientKey || uuid() });
    setRestored(Boolean(draft?.needs?.length));
    setReady(true);
    measure("form_open");
  }, []);
  useEffect(() => { if (f.clientKey && !sent) save(KEYS.draft, f); }, [f, sent]);
  useEffect(() => {
    if (!f.cantonId) return;
    const stop = new AbortController();
    fetch(`/api/lugares?canton=${f.cantonId}`, { signal: stop.signal }).then((r) => (r.ok ? r.json() : null)).then((c) => c && setCatalog(c)).catch(() => {});
    return () => stop.abort();
  }, [f.cantonId]);
  useEffect(() => { if (problem || Object.keys(errors).length) alertBox.current?.focus(); }, [problem, errors]);
  useEffect(() => { if (sent) { window.scrollTo(0, 0); title.current?.focus(); } }, [sent]);

  const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  function locate() {
    if (!navigator.geolocation) return setLocating("Este teléfono no comparte ubicación. Elige el lugar a mano.");
    setLocating("Buscando tu ubicación…");
    navigator.geolocation.getCurrentPosition(async ({ coords }) => {
      const point = { lat: Number(coords.latitude.toFixed(6)), lng: Number(coords.longitude.toFixed(6)) };
      try {
        const { places } = await api<{ places: Nearby[] }>("/api/cerca", point);
        const near = places[0];
        set({ ...point, accuracy: Math.round(coords.accuracy), ...(near && !f.placeName ? { cantonId: near.canton_id, placeId: near.id, placeName: near.name } : {}) });
        setNearby(places);
        setLocating("");
        step("form_place");
      } catch (e) {
        if ((e as ApiError).offline) { set({ ...point, accuracy: Math.round(coords.accuracy) }); setLocating("Ubicación guardada. Elige el cantón y el barrio."); }
        else setLocating((e as ApiError).message);
      }
    }, () => setLocating("No pudimos ver tu ubicación. No pasa nada, elige el lugar a mano."), { enableHighAccuracy: true, timeout: 12_000, maximumAge: 60_000 });
  }

  async function addPhotos(files: FileList | null) {
    const added = await Promise.all([...(files ?? [])].slice(0, 3 - photos.length).map(async (file) => {
      const blob = await shrink(file);
      return { key: uuid(), blob, url: URL.createObjectURL(blob), state: "ready" } satisfies Photo;
    }));
    setPhotos((old) => [...old, ...added].slice(0, 3));
  }
  async function sendPhotos(token: string, list: Photo[]) {
    await Promise.all(list.filter((p) => p.state !== "sent").map(async (p) => {
      let state: Photo["state"] = "failed", why = "No hay señal suficiente.";
      try {
        const r = await fetch("/api/ayudas/foto", { method: "POST", body: p.blob, headers: { "x-ayuda": token, "x-clave": p.key, "Content-Type": "application/octet-stream" }, signal: AbortSignal.timeout(60_000) });
        if (r.ok) state = "sent"; else why = (await r.json()).message;
      } catch { /* Se ofrece reintentar. */ }
      setPhotos((old) => old.map((x) => (x.key === p.key ? { ...x, state, problem: why } : x)));
    }));
  }

  function check() {
    const e: Record<string, string> = {};
    if (!f.needs.length) e.needs = "Elige al menos una ayuda";
    if (!f.urgency) e.urgency = "Elige para cuándo";
    if (!(f.people >= 1)) e.people = "Indica cuántas personas";
    if (!f.cantonId) e.cantonId = "Elige el cantón";
    if (!f.placeId && f.placeName.trim().length < 2) e.placeName = "Escribe el barrio, recinto o sector";
    if (f.needs.includes("otra") && f.details.trim().length < 5) e.details = "Cuenta qué otra ayuda necesitan";
    if (f.name.trim().length < 2) e.name = "Escribe tu nombre";
    if (!ecuadorMobile(f.phone)) e.phone = "Escribe un celular de Ecuador, por ejemplo 0991234567";
    return e;
  }
  async function submit() {
    if (busy) return;
    const bad = check();
    setErrors(bad); setProblem(null);
    if (Object.keys(bad).length) return measure("form_error", f.cantonId);
    setBusy(true);
    try {
      const r = await api<Mine>("/api/ayudas", f);
      save(KEYS.mine, [r, ...load<Mine[]>(KEYS.mine, []).filter((m) => m.code !== r.code)]);
      save(KEYS.me, { name: f.name, phone: f.phone });
      save(KEYS.draft, null);
      setSent(r);
      measure("form_sent", f.cantonId);
      await sendPhotos(r.token, photos);
    } catch (e) {
      const err = e as ApiError;
      setErrors(err.fields ?? {}); setProblem(err);
      measure("form_error", f.cantonId);
    } finally { setBusy(false); }
  }
  // Al volver la señal se reintenta solo. La clave impide publicar dos veces.
  const retry = useRef(submit);
  useEffect(() => { retry.current = submit; });
  useEffect(() => {
    if (!problem?.offline) return;
    const go = () => void retry.current();
    window.addEventListener("online", go);
    return () => window.removeEventListener("online", go);
  }, [problem]);

  if (sent) {
    const failed = photos.filter((p) => p.state === "failed"), waiting = photos.some((p) => p.state === "ready");
    const share = `Necesitamos ayuda en ${f.placeName}: ${f.needs.map((n) => NEEDS[n].toLowerCase()).join(", ")}. ${location.origin}/ayuda/${sent.code}`;
    return (
      <div className="stack">
        <h1 ref={title} tabIndex={-1}>Tu ayuda ya está publicada</h1>
        <p className="code">{sent.code}</p>
        <p>Las instituciones de tu zona la están recibiendo. Si alguien quiere ayudarte, verás su número en <Link href="/mis-ayudas">Mis ayudas</Link>, desde este mismo teléfono.</p>
        {photos.length > 0 && <div aria-live="polite" className={`note ${failed.length ? "note--warn" : ""}`}>
          {waiting ? "Subiendo las fotos…" : failed.length ? <div className="stack-s"><p>La ayuda se publicó, pero {failed.length === 1 ? "una foto no subió" : `${failed.length} fotos no subieron`}. {failed[0]!.problem}</p><button className="btn" onClick={() => sendPhotos(sent.token, photos)}>Reintentar fotos</button></div> : "Fotos recibidas. Una institución las revisa antes de mostrarlas."}
        </div>}
        <PushButton audience="request" token={sent.token} label="Avisarme cuando respondan" done="Listo. Te avisaremos en este teléfono." />
        <a className="btn" href={`https://wa.me/?text=${encodeURIComponent(share)}`} target="_blank" rel="noreferrer">Compartir por WhatsApp</a>
        <button type="button" className="linklike" onClick={() => { setF({ ...EMPTY, clientKey: uuid(), name: f.name, phone: f.phone, cantonId: f.cantonId, placeId: f.placeId, placeName: f.placeName }); setPhotos([]); setSent(null); setNearby([]); }}>Pedir ayuda para otra familia</button>
      </div>
    );
  }

  const err = (k: string) => errors[k] && <p className="error" id={`e-${k}`}>{errors[k]}</p>;
  const listed = ORDER.filter((k) => errors[k]);
  const streets = f.reference.length > 1 ? catalog.streets.filter((s) => normalize(s).includes(normalize(f.reference))).slice(0, 8) : [];
  return (
    <form className="stack" noValidate onSubmit={(e) => { e.preventDefault(); void submit(); }}>
      <div className="stack-s"><h1>Pedir ayuda</h1><p className="soft">Toma un minuto. No necesitas cuenta.</p></div>
      {restored && <p className="note row between"><span>Recuperamos lo que habías escrito.</span><button type="button" className="linklike" onClick={() => { setF({ ...EMPTY, clientKey: uuid() }); setRestored(false); }}>Empezar de cero</button></p>}
      <div ref={alertBox} tabIndex={-1} role="alert" hidden={!problem && !listed.length} className="note note--bad stack-s">
        {listed.length ? <><strong>Falta completar algo</strong><ul>{listed.map((k) => <li key={k}><a href={`#${k}`} onClick={(e) => { e.preventDefault(); document.getElementById(k)?.focus(); }}>{errors[k]}</a></li>)}</ul></>
          : problem && <p><strong>Todavía no se publicó.</strong> {problem.message} {problem.offline && "Guardamos lo que escribiste. Se enviará solo cuando vuelva la señal, no cierres esta página."}</p>}
      </div>
      {!ready && <p role="status">Cargando el formulario…</p>}
      {/* Bloqueado hasta que responde: en un teléfono lento, un toque temprano se perdería. */}
      <fieldset className="steps" disabled={!ready}>
        <section>
          <h2 id="t-needs">¿Qué necesitan?</h2>
          <div className="chips" role="group" aria-labelledby="t-needs" aria-describedby={errors.needs && "e-needs"}>
            {keysOf(NEEDS).map((n, i) => <label key={n} className="chip"><input id={i === 0 ? "needs" : undefined} type="checkbox" checked={f.needs.includes(n)} onChange={() => set({ needs: toggle(f.needs, n) })} /><Icon name={n} />{NEEDS[n]}</label>)}
          </div>{err("needs")}
          <Group className="field" label="¿Para cuándo?" radio>
            <div className="chips chips--row">{keysOf(URGENCY).map((u, i) => <label key={u} className="chip"><input id={i === 0 ? "urgency" : undefined} type="radio" name="urgency" checked={f.urgency === u} onChange={() => set({ urgency: u })} />{URGENCY[u]}</label>)}</div>{err("urgency")}
          </Group>
          <div className="field"><label htmlFor="people">¿Para cuántas personas?</label>
            <div className="stepper">
              <button type="button" className="btn" aria-label="Una menos" onClick={() => set({ people: Math.max(1, (f.people || 1) - 1) })}>−</button>
              <input id="people" type="number" inputMode="numeric" min={1} max={5000} value={f.people || ""} aria-invalid={!!errors.people} onChange={(e) => set({ people: Math.min(5000, Math.max(0, Math.trunc(Number(e.target.value)))) })} />
              <button type="button" className="btn" aria-label="Una más" onClick={() => set({ people: Math.min(5000, (f.people || 0) + 1) })}>+</button>
            </div>{err("people")}
          </div>
          <Group className="field" label="¿Hay entre ellas?" hint="(opcional, solo lo ven instituciones)">
            <div className="chips">{keysOf(GROUPS).map((g) => <label key={g} className="chip"><input type="checkbox" checked={f.groups.includes(g)} onChange={() => set({ groups: toggle(f.groups, g) })} />{GROUPS[g]}</label>)}</div>
          </Group>
        </section>

        <section onFocus={() => step("form_place")}>
          <h2>¿Dónde?</h2>
          <button type="button" className="btn" onClick={locate}><Icon name="mapa" />Usar mi ubicación</button>
          <div aria-live="polite">
            {locating && <p>{locating}</p>}
            {f.lat != null && <p className="note note--ok row between"><span>Ubicación agregada{f.accuracy ? `, con unos ${f.accuracy} m de margen` : ""}.</span><button type="button" id="lat" className="linklike" onClick={() => { set({ lat: null, lng: null, accuracy: null }); setNearby([]); }}>Quitar</button></p>}
          </div>{err("lat")}
          {nearby.length > 1 && <div className="stack-s"><p className="hint">¿No es {f.placeName}? Cerca también están:</p><div className="row">{nearby.filter((p) => p.id !== f.placeId).slice(0, 3).map((p) => <button key={p.id} type="button" className="btn" onClick={() => set({ cantonId: p.canton_id, placeId: p.id, placeName: p.name })}>{p.name}</button>)}</div></div>}
          <div className="field"><label htmlFor="cantonId">Cantón</label>
            <select id="cantonId" value={f.cantonId ?? ""} aria-invalid={!!errors.cantonId} onChange={(e) => { setCatalog({ places: [], streets: [] }); set({ cantonId: Number(e.target.value) || null, placeId: null, placeName: "" }); }}>
              <option value="">Elige</option>{cantons.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>{err("cantonId")}
          </div>
          <div className="field"><label htmlFor="placeName">Barrio, recinto o sector</label>
            <PlaceField places={catalog.places} value={f.placeName} invalid={!!errors.placeName} describedBy="h-place" disabled={!f.cantonId}
              onText={(t) => set({ placeName: t, placeId: catalog.places.find((p) => normalize(p.name) === normalize(t))?.id ?? null })} onPick={(p) => set({ placeId: p.id, placeName: p.name })} />
            <p className="hint" id="h-place">Si no aparece, escríbelo igual.</p>{err("placeName")}
          </div>
          <div className="field"><label htmlFor="reference">Calle o referencia <span className="hint">(opcional, solo la ven instituciones)</span></label>
            <input id="reference" type="text" maxLength={140} list="calles" value={f.reference} onChange={(e) => set({ reference: e.target.value })} />
            <datalist id="calles">{streets.map((s) => <option key={s} value={s} />)}</datalist>
          </div>
        </section>

        <section>
          <h2>Detalles y fotos</h2>
          <div className="field"><label htmlFor="details">Algo más que deban saber <span className="hint">(opcional, se publica)</span></label>
            <textarea id="details" maxLength={400} value={f.details} aria-invalid={!!errors.details} onChange={(e) => set({ details: e.target.value })} placeholder="Ejemplo: entró agua a la casa y perdimos los colchones." />{err("details")}
          </div>
          {photos.length > 0 && <ul className="shots">{photos.map((p, i) => <li key={p.key}><img src={p.url} alt={`Foto ${i + 1}`} /><button type="button" className="linklike" onClick={() => { URL.revokeObjectURL(p.url); setPhotos((old) => old.filter((x) => x.key !== p.key)); }}>Quitar<span className="vh"> foto {i + 1}</span></button></li>)}</ul>}
          {photos.length < 3 && <div className="field"><label className="btn" htmlFor="photos">{photos.length ? "Agregar otra foto" : "Agregar fotos"}</label>
            <input id="photos" className="vh" type="file" accept="image/*" multiple onChange={(e) => { void addPhotos(e.target.files); e.target.value = ""; }} /><p className="hint">Hasta 3. Muestra el daño, no las caras.</p></div>}
        </section>

        <section onFocus={() => step("form_contact")}>
          <h2>¿Cómo te contactan?</h2>
          <div className="field"><label htmlFor="name">Tu nombre</label><input id="name" type="text" autoComplete="name" maxLength={80} value={f.name} aria-invalid={!!errors.name} onChange={(e) => set({ name: e.target.value })} />{err("name")}</div>
          <div className="field"><label htmlFor="phone">Tu celular</label><input id="phone" type="tel" autoComplete="tel" inputMode="tel" maxLength={20} placeholder="0991234567" value={f.phone} aria-invalid={!!errors.phone} onChange={(e) => set({ phone: e.target.value })} />{err("phone")}</div>
          <p className="note"><strong>Se publica:</strong> tu primer nombre, el barrio y lo que necesitan. <strong>Solo lo ven instituciones aprobadas:</strong> tu celular, la calle y la ubicación exacta. <Link href="/privacidad">Más sobre tus datos</Link></p>
          <button className="btn btn--main btn--wide" disabled={busy}>{busy ? "Publicando…" : problem?.offline ? "Reintentar" : "Publicar ayuda"}</button>
        </section>
      </fieldset>
    </form>
  );
}
