"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "./Icon";

const TABS = [
  ["/", "Ayudas", "lista"], ["/mapa", "Mapa", "mapa"], ["/pedir", "Pedir ayuda", "mas"], ["/mis-ayudas", "Mis ayudas", "mio"], ["/datos", "Datos", "datos"],
] as const;
export function Tabs() {
  const path = usePathname();
  return (
    <nav className="tabs" aria-label="Principal">
      {TABS.map(([href, label, icon]) => (
        <Link key={href} href={href} className={href === "/pedir" ? "tabs__ask" : undefined} aria-current={path === href ? "page" : undefined}>
          <Icon name={icon} />{label}
        </Link>
      ))}
    </nav>
  );
}
