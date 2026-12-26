"use client";
import { useId, useState } from "react";
import { normalize } from "@/lib/text";

export type Place = { id: number; name: string; kind: string; parish: string | null };
type Props = { places: Place[]; value: string; invalid: boolean; describedBy: string; disabled: boolean; onText: (text: string) => void; onPick: (p: Place) => void };

/** Busca sin tildes entre los lugares del cantón. Si falta el barrio, vale lo escrito. */
export function PlaceField({ places, value, invalid, describedBy, disabled, onText, onPick }: Props) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(-1);
  const q = normalize(value);
  const found = q ? places.filter((p) => normalize(p.name).includes(q)).sort((a, b) => Number(normalize(b.name).startsWith(q)) - Number(normalize(a.name).startsWith(q))).slice(0, 30) : places.slice(0, 30);
  const pick = (p: Place) => { onPick(p); setOpen(false); setAt(-1); };
  const show = open && found.length > 0;
  return (
    <div className="combo">
      <input id="placeName" type="text" role="combobox" autoComplete="off" value={value} disabled={disabled} maxLength={80}
        placeholder={disabled ? "Primero elige el cantón" : "Escribe para buscar"}
        aria-expanded={show} aria-controls={id} aria-autocomplete="list" aria-invalid={invalid} aria-describedby={describedBy}
        aria-activedescendant={show && at >= 0 ? `${id}-${at}` : undefined}
        onFocus={() => setOpen(true)} onBlur={() => setOpen(false)}
        onChange={(e) => { onText(e.target.value); setOpen(true); setAt(-1); }}
        onKeyDown={(e) => {
          if (e.key === "Escape") setOpen(false);
          else if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); setAt((i) => Math.min(i + 1, found.length - 1)); }
          else if (e.key === "ArrowUp") { e.preventDefault(); setAt((i) => Math.max(i - 1, -1)); }
          else if (e.key === "Enter" && show && at >= 0) { e.preventDefault(); pick(found[at]!); }
        }} />
      <ul id={id} role="listbox" aria-label="Lugares" className="combo__list" hidden={!show}>
        {found.map((p, i) => (
          <li key={p.id} id={`${id}-${i}`} role="option" aria-selected={i === at} onMouseDown={(e) => { e.preventDefault(); pick(p); }}>
            {p.name}{p.parish && p.parish !== p.name && <small> {p.parish}</small>}
          </li>
        ))}
      </ul>
    </div>
  );
}
