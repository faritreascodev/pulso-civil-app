import type { MetadataRoute } from "next";
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Pulso Civil: ayudas en Esmeraldas", short_name: "Pulso Civil", lang: "es-EC", start_url: "/", display: "standalone", background_color: "#FAF8F2", theme_color: "#FAF8F2",
    icons: [{ src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }, { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" }, { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" }],
    shortcuts: [{ name: "Pedir ayuda", url: "/pedir" }, { name: "Mis ayudas", url: "/mis-ayudas" }],
  };
}
