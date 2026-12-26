"use client";
import { useEffect } from "react";
import { measure } from "@/lib/client";
import type { METRICS } from "@/lib/schemas";

export function RegisterWorker() {
  // Espera a que la página termine: con mala señal, el formulario va primero.
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const go = () => void navigator.serviceWorker.register("/sw.js").catch(() => {});
    if (document.readyState === "complete") return go();
    window.addEventListener("load", go);
    return () => window.removeEventListener("load", go);
  }, []);
  return null;
}
export function Measure({ name }: { name: (typeof METRICS)[number] }) {
  useEffect(() => measure(name), [name]);
  return null;
}
/** Envía el filtro apenas cambia. Sin JavaScript queda el botón. */
export function AutoSubmit() {
  useEffect(() => {
    const send = (e: Event) => { const t = e.target as HTMLElement; if (t instanceof HTMLSelectElement && t.form?.dataset.auto) t.form.requestSubmit(); };
    document.addEventListener("change", send);
    return () => document.removeEventListener("change", send);
  }, []);
  return null;
}
