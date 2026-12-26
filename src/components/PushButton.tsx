"use client";
import { useState } from "react";
import { api, measure, type ApiError } from "@/lib/client";

type Props = { audience: "request" | "staff" | "helper"; token?: string; cantons?: number[]; needs?: string[]; label: string; done: string };

/** Pide permiso solo cuando la persona toca el botón. */
export function PushButton({ audience, token, cantons = [], needs = [], label, done }: Props) {
  const [state, setState] = useState<"idle" | "busy" | "on">("idle");
  const [problem, setProblem] = useState("");
  async function enable() {
    setProblem("");
    if (!("serviceWorker" in navigator) || !("PushManager" in window))
      return setProblem(/iPhone|iPad/.test(navigator.userAgent) ? "En iPhone, primero toca Compartir y «Agregar a inicio». Luego ábrela desde ahí." : "Este navegador no recibe avisos. Prueba con Chrome o Firefox.");
    setState("busy");
    try {
      if ((await Notification.requestPermission()) !== "granted") throw { message: "Los avisos están bloqueados. Actívalos en los ajustes del navegador." };
      const reg = await navigator.serviceWorker.ready;
      const { key } = await (await fetch("/api/push")).json();
      const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }));
      const { keys } = sub.toJSON();
      await api("/api/push", { endpoint: sub.endpoint, p256dh: keys!.p256dh, auth: keys!.auth, audience, token, cantons, needs });
      measure("push_on");
      setState("on");
    } catch (e) {
      setState("idle");
      setProblem((e as ApiError).message ?? "No pudimos activar los avisos. Intenta otra vez.");
    }
  }
  return (
    <div className="stack-s" aria-live="polite">
      {state === "on" ? <p className="note note--ok">{done}</p> : <button type="button" className="btn" onClick={enable} disabled={state === "busy"}>{state === "busy" ? "Activando…" : label}</button>}
      {problem && <p className="error">{problem}</p>}
    </div>
  );
}
