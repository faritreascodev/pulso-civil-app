"use client";
import Link from "next/link";
import { useActionState, useEffect, useState } from "react";
import { askReset, login, register, reset, type FormState } from "@/app/actions";
import { KINDS, NEEDS, keysOf } from "@/lib/catalog";
import { Icon } from "./Icon";

const Message = ({ s }: { s: FormState }) => (s.message ? <p role={s.ok ? "status" : "alert"} className={`note ${s.ok ? "note--ok" : "note--bad"}`}>{s.message}</p> : null);
function Input({ s, name, label, type = "text", auto, hint }: { s: FormState; name: string; label: string; type?: string; auto?: string; hint?: string }) {
  return <div className="field"><label htmlFor={name}>{label}</label><input id={name} name={name} type={type} autoComplete={auto} defaultValue={(s.values?.[name] as string) ?? ""} aria-invalid={!!s.fields?.[name]} aria-describedby={hint && `h-${name}`} required />{hint && <p className="hint" id={`h-${name}`}>{hint}</p>}{s.fields?.[name] && <p className="error">{s.fields[name]}</p>}</div>;
}
export function LoginForm() {
  const [s, go, busy] = useActionState(login, {});
  return <form action={go} className="stack" noValidate><Message s={s} /><Input s={s} name="email" label="Correo" type="email" auto="username" /><Input s={s} name="password" label="Contraseña" type="password" auto="current-password" /><button className="btn btn--main" disabled={busy}>Ingresar</button><p className="row between"><Link href="/recuperar">Olvidé mi contraseña</Link><Link href="/instituciones/registro">Registrar institución</Link></p></form>;
}
export function RecoverForms() {
  const [token, setToken] = useState("");
  // El código viaja tras # para que nunca llegue a los registros del servidor.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { setToken(location.hash.slice(1)); history.replaceState(null, "", location.pathname); }, []);
  const [a, ask, asking] = useActionState(askReset, {});
  const [b, change, changing] = useActionState(reset, {});
  if (token) return <form action={change} className="stack" noValidate><Message s={b} />{b.ok ? <Link className="btn btn--main" href="/ingresar">Ingresar</Link> : <><input type="hidden" name="token" value={token} /><Input s={b} name="password" label="Contraseña nueva" type="password" auto="new-password" hint="Al menos 12 caracteres" /><button className="btn btn--main" disabled={changing}>Cambiar contraseña</button></>}</form>;
  return <form action={ask} className="stack" noValidate><Message s={a} /><Input s={a} name="email" label="Correo de tu cuenta" type="email" auto="username" /><button className="btn btn--main" disabled={asking}>Enviar enlace</button></form>;
}
export function RegisterForm({ cantons }: { cantons: { id: number; name: string }[] }) {
  const [s, go, busy] = useActionState(register, {});
  const had = (k: string, v: string) => ((s.values?.[k] as string[]) ?? []).includes(v);
  return (
    <form action={go} className="stack" noValidate key={JSON.stringify(s.values ?? {})}>
      <Message s={s} />
      <Input s={s} name="name" label="Nombre de la institución" auto="organization" />
      <div className="field"><label htmlFor="kind">Tipo</label><select id="kind" name="kind" defaultValue={(s.values?.kind as string) ?? ""} aria-invalid={!!s.fields?.kind}><option value="">Elige</option>{keysOf(KINDS).map((k) => <option key={k} value={k}>{KINDS[k]}</option>)}</select>{s.fields?.kind && <p className="error">{s.fields.kind}</p>}</div>
      <Input s={s} name="contactName" label="Persona de contacto" auto="name" />
      <Input s={s} name="phone" label="Celular" type="tel" auto="tel" />
      <Input s={s} name="email" label="Correo" type="email" auto="username" />
      <Input s={s} name="password" label="Contraseña" type="password" auto="new-password" hint="Al menos 12 caracteres" />
      <fieldset className="stack-s"><legend>¿En qué cantones trabajan? <span className="hint">Sin elegir, todos</span></legend><div className="chips">{cantons.map((c) => <label key={c.id} className="chip"><input type="checkbox" name="cantons" value={c.id} defaultChecked={had("cantons", String(c.id))} />{c.name}</label>)}</div></fieldset>
      <fieldset className="stack-s"><legend>¿Qué pueden dar? <span className="hint">Sin elegir, cualquier ayuda</span></legend><div className="chips">{keysOf(NEEDS).map((n) => <label key={n} className="chip"><input type="checkbox" name="needs" value={n} defaultChecked={had("needs", n)} /><Icon name={n} />{NEEDS[n]}</label>)}</div></fieldset>
      <div className="field"><label htmlFor="about">Qué hacen y cómo comprobarlo <span className="hint">(página, RUC o red social)</span></label><textarea id="about" name="about" maxLength={400} defaultValue={(s.values?.about as string) ?? ""} /></div>
      <p className="soft">Revisamos cada institución antes de mostrarle datos de contacto.</p>
      <button className="btn btn--main" disabled={busy}>{busy ? "Enviando…" : "Registrar institución"}</button>
    </form>
  );
}
