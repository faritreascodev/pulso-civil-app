import { useId } from "react";
/** Grupo de opciones con nombre. Reemplaza a fieldset y legend, que en Safari no se reacomodan al girar la pantalla. */
export function Group({ label, hint, className = "stack-s", radio, children }: { label: string; hint?: string; className?: string; radio?: boolean; children: React.ReactNode }) {
  const id = useId();
  return <div role={radio ? "radiogroup" : "group"} aria-labelledby={id} className={className}><p id={id}><span className="label">{label}</span>{hint && <span className="hint"> {hint}</span>}</p>{children}</div>;
}
