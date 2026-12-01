import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import markerIcon from "leaflet/dist/images/marker-icon.png";
import markerIcon2x from "leaflet/dist/images/marker-icon-2x.png";
import markerShadow from "leaflet/dist/images/marker-shadow.png";
import type { OsmHotel } from "@/lib/hotelSearch";

// Corrige os ícones padrão do Leaflet no Vite.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
delete (L.Icon.Default.prototype as any)._getIconUrl;
L.Icon.Default.mergeOptions({ iconUrl: markerIcon, iconRetinaUrl: markerIcon2x, shadowUrl: markerShadow });

const chave = (h: OsmHotel) => `${h.osm_type}/${h.osm_id}`;

interface Props {
  centro: [number, number];
  ponto: [number, number] | null;
  raio: number; // metros
  hoteis: OsmHotel[];
  selecionados: Set<string>;
  onEscolherPonto: (lat: number, lon: number) => void;
  onAlternarHotel: (h: OsmHotel) => void;
}

/** Mapa OpenStreetMap com Leaflet direto (sem react-leaflet). */
export default function HotelMap({ centro, ponto, raio, hoteis, selecionados, onEscolherPonto, onAlternarHotel }: Props) {
  const divRef = useRef<HTMLDivElement>(null);
  const mapaRef = useRef<L.Map | null>(null);
  const camadaRef = useRef<L.LayerGroup | null>(null);
  const cbPonto = useRef(onEscolherPonto);
  const cbHotel = useRef(onAlternarHotel);
  cbPonto.current = onEscolherPonto;
  cbHotel.current = onAlternarHotel;

  useEffect(() => {
    if (!divRef.current || mapaRef.current) return;
    const mapa = L.map(divRef.current, { zoomControl: true, attributionControl: true }).setView(centro, 16);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>',
    }).addTo(mapa);
    mapa.on("click", (e: L.LeafletMouseEvent) => cbPonto.current(e.latlng.lat, e.latlng.lng));
    camadaRef.current = L.layerGroup().addTo(mapa);
    mapaRef.current = mapa;
    return () => {
      mapa.remove();
      mapaRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Recentraliza quando o centro muda (ex.: "Minha localização").
  useEffect(() => {
    mapaRef.current?.setView(centro, Math.max(mapaRef.current.getZoom(), 16));
  }, [centro]);

  // Redesenha ponto, círculo do raio e marcadores.
  useEffect(() => {
    const camada = camadaRef.current;
    if (!camada) return;
    camada.clearLayers();
    if (ponto) {
      L.circle(ponto, { radius: raio, color: "#2563eb", weight: 2, fillOpacity: 0.08 }).addTo(camada);
      L.circleMarker(ponto, { radius: 6, color: "#2563eb", fillColor: "#2563eb", fillOpacity: 1 }).addTo(camada);
    }
    hoteis.forEach((h) => {
      const sel = selecionados.has(chave(h));
      const m = sel
        ? L.marker([h.lat, h.lon])
        : L.circleMarker([h.lat, h.lon], { radius: 8, color: "#ea580c", weight: 2, fillColor: "#fff", fillOpacity: 1 });
      m.bindTooltip(h.name, { direction: "top" });
      m.on("click", () => cbHotel.current(h));
      m.addTo(camada);
    });
  }, [ponto, raio, hoteis, selecionados]);

  return <div ref={divRef} className="h-[280px] sm:h-[360px] w-full rounded-md border z-0" aria-label="Mapa para escolher o hotel" />;
}
