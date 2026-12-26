import type { Metadata } from "next";
import Link from "next/link";
import { AlertPreferences } from "@/components/AlertPreferences";
import { sql } from "@/lib/db";

export const metadata: Metadata = { title: "Quiero ayudar" };
export default async function Page() {
  const cantons = await sql<{ id: number; name: string }[]>`select id, name from cantons order by name`;
  return (
    <div className="narrow stack-l">
      <div className="stack-s"><h1>Quiero ayudar</h1><p>Mira <Link href="/">las ayudas publicadas</Link> y ofrécete, o recibe un aviso en tu teléfono cuando alguien pida lo que puedes dar.</p></div>
      <AlertPreferences cantons={[...cantons]} />
      <p className="note">¿Representas a una organización? <Link href="/instituciones/registro">Regístrala</Link> para ver los contactos y hacerte cargo de ayudas.</p>
    </div>
  );
}
