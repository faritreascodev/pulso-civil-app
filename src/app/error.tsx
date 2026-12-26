"use client";
export default function ErrorPage({ reset }: { reset: () => void }) {
  return <div className="narrow stack"><h1>Algo falló de nuestro lado</h1><p>Intenta otra vez en un momento. Si hay vidas en peligro, llama al 911.</p><p><button className="btn btn--main" onClick={reset}>Reintentar</button></p></div>;
}
