import type { Metadata } from "next";
import { RequestForm } from "@/components/RequestForm";
import { sql } from "@/lib/db";

export const metadata: Metadata = { title: "Pedir ayuda" };
export default async function Page() {
  const cantons = await sql<{ id: number; name: string }[]>`select id, name from cantons order by name`;
  return <div className="narrow"><RequestForm cantons={[...cantons]} /></div>;
}
