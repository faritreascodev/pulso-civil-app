import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { canSeeContacts, requireUser } from "@/lib/session";
export const metadata: Metadata = { title: "En revisión" };
export default async function Page() {
  const u = await requireUser();
  if (canSeeContacts(u)) redirect("/panel");
  return <div className="narrow stack"><h1>{u.status === "suspended" ? "El acceso está suspendido" : "Estamos revisando tu institución"}</h1><p>{u.status === "suspended" ? "Escribe a la administración de Pulso Civil para saber por qué." : `Te avisaremos a ${u.email} cuando puedas ver los contactos. Mientras tanto, las ayudas publicadas siguen visibles para todos.`}</p></div>;
}
