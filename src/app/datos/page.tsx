import type { Metadata } from "next";
import { Dashboard, RangeForm, readRange } from "@/components/Dashboard";
import { analytics } from "@/lib/analytics";
import { sql } from "@/lib/db";
export const metadata: Metadata = { title: "Datos" };
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const range = readRange(await searchParams);
  const [data, cantons] = await Promise.all([analytics(range), sql<{ id: number; name: string }[]>`select id, name from cantons order by name`]);
  return <div className="stack-l"><div className="stack-s"><h1>Qué necesita Esmeraldas</h1><p className="soft">Cifras de lo publicado aquí. No equivalen a un censo de afectados.</p></div><RangeForm cantons={[...cantons]} {...range} /><Dashboard data={data} canton={range.canton} /></div>;
}
