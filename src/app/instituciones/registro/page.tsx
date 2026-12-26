import type { Metadata } from "next";
import { RegisterForm } from "@/components/AuthForms";
import { sql } from "@/lib/db";
export const metadata: Metadata = { title: "Registrar institución" };
export default async function Page() {
  const cantons = await sql<{ id: number; name: string }[]>`select id, name from cantons order by name`;
  return <div className="narrow stack"><div className="stack-s"><h1>Registrar institución</h1><p>Recibe avisos de tu zona, mira los contactos y coordina entregas sin repetir esfuerzos con otras organizaciones.</p></div><RegisterForm cantons={[...cantons]} /></div>;
}
