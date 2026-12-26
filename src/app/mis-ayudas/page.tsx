import type { Metadata } from "next";
import { MyRequests } from "@/components/MyRequests";

export const metadata: Metadata = { title: "Mis ayudas", robots: { index: false } };
export default function Page() {
  return <div className="narrow stack"><div className="stack-s"><h1>Mis ayudas</h1><p className="soft">Lo que publicaste desde este teléfono.</p></div><MyRequests /></div>;
}
