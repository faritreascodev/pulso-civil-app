"use client";
import { useState } from "react";
import { NEEDS, keysOf, type Need } from "@/lib/catalog";
import { Group } from "./Group";
import { Icon } from "./Icon";
import { PushButton } from "./PushButton";

export function AlertPreferences({ cantons }: { cantons: { id: number; name: string }[] }) {
  const [c, setC] = useState<number[]>([]);
  const [n, setN] = useState<Need[]>([]);
  const flip = <T,>(l: T[], v: T) => (l.includes(v) ? l.filter((x) => x !== v) : [...l, v]);
  return (
    <div className="stack-l">
      <Group className="stack-s" label="¿Dónde puedes ayudar?" hint="Sin elegir, toda la provincia"><div className="chips">{cantons.map((x) => <label key={x.id} className="chip"><input type="checkbox" checked={c.includes(x.id)} onChange={() => setC(flip(c, x.id))} />{x.name}</label>)}</div></Group>
      <Group className="stack-s" label="¿Con qué?" hint="Sin elegir, cualquier ayuda"><div className="chips">{keysOf(NEEDS).map((k) => <label key={k} className="chip"><input type="checkbox" checked={n.includes(k)} onChange={() => setN(flip(n, k))} /><Icon name={k} />{NEEDS[k]}</label>)}</div></Group>
      <PushButton audience="helper" cantons={c} needs={n} label="Activar avisos" done="Listo. Te avisaremos cuando alguien pida esta ayuda." />
    </div>
  );
}
