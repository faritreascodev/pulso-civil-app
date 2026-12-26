import type { Metadata } from "next";
import { LoginForm } from "@/components/AuthForms";
export const metadata: Metadata = { title: "Ingresar" };
export default function Page() { return <div className="narrow stack"><div className="stack-s"><h1>Ingreso de instituciones</h1><p className="soft">Para pedir u ofrecer ayuda no necesitas cuenta.</p></div><LoginForm /></div>; }
