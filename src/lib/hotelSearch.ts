// Busca de hotéis 100% gratuita, executada no NAVEGADOR:
// - Photon (komoot, OpenStreetMap, tolerante a erros) + Nominatim para o nome (Nominatim máx. 1 req/s).
// - Se o nome não aparece, procura o lugar (praia/bairro) e lista hospedagens com nome parecido ao redor.
// - Link colado da Booking/TripAdvisor vira hotel direto (nome, cidade, código do TripAdvisor).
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
  { metros: 300, rotulo: "300 m" },
  { metros: 500, rotulo: "500 m" },
  { metros: 1000, rotulo: "1 km" },
  { metros: 2000, rotulo: "2 km" },
] as const;

export const RAIO_MAXIMO = 2000;

const NOMINATIM = "https://nominatim.openstreetmap.org";
const OVERPASS_ENDPOINTS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
  "https://overpass.private.coffee/api/interpreter",
];
const HOTEL_TYPES = ["hotel", "motel", "guest_house", "hostel", "apartment", "chalet"];

/** Hospedagens do OSM ao redor de um ponto: tourism=hotel/pousada/... + leisure=resort. */
function consultaHospedagens(raio: number, lat: number, lon: number, filtroNome = ""): string {
  const around = `(around:${raio},${lat.toFixed(6)},${lon.toFixed(6)})`;
  return `(nwr${around}[tourism~"^(${HOTEL_TYPES.join("|")})$"]${filtroNome};nwr${around}[leisure=resort]${filtroNome};);`;
}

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

async function nominatimBuscar(termo: string, signal?: AbortSignal): Promise<OsmHotel[]> {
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

/** Autocomplete simples pelo nome (só Nominatim). Prefira buscarHotelInteligente na tela. */
export async function buscarHotelPorNome(q: string, signal?: AbortSignal): Promise<OsmHotel[]> {
  const termo = q.trim();
  if (termo.length < 3) return [];
  return nominatimBuscar(termo, signal);
}

// ---------- Busca inteligente (Photon + Nominatim + região via Overpass) ----------

const PHOTON = "https://photon.komoot.io/api/";

// Palavras que atrapalham a busca exata (o OSM costuma ter só "Valentina", sem "Hotel"/"Praia").
const PALAVRAS_GENERICAS = new Set([
  "hotel", "hoteis", "pousada", "pousadas", "hostel", "albergue", "resort", "flat", "motel", "inn", "suites", "suite",
  "praia", "beach", "de", "da", "do", "das", "dos", "na", "no", "em", "e", "the", "sp", "rj", "litoral", "norte", "sul",
]);

/** Minúsculas, sem acento, sem pontuação. */
export function semAcento(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
}

/** Palavras que realmente identificam o hotel/lugar (sem genéricas, mínimo 3 letras). */
export function palavrasChave(q: string): string[] {
  return semAcento(q).split(" ").filter((p) => p.length >= 3 && !PALAVRAS_GENERICAS.has(p));
}

const ACENTOS: Record<string, string> = { a: "[aáàâã]", e: "[eéê]", i: "[ií]", o: "[oóôõ]", u: "[uúü]", c: "[cç]" };
/** Regex do Overpass que ignora acentos, ex.: "barequecaba" -> "bareq[uúü][eéê][cç]aba". */
export function regexSemAcento(palavra: string): string {
  return semAcento(palavra).split("").map((ch) => ACENTOS[ch] ?? ch).join("");
}

const TIPOS_HOSPEDAGEM = new Set([...HOTEL_TYPES, "resort", "camp_site", "hospedagem"]);
const ehHospedagem = (h: OsmHotel) => !!h.kind && TIPOS_HOSPEDAGEM.has(h.kind);

interface PhotonFeature {
  geometry: { coordinates: [number, number] };
  properties: Record<string, string | number | undefined>;
}

async function photonBuscar(termo: string, signal?: AbortSignal, soHospedagem = false): Promise<OsmHotel[]> {
  const filtro = soHospedagem ? "&osm_tag=tourism" : "";
  const r = await fetch(`${PHOTON}?q=${encodeURIComponent(termo)}&limit=20${filtro}`, { signal });
  if (!r.ok) throw new Error(`Photon respondeu ${r.status}`);
  const j = (await r.json()) as { features?: PhotonFeature[] };
  return (j.features || [])
    .map((f): OsmHotel | null => {
      const p = f.properties;
      const tipo = String(p.osm_type || "").toUpperCase();
      const osm_type: OsmType | null = tipo === "N" ? "node" : tipo === "W" ? "way" : tipo === "R" ? "relation" : null;
      if (!osm_type || !p.osm_id || !p.name) return null;
      const cidade = (p.city || p.town || p.village || p.county || null) as string | null;
      const rua = [p.street, p.housenumber].filter(Boolean).join(", ");
      return {
        osm_type,
        osm_id: Number(p.osm_id),
        name: String(p.name),
        lat: f.geometry.coordinates[1],
        lon: f.geometry.coordinates[0],
        address: [rua, p.district || p.locality, cidade].filter(Boolean).join(" – ") || null,
        city: cidade,
        country: (p.country as string) || null,
        website: null,
        kind: p.osm_key === "tourism" ? String(p.osm_value) : String(p.osm_value || p.osm_key || ""),
      };
    })
    .filter((h): h is OsmHotel => !!h);
}

/** Acha o centro de um lugar (praia, bairro, cidade) pelo Photon. */
async function localizarLugar(termo: string, signal?: AbortSignal): Promise<{ lat: number; lon: number; nome: string } | null> {
  const r = await fetch(`${PHOTON}?q=${encodeURIComponent(termo)}&limit=1`, { signal });
  if (!r.ok) return null;
  const j = (await r.json()) as { features?: PhotonFeature[] };
  const f = j.features?.[0];
  if (!f) return null;
  return { lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0], nome: String(f.properties.name || termo) };
}

/** Hospedagens num raio (até 5 km) cujo nome contém alguma das palavras (sem acento). */
async function overpassPorNome(lat: number, lon: number, raio: number, palavras: string[], signal?: AbortSignal): Promise<OsmHotel[]> {
  const filtroNome = palavras.length ? `[name~"${palavras.map(regexSemAcento).join("|")}",i]` : "";
  const query = `[out:json][timeout:25];` + consultaHospedagens(raio, lat, lon, filtroNome) + `out center tags 150;`;
  for (const ep of OVERPASS_ENDPOINTS) {
    if (signal?.aborted) return [];
    try {
      const els = await overpassPost(ep, query);
      return els
        .map((e): OsmHotel | null => {
          const p = e.center || (e.lat !== undefined && e.lon !== undefined ? { lat: e.lat, lon: e.lon } : null);
          const tags = e.tags || {};
          if (!p || !tags.name) return null;
          return {
            osm_type: e.type, osm_id: e.id, name: tags.name, lat: p.lat, lon: p.lon,
            address: enderecoDasTags(tags), city: tags["addr:city"] || null, country: tags["addr:country"] || null,
            website: siteDasTags(tags), kind: tags.tourism || (tags.leisure === "resort" ? "resort" : null), distance: distanciaMetros(lat, lon, p.lat, p.lon),
          };
        })
        .filter((h): h is OsmHotel => !!h)
        .sort((a, b) => (a.distance ?? 0) - (b.distance ?? 0));
    } catch {
      /* tenta o próximo servidor */
    }
  }
  return [];
}

/** Pontua o quanto o nome do resultado bate com o que a pessoa digitou (0 a 1). */
export function semelhanca(digitado: string, nome: string): number {
  const alvo = palavrasChave(digitado);
  if (!alvo.length) return 0;
  const n = semAcento(nome);
  const acertos = alvo.filter((p) => n.includes(p) || n.split(" ").some((w) => w.length >= 4 && (w.startsWith(p) || p.startsWith(w)))).length;
  return acertos / alvo.length;
}

const chave = (h: OsmHotel) => `${h.osm_type}/${h.osm_id}`;

export interface ResultadoBusca {
  hoteis: OsmHotel[];
  /** Quando o nome não foi achado direto: lugar usado na busca por região (ex.: "Barequeçaba"). */
  regiao: string | null;
  /** true se algum resultado é hospedagem com nome parecido com o digitado. */
  achou: boolean;
  /** Ponto para "ver mais hospedagens perto": o lugar digitado ou o 1º resultado. */
  centro?: { lat: number; lon: number; nome: string } | null;
}

/**
 * Busca tolerante, toda gratuita e no navegador:
 * 1) Photon (só hospedagens) + Photon geral + Nominatim, com e sem palavras genéricas;
 * 2) se não achar hospedagem com nome parecido: localiza o lugar (as últimas palavras, ex. "Barequeçaba")
 *    e procura no Overpass hospedagens em até 5 km cujo nome contém as primeiras palavras (ex. "Valentina");
 * 3) se ainda assim nada: lista as hospedagens do lugar (até 3 km) para a pessoa escolher.
 */
export async function buscarHotelInteligente(q: string, signal?: AbortSignal): Promise<ResultadoBusca> {
  const termo = q.trim();
  const chaves = palavrasChave(termo);
  if (termo.length < 3) return { hoteis: [], regiao: null, achou: false };
  const enxuto = chaves.join(" ");

  const tentativas = await Promise.allSettled([
    photonBuscar(termo, signal, true),
    photonBuscar(termo, signal),
    enxuto && enxuto !== semAcento(termo) ? photonBuscar(enxuto, signal, true) : Promise.resolve([]),
    nominatimBuscar(termo, signal),
  ]);
  if (signal?.aborted) return { hoteis: [], regiao: null, achou: false };

  const mapa = new Map<string, OsmHotel>();
  for (const t of tentativas) if (t.status === "fulfilled") for (const h of t.value) if (!mapa.has(chave(h))) mapa.set(chave(h), h);
  const ordenar = (lista: OsmHotel[]) =>
    lista.sort((a, b) => Number(ehHospedagem(b)) - Number(ehHospedagem(a)) || semelhanca(termo, b.name) - semelhanca(termo, a.name));
  // Lugares (cidade, bairro, praia) não são hotéis: viram o "centro" para listar hospedagens ao redor.
  const todosDiretos = ordenar([...mapa.values()]);
  const ehLugar = (h: OsmHotel) => !ehHospedagem(h) && ["city", "town", "village", "suburb", "neighbourhood", "beach", "island", "hamlet", "quarter", "municipality", "administrative", "locality", "bay"].includes(h.kind ?? "");
  const lugarDigitado = todosDiretos.find(ehLugar) ?? null;
  const diretos = todosDiretos.filter((h) => ehHospedagem(h) || semelhanca(termo, h.name) >= 0.5).slice(0, 15);
  const bons = diretos.filter((h) => ehHospedagem(h) && semelhanca(termo, h.name) >= 0.5);
  const centroDe = (h: OsmHotel | null | undefined) => (h ? { lat: h.lat, lon: h.lon, nome: h.city || h.name } : null);
  if (!bons.length && lugarDigitado) {
    // A pessoa digitou um lugar ("Ubatuba", "Copacabana"): lista as hospedagens dele.
    const todos = await overpassPorNome(lugarDigitado.lat, lugarDigitado.lon, 3000, [], signal);
    if (todos.length) return { hoteis: todos.slice(0, 60), regiao: lugarDigitado.name, achou: false, centro: centroDe(lugarDigitado) };
  }
  if (bons.length || chaves.length < 2) return { hoteis: diretos, regiao: null, achou: bons.length > 0, centro: centroDe(bons[0] ?? lugarDigitado ?? diretos[0]) };

  // Região: tenta "nome = primeiras palavras" + "lugar = resto", do lugar mais específico ao mais amplo.
  for (let k = 1; k < chaves.length; k++) {
    if (signal?.aborted) break;
    const nome = chaves.slice(0, k);
    const lugarTxt = chaves.slice(k).join(" ");
    const lugar = await localizarLugar(lugarTxt, signal).catch(() => null);
    if (!lugar) continue;
    const porNome = await overpassPorNome(lugar.lat, lugar.lon, 5000, nome, signal);
    if (porNome.length) return { hoteis: porNome.slice(0, 20), regiao: lugar.nome, achou: true, centro: lugar };
    const todos = await overpassPorNome(lugar.lat, lugar.lon, 3000, [], signal);
    if (todos.length) return { hoteis: todos.slice(0, 60), regiao: lugar.nome, achou: false, centro: lugar };
  }
  return { hoteis: diretos, regiao: null, achou: false, centro: centroDe(diretos[0]) };
}

/** "Ver mais hospedagens": todas as hospedagens do OSM num raio (padrão 3 km), da mais perto à mais longe. */
export async function hospedagensPerto(lat: number, lon: number, raio = 3000, signal?: AbortSignal): Promise<OsmHotel[]> {
  return overpassPorNome(lat, lon, raio, [], signal);
}

// ---------- Link colado (Booking / TripAdvisor) ----------

export interface HotelDoLink {
  fonte: "Booking.com" | "TripAdvisor";
  nome: string;
  cidade: string | null;
  pais: string | null;
  booking_url: string | null;
  tripadvisor_key: string | null;
}

const titulo = (s: string) => s.replace(/\s+/g, " ").trim().replace(/\b\p{L}/gu, (c) => c.toUpperCase());

/** Reconhece o link de um hotel na Booking ou no TripAdvisor e tira dele o nome (e a cidade, no TripAdvisor). */
export function interpretarLink(texto: string): HotelDoLink | null {
  const t = texto.trim();
  const bk = t.match(/^https?:\/\/(?:www\.|m\.)?booking\.com\/hotel\/([a-z]{2})\/([^/?#.]+)(?:\.[a-z-]+)?\.html/i);
  if (bk) {
    const pais = bk[1].toLowerCase();
    return {
      fonte: "Booking.com", nome: titulo(decodeURIComponent(bk[2]).replace(/-/g, " ")), cidade: null, pais: pais === "br" ? "Brasil" : pais.toUpperCase(),
      booking_url: `https://www.booking.com/hotel/${pais}/${bk[2]}.html`, tripadvisor_key: null,
    };
  }
  const ta = t.match(/^https?:\/\/(?:www\.)?tripadvisor\.[a-z.]+\/Hotel_Review-g(\d+)-d(\d+)-Reviews-(?:or\d+-)?([^.?#]+)\.html/i);
  if (ta) {
    const [nomeSlug, ...resto] = ta[3].split("-");
    const lugar = resto.join(" ").replace(/_/g, " ");
    const cidade = lugar.replace(/\s+(State|Province|Region|District|County)\s+of\s+.*$/i, "").trim() || null;
    return { fonte: "TripAdvisor", nome: nomeSlug.replace(/_/g, " ").trim(), cidade, pais: null, booking_url: null, tripadvisor_key: `g${ta[1]}-d${ta[2]}` };
  }
  return null;
}

/** Coordenadas aproximadas de um lugar digitado (para hotel adicionado manualmente). */
export async function coordenadasDoLugar(termo: string): Promise<{ lat: number; lon: number } | null> {
  if (termo.trim().length < 3) return null;
  try {
    const l = await localizarLugar(termo.trim());
    return l ? { lat: l.lat, lon: l.lon } : null;
  } catch {
    return null;
  }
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

/** Lista hotéis dentro do raio (máx. 2 km) ao redor do ponto escolhido no mapa. */
export async function buscarHoteisNoRaio(lat: number, lon: number, raioPedido: number): Promise<ResultadoRaio> {
  const raio = Math.min(Math.max(raioPedido, 50), RAIO_MAXIMO);
  const query = `[out:json][timeout:25];` + consultaHospedagens(raio, lat, lon) + `out center tags;`;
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
            kind: tags.tourism || (tags.leisure === "resort" ? "resort" : null),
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
