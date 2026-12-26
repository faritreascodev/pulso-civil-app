import type { Metadata } from "next";
import { RecoverForms } from "@/components/AuthForms";
export const metadata: Metadata = { title: "Recuperar acceso" };
export default function Page() { return <div className="narrow stack"><h1>Recuperar acceso</h1><RecoverForms /></div>; }
