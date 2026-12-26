"use client";
import "leaflet/dist/leaflet.css";
import { useEffect, useRef } from "react";

export type Pin = { lat: number; lng: number; total: number; urgent: number; place: string; items: { code: string; text: string }[] };
export function MapView({ pins }: { pins: Pin[] }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let map: import("leaflet").Map | undefined, gone = false;
    void import("leaflet").then(({ default: L }) => {
      if (gone || !box.current) return;
      map = L.map(box.current, { scrollWheelZoom: false }).setView([0.85, -79.4], 9);
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 17, attribution: "© colaboradores de OpenStreetMap" }).addTo(map);
      const m = map, layer = L.layerGroup().addTo(m);
      /** Junta los puntos que quedarían a menos de 56 px para que siempre se puedan tocar. */
      const draw = () => {
      layer.clearLayers();
      const groups: (Pin & { x: number; y: number })[] = [];
      for (const p of [...pins].sort((a, b) => b.total - a.total)) {
        const at = m.project([p.lat, p.lng]);
        const near = groups.find((g) => Math.hypot(g.x - at.x, g.y - at.y) < 56);
        if (!near) { groups.push({ ...p, x: at.x, y: at.y }); continue; }
        near.total += p.total; near.urgent += p.urgent; near.items = [...near.items, ...p.items].slice(0, 5);
        if (!near.place.endsWith("y alrededores")) near.place += " y alrededores";
      }
      for (const p of groups) {
        const size = Math.min(50, 30 + Math.sqrt(p.total) * 4);
        const body = document.createElement("div");
        const h = body.appendChild(document.createElement("strong")); h.textContent = p.place;
        for (const i of p.items) { const a = body.appendChild(document.createElement("a")); a.href = `/ayuda/${i.code}`; a.textContent = i.text; a.style.cssText = "display:block;padding:6px 0"; }
        if (p.total > p.items.length) body.appendChild(document.createElement("small")).textContent = `y ${p.total - p.items.length} más`;
        L.marker([p.lat, p.lng], { title: `${p.place}: ${p.total}`, icon: L.divIcon({ className: `pin${p.urgent ? " pin--hoy" : ""}`, html: String(p.total), iconSize: [size, size] }) }).bindPopup(body).addTo(layer);
      }
      };
      if (pins.length) map.fitBounds(L.latLngBounds(pins.map((p) => [p.lat, p.lng])), { padding: [40, 40], maxZoom: 14 });
      draw();
      m.on("zoomend", draw);
    });
    return () => { gone = true; map?.remove(); };
  }, [pins]);
  return <div ref={box} className="map" role="region" aria-label="Mapa de ayudas activas" />;
}
