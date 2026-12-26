import Link from "next/link";
export default function NotFound() {
  return <div className="narrow stack"><h1>No encontramos esta página</h1><p>Puede que la ayuda ya no esté publicada.</p><p><Link className="btn" href="/">Ver las ayudas</Link></p></div>;
}
