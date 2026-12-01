// Busca de hotéis 100% gratuita, executada no NAVEGADOR:
// - Nominatim (OpenStreetMap) para autocomplete pelo nome (máx. 1 req/s).
// - Overpass para hotéis dentro de um raio (o servidor Supabase é bloqueado pelo Overpass,
//   por isso esta chamada fica no navegador), com fallback de endpoints e, por último, Nominatim.

export type OsmType = "node" | "way" | "relation";

export interface OsmHotel {
  osm_type: OsmType;
  osm_id: number;
  name: string;
  lat: number;
  lon: number;
  address: string | null;
  city: string | null;
  country: string | null;
  website: string | null;
  kind: string | null;
  distance?: number; // metros
}

export const RAIOS = [
  { metros: 100, rotulo: "1 quadra (~100 m)" },
  { metros: 200, rotulo: "2 quadras (~200 m)" },
  { metros: 300, rotulo: "3 quadras (~300 m)" },
] as const;

export const RAIO_MAXIMO = 300;

const NOMINATIM = "https://nominatim.openstreetmap.org";
const OVERPASS_ENDPOINTS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
  "https://overpass.private.coffee/api/interpreter",
];
const HOTEL_TYPES = ["hotel", "motel", "guest_house", "hostel", "apartment"];

// ---------- utilidades ----------

export function distanciaMetros(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

export function formatarDistancia(m?: number): string {
  if (m === undefined) return "";
  return m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(1).replace(".", ",")} km`;
}

/** Extrai o hotel_key do TripAdvisor (gNNN-dNNN) de uma URL ou texto. */
export function extrairTripadvisorKey(texto: string): string | null {
  const m = texto.match(/g(\d+)-d(\d+)/i);
  return m ? `g${m[1]}-d${m[2]}` : null;
}

export function linkGoogleMaps(lat: number, lon: number): string {
  return `https://www.google.com/maps/search/?api=1&query=${lat},${lon}`;
}

function normalizarSite(url?: string | null): string | null {
  if (!url) return null;
  const u = url.trim().split(";")[0].trim();
  if (!u) return null;
  return /^https?:\/\//i.test(u) ? u : `https://${u}`;
}

function siteDasTags(tags: Record<string, string> | undefined | null): string | null {
  if (!tags) return null;
  return normalizarSite(tags["website"] || tags["contact:website"] || tags["url"] || null);
}

function enderecoDasTags(tags: Record<string, string>): string | null {
  const rua = [tags["addr:street"], tags["addr:housenumber"]].filter(Boolean).join(", ");
  const partes = [rua, tags["addr:suburb"], tags["addr:city"]].filter(Boolean);
  return partes.length ? partes.join(" – ") : null;
}

// ---------- Nominatim (limite 1 req/s) ----------

let ultimaChamadaNominatim = 0;
async function esperarVezNominatim() {
  const agora = Date.now();
  const espera = ultimaChamadaNominatim + 1100 - agora;
  ultimaChamadaNominatim = Math.max(agora, ultimaChamadaNominatim + 1100);
  if (espera > 0) await new Promise((r) => setTimeout(r, espera));
}

interface NominatimItem {
  osm_type: string;
  osm_id: number;
  lat: string;
  lon: string;
  name?: string;
  display_name: string;
  type?: string;
  category?: string;
  address?: Record<string, string>;
  extratags?: Record<string, string> | null;
}

function nominatimParaHotel(it: NominatimItem): OsmHotel | null {
  const tipo = (it.osm_type || "").toLowerCase();
  const osm_type: OsmType | null =
    tipo === "node" || tipo === "n" ? "node" : tipo === "way" || tipo === "w" ? "way" : tipo === "relation" || tipo === "r" ? "relation" : null;
  if (!osm_type) return null;
  const a = it.address || {};
  const cidade = a.city || a.town || a.village || a.municipality || null;
  const rua = [a.road, a.house_number].filter(Boolean).join(", ");
  const endereco = [rua, a.suburb, cidade].filter(Boolean).join(" – ") || it.display_name;
  return {
    osm_type,
    osm_id: Number(it.osm_id),
    name: it.name || it.display_name.split(",")[0],
    lat: Number(it.lat),
    lon: Number(it.lon),
    address: endereco,
    city: cidade,
    country: a.country || null,
    website: siteDasTags(it.extratags),
    kind: it.type || null,
  };
}

/** Autocomplete pelo nome (use com debounce de 600 ms no componente). */
export async function buscarHotelPorNome(q: string, signal?: AbortSignal): Promise<OsmHotel[]> {
  const termo = q.trim();
  if (termo.length < 3) return [];
  await esperarVezNominatim();
  if (signal?.aborted) return [];
  const url =
    `${NOMINATIM}/search?format=jsonv2&addressdetails=1&extratags=1&limit=8&accept-language=pt-BR` +
    `&q=${encodeURIComponent(termo)}`;
  const r = await fetch(url, { signal, headers: { Accept: "application/json" } });
  if (!r.ok) throw new Error(`Nominatim respondeu ${r.status}`);
  const dados = (await r.json()) as NominatimItem[];
  return dados.map(nominatimParaHotel).filter((h): h is OsmHotel => !!h);
}

// ---------- Overpass (raio) ----------

interface OverpassEl {
  type: OsmType;
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
}

async function overpassPost(endpoint: string, query: string): Promise<OverpassEl[]> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 25000);
  try {
    const r = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: "data=" + encodeURIComponent(query),
      signal: ctrl.signal,
    });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const j = await r.json();
    return (j.elements || []) as OverpassEl[];
  } finally {
    clearTimeout(t);
  }
}

async function nominatimNoRaio(lat: number, lon: number, raio: number): Promise<OsmHotel[]> {
  const dLat = raio / 111320;
  const dLon = raio / (111320 * Math.cos((lat * Math.PI) / 180));
  const viewbox = [lon - dLon, lat + dLat, lon + dLon, lat - dLat].join(",");
  await esperarVezNominatim();
  const url =
    `${NOMINATIM}/search?format=jsonv2&q=hotel&viewbox=${viewbox}&bounded=1&limit=40` +
    `&addressdetails=1&extratags=1&accept-language=pt-BR`;
  const r = await fetch(url, { headers: { Accept: "application/json" } });
  if (!r.ok) throw new Error(`Nominatim respondeu ${r.status}`);
  const dados = (await r.json()) as NominatimItem[];
  return dados
    .map(nominatimParaHotel)
    .filter((h): h is OsmHotel => !!h)
    .map((h) => ({ ...h, distance: distanciaMetros(lat, lon, h.lat, h.lon) }))
    .filter((h) => (h.distance ?? 0) <= raio);
}

export interface ResultadoRaio {
  hoteis: OsmHotel[];
  fonte: string;
  avisos: string[];
}

/** Lista hotéis dentro do raio (máx. 300 m) ao redor do ponto escolhido no mapa. */
export async function buscarHoteisNoRaio(lat: number, lon: number, raioPedido: number): Promise<ResultadoRaio> {
  const raio = Math.min(Math.max(raioPedido, 50), RAIO_MAXIMO);
  const query =
    `[out:json][timeout:25];` +
    `nwr(around:${raio},${lat.toFixed(6)},${lon.toFixed(6)})[tourism~"^(${HOTEL_TYPES.join("|")})$"];` +
    `out center tags;`;
  const avisos: string[] = [];
  for (const ep of OVERPASS_ENDPOINTS) {
    try {
      const els = await overpassPost(ep, query);
      const hoteis = els
        .map((e): OsmHotel | null => {
          const p = e.center || (e.lat !== undefined && e.lon !== undefined ? { lat: e.lat, lon: e.lon } : null);
          const tags = e.tags || {};
          if (!p) return null;
          return {
            osm_type: e.type,
            osm_id: e.id,
            name: tags.name || tags["name:pt"] || "Hospedagem sem nome",
            lat: p.lat,
            lon: p.lon,
            address: enderecoDasTags(tags),
            city: tags["addr:city"] || null,
            country: tags["addr:country"] || null,
            website: siteDasTags(tags),
            kind: tags.tourism || null,
            distance: distanciaMetros(lat, lon, p.lat, p.lon),
          };
        })
        .filter((h): h is OsmHotel => !!h)
        .sort((a, b) => (a.distance ?? 0) - (b.distance ?? 0));
      return { hoteis, fonte: new URL(ep).hostname, avisos };
    } catch (e) {
      avisos.push(`${new URL(ep).hostname}: ${(e as Error).message || "falhou"}`);
    }
  }
  const hoteis = (await nominatimNoRaio(lat, lon, raio)).sort((a, b) => (a.distance ?? 0) - (b.distance ?? 0));
  return { hoteis, fonte: "nominatim (alternativa)", avisos };
}
