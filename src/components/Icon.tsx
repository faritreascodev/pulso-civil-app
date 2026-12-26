import type { Need } from "@/lib/catalog";

const PATHS: Record<Need | "lista" | "mapa" | "mas" | "mio" | "datos", string> = {
  agua: "M12 3s6 6.6 6 11a6 6 0 0 1-12 0c0-4.4 6-11 6-11Z",
  comida: "M3 12h18a9 9 0 0 1-6 8H9a9 9 0 0 1-6-8ZM8 8c0-2 2-2 2-4M13 8c0-2 2-2 2-4",
  medicinas: "M9.5 20a4.6 4.6 0 0 1-6.500-6.500l7.500-7.500a4.600 4.600 0 0 1 6.500 6.500ZM7.500 9.500l6.500 6.500",
  salud: "M9 3h6v6h6v6h-6v6H9v-6H3V9h6Z",
  albergue: "M3 11 12 4l9 7M6 9.500V20h12V9.500M10 20v-6h4v6",
  ropa: "M8 4 3 7l2 4 2-1v10h10V10l2 1 2-4-5-3a4 4 0 0 1-8 0Z",
  higiene: "M9 8h6v12H9ZM10 8V5h4M12 5V3M7 20h10",
  limpieza: "M14 3 9.500 12M6 12h8l2 8H4ZM8 20v-3M12 20v-3",
  transporte: "M3 6h11v10H3ZM14 10h4l3 3v3h-7M7 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM17 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z",
  construccion: "M3 10 12 4l9 6M5 14h14M5 18h14M9 10v4M15 14v4",
  mascotas: "M12 12c3 0 5 3 5 5.500S14 20 12 20s-5 0-5-2.500S9 12 12 12ZM6 11V9M10 8V5M14 8V5M18 11V9",
  otra: "M5 12h.01M12 12h.01M19 12h.01",
  lista: "M4 6h16M4 12h16M4 18h10",
  mapa: "m3 6 6-2 6 2 6-2v14l-6 2-6-2-6 2ZM9 4v14M15 6v14",
  mas: "M12 5v14M5 12h14",
  mio: "M6 3h12v18l-6-4-6 4Z",
  datos: "M5 20V10M12 20V4M19 20v-7",
};
export const Icon = ({ name }: { name: keyof typeof PATHS }) => (
  <svg className="icon" viewBox="0 0 24 24" aria-hidden="true"><path d={PATHS[name]} /></svg>
);
