"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
export function PanelNav({ admin, unread }: { admin: boolean; unread: number }) {
  const path = usePathname();
  const tabs = [["/panel", "Ayudas"], ["/panel/avisos", unread ? `Avisos (${unread > 99 ? "99+" : unread})` : "Avisos"], ["/panel/datos", "Analítica"], ...(admin ? [["/panel/admin", "Administración"]] : [])];
  return <nav className="subnav" aria-label="Panel">{tabs.map(([href, label]) => <Link key={href} href={href!} aria-current={path === href ? "page" : undefined}>{label}</Link>)}</nav>;
}
