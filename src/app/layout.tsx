import "./globals.css";
import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { RegisterWorker } from "@/components/Client";
import { Tabs } from "@/components/Tabs";
import { currentUser } from "@/lib/session";

export const metadata: Metadata = {
  title: { default: "Pulso Civil: ayudas en Esmeraldas", template: "%s | Pulso Civil" },
  description: "Pide ayuda en un minuto o encuentra a quién ayudar en los siete cantones de Esmeraldas.",
  metadataBase: new URL(process.env.APP_URL ?? "http://localhost:3000"),
  icons: { icon: "/icons/icon.svg", apple: "/icons/icon-192.png" },
};
export const viewport: Viewport = { themeColor: "#FAF8F2", width: "device-width", initialScale: 1 };
export const dynamic = "force-dynamic";

export default async function Layout({ children }: { children: React.ReactNode }) {
  const user = await currentUser().catch(() => null);
  return (
    <html lang="es-EC">
      <body>
        <a className="skip" href="#contenido">Saltar al contenido</a>
        <header className="masthead">
          <div className="masthead__in">
            <Link href="/" className="brand"><img src="/icons/icon.svg" alt="" width={26} height={26} />Pulso Civil</Link>
            <div className="account">{user ? <Link href="/panel">Panel</Link> : <Link href="/ingresar">Instituciones</Link>}</div>
          </div>
          <Tabs />
        </header>
        {process.env.DEMO_MODE !== "false" && <p className="demo"><strong>Demostración.</strong> Nadie atiende casos reales aquí.</p>}
        <p className="danger">¿Hay vidas en peligro? <a href="tel:911">Llama al 911</a></p>
        <main id="contenido" tabIndex={-1}>{children}</main>
        <footer className="foot"><div>
          <p>Pulso Civil conecta a quien necesita ayuda con quien puede darla. No reemplaza a los servicios de emergencia.</p>
          <p className="row"><Link href="/instituciones">Instituciones</Link><Link href="/avisos">Recibir avisos</Link><Link href="/privacidad">Privacidad</Link></p>
          <p><small>Lugares y calles: © colaboradores de OpenStreetMap, INEC, GeoNames y municipios.</small></p>
        </div></footer>
        <RegisterWorker />
      </body>
    </html>
  );
}
