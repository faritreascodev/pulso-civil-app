import { logout } from "@/app/actions";
import { PanelNav } from "@/components/PanelNav";
import { sql } from "@/lib/db";
import { canSeeContacts, requireUser } from "@/lib/session";

export default async function Layout({ children }: { children: React.ReactNode }) {
  const u = await requireUser();
  const [n] = await sql`select count(*)::int as n from notifications where user_id = ${u.id} and read_at is null`;
  return (
    <div className="stack-l">
      <div className="stack-s">
        <div className="row between"><p><strong>{u.institution ?? "Administración"}</strong></p><form action={logout}><button className="linklike">Salir</button></form></div>
        {canSeeContacts(u) && <PanelNav admin={u.role === "admin"} unread={n!.n} />}
      </div>
      {children}
    </div>
  );
}
