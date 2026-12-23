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
  "hotel", "hoteis", "pousada", "pousadas", "hostel", "albergue", "resort", "flat", "motel", "inn", "suites", "suite", "all", "inclusive",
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

async function photonBuscar(termo: string, signal?: AbortSignal, soHospedagem = false, perto?: { lat: number; lon: number }): Promise<OsmHotel[]> {
  const filtro = (soHospedagem ? "&osm_tag=tourism" : "") + (perto ? `&lat=${perto.lat.toFixed(5)}&lon=${perto.lon.toFixed(5)}&location_bias_scale=0.1` : "");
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
  const query = `[out:json][timeout:30];` + consultaHospedagens(raio, lat, lon, filtroNome) + `out center tags 300;`;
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

// ---------- Busca com filtros (país, estado, cidade, praia/bairro, nome) ----------

export const PAISES: { nome: string; codigo: string }[] = [
  { nome: "Brasil", codigo: "br" }, { nome: "Argentina", codigo: "ar" }, { nome: "Chile", codigo: "cl" }, { nome: "Uruguai", codigo: "uy" },
  { nome: "Paraguai", codigo: "py" }, { nome: "Peru", codigo: "pe" }, { nome: "Colômbia", codigo: "co" }, { nome: "México", codigo: "mx" },
  { nome: "Estados Unidos", codigo: "us" }, { nome: "Canadá", codigo: "ca" }, { nome: "Portugal", codigo: "pt" }, { nome: "Espanha", codigo: "es" },
  { nome: "França", codigo: "fr" }, { nome: "Itália", codigo: "it" }, { nome: "Alemanha", codigo: "de" }, { nome: "Reino Unido", codigo: "gb" },
  { nome: "Grécia", codigo: "gr" }, { nome: "Holanda", codigo: "nl" }, { nome: "Suíça", codigo: "ch" }, { nome: "Japão", codigo: "jp" },
  { nome: "República Dominicana", codigo: "do" }, { nome: "Emirados Árabes", codigo: "ae" },
];

export const ESTADOS_BR: { uf: string; nome: string }[] = [
  ["AC", "Acre"], ["AL", "Alagoas"], ["AP", "Amapá"], ["AM", "Amazonas"], ["BA", "Bahia"], ["CE", "Ceará"], ["DF", "Distrito Federal"],
  ["ES", "Espírito Santo"], ["GO", "Goiás"], ["MA", "Maranhão"], ["MT", "Mato Grosso"], ["MS", "Mato Grosso do Sul"], ["MG", "Minas Gerais"],
  ["PA", "Pará"], ["PB", "Paraíba"], ["PR", "Paraná"], ["PE", "Pernambuco"], ["PI", "Piauí"], ["RJ", "Rio de Janeiro"], ["RN", "Rio Grande do Norte"],
  ["RS", "Rio Grande do Sul"], ["RO", "Rondônia"], ["RR", "Roraima"], ["SC", "Santa Catarina"], ["SP", "São Paulo"], ["SE", "Sergipe"], ["TO", "Tocantins"],
].map(([uf, nome]) => ({ uf, nome }));

export interface FiltrosHotel { nome: string; pais: string; estado: string; cidade: string; praia: string }

interface Lugar { lat: number; lon: number; nome: string; raio: number }

/** Centro e tamanho aproximado de praia/bairro/cidade/estado (Nominatim; Photon de reserva). */
async function localizarArea(f: FiltrosHotel, signal?: AbortSignal): Promise<Lugar | null> {
  const partes = [f.praia, f.cidade, f.estado, f.pais].map((x) => x.trim()).filter(Boolean);
  if (!partes.length) return null;
  const cc = PAISES.find((p) => semAcento(p.nome) === semAcento(f.pais))?.codigo;
  const [min, max] = f.praia.trim() ? [1500, 5000] : f.cidade.trim() ? [3000, 15000] : [20000, 20000];
  try {
    await esperarVezNominatim();
    const url = `${NOMINATIM}/search?format=jsonv2&limit=1&accept-language=pt-BR${cc ? `&countrycodes=${cc}` : ""}&q=${encodeURIComponent(partes.join(", "))}`;
    const r = await fetch(url, { signal, headers: { Accept: "application/json" } });
    if (r.ok) {
      const [it] = (await r.json()) as (NominatimItem & { boundingbox?: string[] })[];
      if (it) {
        const [s, n, w, e] = (it.boundingbox ?? []).map(Number);
        const meia = Number.isFinite(s) ? distanciaMetros(s, w, n, e) / 2 : min;
        return { lat: Number(it.lat), lon: Number(it.lon), nome: it.display_name.split(",").slice(0, 3).join(",").trim(), raio: Math.round(Math.min(max, Math.max(min, meia))) };
      }
    }
  } catch (e) {
    if ((e as Error).name === "AbortError") throw e;
  }
  const l = await localizarLugar(partes.join(", "), signal).catch(() => null);
  return l ? { ...l, raio: min } : null;
}

/**
 * Busca com filtros: localiza a área (praia > cidade > estado, dentro do país) e lista as hospedagens dela
 * (Overpass). Com nome, traz primeiro as de nome parecido (Overpass na área + Photon perto da área + Nominatim).
 */
export async function buscarComFiltros(f: FiltrosHotel, ampliar = 1, signal?: AbortSignal): Promise<ResultadoBusca & { raio: number | null }> {
  const nome = f.nome.trim();
  const palavras = palavrasChave(nome);
  const area = await localizarArea(f, signal);
  if (signal?.aborted) return { hoteis: [], regiao: null, achou: false, raio: null };
  const temLocal = !!(f.praia.trim() || f.cidade.trim());

  if (!area || !temLocal) {
    // Só nome (+ estado/país): busca por nome e fica com as hospedagens perto da área, se houver.
    if (!nome) return { hoteis: [], regiao: area?.nome ?? null, achou: false, raio: null };
    // País/estado inteiro é grande demais para filtrar por distância: só puxa os resultados para perto (viés) e ordena pelo nome.
    const r = await Promise.allSettled([
      photonBuscar(nome, signal, true, area ?? undefined),
      f.estado.trim() ? photonBuscar(`${nome} ${f.estado}`, signal, true, area ?? undefined) : Promise.resolve([]),
      nominatimBuscar([nome, f.estado, f.pais].map((x) => x.trim()).filter(Boolean).join(", "), signal),
    ]);
    const mapa = new Map<string, OsmHotel>();
    for (const t of r) if (t.status === "fulfilled") for (const h of t.value) if (ehHospedagem(h) || semelhanca(nome, h.name) >= 0.5) mapa.set(chave(h), h);
    const lista = [...mapa.values()].sort((a, b) => semelhanca(nome, b.name) - semelhanca(nome, a.name) || Number(ehHospedagem(b)) - Number(ehHospedagem(a)));
    return { hoteis: lista, regiao: area?.nome ?? null, achou: lista.some((h) => semelhanca(nome, h.name) >= 0.5), centro: area, raio: null };
  }

  const raio = Math.min(30000, Math.round(area.raio * ampliar));
  // Uma consulta ao Overpass por vez (ele limita chamadas paralelas); a de nome só se a lista geral veio cortada.
  const [todos, photon] = await Promise.all([
    overpassPorNome(area.lat, area.lon, raio, [], signal),
    nome ? photonBuscar(nome, signal, true, area).catch(() => []) : Promise.resolve([]),
  ]);
  const porNome = palavras.length && todos.length >= 300 ? await overpassPorNome(area.lat, area.lon, raio, palavras, signal) : [];
  const mapa = new Map<string, OsmHotel>();
  for (const h of [...porNome, ...todos]) mapa.set(chave(h), h);
  for (const h of photon) {
    const d = distanciaMetros(area.lat, area.lon, h.lat, h.lon);
    if (ehHospedagem(h) && d <= raio * 1.5 && !mapa.has(chave(h))) mapa.set(chave(h), { ...h, distance: d });
  }
  const lista = [...mapa.values()];
  const achou = !!nome && lista.some((h) => semelhanca(nome, h.name) >= 0.5);
  lista.sort((a, b) => (nome ? semelhanca(nome, b.name) - semelhanca(nome, a.name) : 0) || (a.distance ?? 0) - (b.distance ?? 0));
  return { hoteis: lista, regiao: area.nome, achou, centro: area, raio };
}

/** Links de busca já preenchidos, para quando o hotel não está no mapa gratuito. */
export function linksBuscaExterna(f: FiltrosHotel): { fonte: string; url: string }[] {
  const q = [f.nome, f.praia, f.cidade, f.estado, f.pais].map((x) => x.trim()).filter(Boolean).join(" ");
  return [
    { fonte: "Booking", url: `https://www.booking.com/searchresults.pt-br.html?ss=${encodeURIComponent(q)}` },
    { fonte: "TripAdvisor", url: `https://www.tripadvisor.com.br/Search?q=${encodeURIComponent(q)}` },
    { fonte: "Google", url: `https://www.google.com/search?q=${encodeURIComponent(`${q} hotel booking.com OR tripadvisor`)}` },
  ];
}

// ---------- Link colado (Booking / TripAdvisor) ----------

export interface HotelDoLink {
  fonte: "Booking.com" | "TripAdvisor";
  nome: string;
  cidade: string | null;
  pais: string | null;
  booking_url: string | null;
  tripadvisor_key: string | null;
  /** Link curto de compartilhamento (booking.com/Share-…): não traz o nome; a pessoa confirma nome e cidade. */
  curto?: string;
}

const titulo = (s: string) => s.replace(/\s+/g, " ").trim().replace(/(^|\s)\p{L}/gu, (c) => c.toUpperCase()).replace(/ (Da|De|Do|Das|Dos|E|Na|No)(?= )/g, (c) => c.toLowerCase());

/** Tira o endereço de dentro de um texto ("Olha este hotel: https://… legal, né?"), com ou sem https://. */
export function acharUrlHotel(texto: string): string | null {
  const m = texto.match(/(?:https?:\/\/)?(?:[a-z0-9-]+\.)*(?:booking\.com|tripadvisor\.[a-z]{2,3}(?:\.[a-z]{2})?)\/[^\s"'<>]+/i);
  if (!m) return null;
  const u = m[0].replace(/[.,;!)]+$/, "");
  return /^https?:\/\//i.test(u) ? u : `https://${u}`;
}

/** Nome do hotel que às vezes vem junto do link compartilhado pelo app ("Confira Hotel X na Booking.com: https://…"). */
export function nomeDoTexto(texto: string): string {
  const n = texto.replace(/https?:\/\/\S+|(?:[a-z0-9-]+\.)+[a-z]{2,}\/\S+/gi, " ").replace(/\?\S*=\S*/g, " ").replace(/\b(?:n[ao]|em|on|at|from|d[ao])?\s*(?:www\.)?booking(?:\.com)?\b/gi, " ")
    .replace(/^\s*(?:(?:oi|ol[aá])[,!]?\s+)?(?:confira|veja|olh[ae]|d[eê] uma olhada (?:em|n[ao])|encontrei|achei|check out|look at|i found)\b(?:\s+(?:isso|este hotel|esse hotel|que legal|est[ae]|ess[ae]|this))?/i, " ")
    .replace(/["“”:!|]+/g, " ").replace(/\s+/g, " ").replace(/^[\s,.;–-]+|[\s,.;–-]+$/g, "");
  return palavrasChave(n).length && n.length >= 4 && n.length <= 110 ? n : "";
}

export interface HotelPeloNome { nome: string; endereco: string | null; cidade: string | null; ta: string | null }
/** Resposta do servidor (TripAdvisor/Google) → lista da tela. No TripAdvisor o lugar é "Cidade, Estado, País"; no Google, um endereço. */
export function hoteisDoServidor(l: { nome: string; endereco: string | null; ta?: string | null }[]): HotelPeloNome[] {
  return l.map((h) => ({ nome: h.nome, endereco: h.endereco, ta: h.ta ?? null, cidade: h.ta ? h.endereco?.split(",")[0].trim() || null : cidadeDoEndereco(h.endereco) }));
}

/** Cidade no fim de um endereço ("Av. X, 10 - Centro, Poços de Caldas - MG, 37701-000, Brasil" → "Poços de Caldas"). */
export function cidadeDoEndereco(endereco: string | null): string | null {
  const p = (endereco ?? "").split(",").map((x) => x.trim()).filter((x) => x && !/^(?:brasil|brazil)$/i.test(x) && !/^[\d.\s-]+$/.test(x) && !/^[A-Z]{2}$/.test(x));
  if (!p.length) return null;
  const c = p[p.length - 1].replace(/\s*-\s*[A-Z]{2}$/, "").replace(/\s+\d{5}-?\d{3}$/, "").trim();
  return c && !/\d/.test(c) && !/^(?:r\.|rua|av\.?|avenida|al\.|alameda|estr\.?|estrada|rod\.?|rodovia|pra[çc]a)\s/i.test(c) ? c : null;
}

/** Por que um texto colado não serve como link de hotel (null = vazio ou link bom). */
export function problemaLink(texto: string): string | null {
  if (!texto.trim() || interpretarLink(texto)) return null;
  const u = acharUrlHotel(texto);
  if (u && /booking\.com/i.test(u)) return "Esse link é da lista de resultados da Booking, não de um hotel. Escreva o nome do hotel aqui no lugar do link.";
  if (u) return "Esse link do TripAdvisor não é da página de um hotel. Abra o hotel e copie o link de lá.";
  if (/^https?:\/\/|^www\./i.test(texto.trim())) return "Só funciona com link da Booking ou do TripAdvisor. Escreva o nome do hotel aqui no lugar do link.";
  return null; // é um nome
}

/** Reconhece o link de um hotel na Booking ou no TripAdvisor e tira dele o nome (e a cidade, no TripAdvisor). */
export function interpretarLink(texto: string): HotelDoLink | null {
  const t = acharUrlHotel(texto);
  if (!t) {
    // Frase do app da Booking sem o endereço ("Confira Hotel X na Booking.com!"): o nome já basta para localizar.
    const nome = /\bbooking(?:\.com)?\b/i.test(texto) && !/^\s*(?:https?:|www\.)/i.test(texto) ? nomeDoTexto(texto) : "";
    return nome ? { fonte: "Booking.com", nome, cidade: null, pais: null, booking_url: null, tripadvisor_key: null } : null;
  }
  const share = t.match(/^https?:\/\/(?:www\.|m\.)?booking\.com\/(?:Share-[\w-]+|(?:s|share|app_link|dl)\/[\w/-]+)/i);
  if (share) return { fonte: "Booking.com", nome: "", cidade: null, pais: null, booking_url: null, tripadvisor_key: null, curto: share[0] };
  // No computador o link curto vira a lista da cidade com o hotel em destaque: guarda só o destaque, sem datas nem rastreio.
  const destaque = /^https?:\/\/(?:www\.|m\.)?booking\.com\/searchresults/i.test(t) ? t.match(/[?&;]highlighted_hotels=(\d+)/i) : null;
  if (destaque) return { fonte: "Booking.com", nome: "", cidade: null, pais: null, booking_url: null, tripadvisor_key: null, curto: `https://www.booking.com/searchresults.html?highlighted_hotels=${destaque[1]}${(t.match(/[?&;]city=-?\d+/i)?.[0] ?? "").replace(/^./, "&")}` };
  const bk = t.match(/^https?:\/\/(?:www\.|m\.)?booking\.com\/hotel\/([a-z]{2})\/([^/?#.]+)(?:\.[a-z-]+)?\.html/i);
  if (bk) {
    const pais = bk[1].toLowerCase();
    return {
      fonte: "Booking.com", nome: titulo(decodeURIComponent(bk[2]).replace(/-/g, " ")), cidade: null, pais: pais === "br" ? "Brasil" : pais.toUpperCase(),
      booking_url: `https://www.booking.com/hotel/${pais}/${bk[2]}.html`, tripadvisor_key: null,
    };
  }
  const ta = t.match(/^https?:\/\/(?:[a-z]+\.)?tripadvisor\.[a-z.]+\/Hotel_Review-g(\d+)-d(\d+)-Reviews-(?:or\d+-)?([^.?#]+)\.html/i);
  if (ta) {
    const [nomeSlug, ...resto] = ta[3].split("-");
    const lugar = resto.join(" ").replace(/_/g, " ");
    const cidade = lugar.replace(/\s+(State|Province|Region|District|County)\s+of\s+.*$/i, "").trim() || null;
    return { fonte: "TripAdvisor", nome: nomeSlug.replace(/_/g, " ").trim(), cidade, pais: null, booking_url: null, tripadvisor_key: `g${ta[1]}-d${ta[2]}` };
  }
  const soCodigo = /tripadvisor\./i.test(t) && /Hotel_Review-g\d+-d\d+/i.test(t) ? extrairTripadvisorKey(t) : null;
  if (soCodigo) return { fonte: "TripAdvisor", nome: "", cidade: null, pais: null, booking_url: null, tripadvisor_key: soCodigo };
  return null;
}

/** Duas palavras iguais ou com 1 letra de diferença ("cassino" × "casino"); só para palavras de 5+ letras. */
export function quaseIgual(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.min(a.length, b.length) < 5 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  return a.slice(i + 1) === b.slice(i + 1) || a.slice(i) === b.slice(i + 1) || a.slice(i + 1) === b.slice(i);
}

/** 0 a 1: nome digitado × nome do mapa, SEM contar as palavras da cidade ("Poços de Caldas" não faz dois hotéis parecidos). */
export function notaNoLugar(digitado: string, nome: string, cidade: string | null): number {
  const fora = new Set(semAcento(cidade ?? "").split(" "));
  const limpa = (x: string) => palavrasChave(x).filter((p) => !fora.has(p));
  const a = limpa(digitado), b = limpa(nome);
  if (!a.length || !b.length) return semAcento(digitado) === semAcento(nome) ? 1 : 0;
  const em = (x: string[], y: string[]) => x.filter((p) => y.some((q) => quaseIgual(p, q))).length / x.length;
  return em(a, b) * 0.7 + em(b, a) * 0.3;
}

const noBrasil = (h: OsmHotel) => !h.country || /^(bra[sz]il|br)$/i.test(h.country);

/** Cidade escondida no fim do nome do link ("Palace Pocos de Caldas" → "Poços de Caldas"). Só vale nome de cidade idêntico. */
async function cidadeNoNome(nome: string, signal?: AbortSignal): Promise<{ cidade: string; resto: string } | null> {
  // "Cassino … Poços de Caldas By Nacional Inn": a rede hoteleira depois do "by" não faz parte do lugar.
  const p = nome.replace(/\s+by\s+.*$/i, "").replace(/\s[-–,]\s?|,/g, " ").trim().split(/\s+/);
  for (let k = Math.max(1, p.length - 5); k < p.length; k++) {
    const fim = p.slice(k).join(" ");
    if (semAcento(fim).length < 4 || PALAVRAS_GENERICAS.has(semAcento(p[k]))) continue;
    const r = await fetch(`${PHOTON}?q=${encodeURIComponent(fim)}&layer=city&limit=5`, { signal });
    if (!r.ok) return null;
    const j = (await r.json()) as { features?: PhotonFeature[] };
    const c = j.features?.find((f) => semAcento(String(f.properties.name ?? "")) === semAcento(fim) && f.properties.countrycode === "BR");
    if (c) return { cidade: String(c.properties.name), resto: p.slice(0, k).join(" ") };
  }
  return null;
}

export interface HoteisDoLink {
  /** Nome parecido, do mais parecido ao menos (até 5). */
  parecidos: OsmHotel[];
  /** Todas as hospedagens da cidade no mapa gratuito, em ordem alfabética, para escolher na lista. */
  daCidade: OsmHotel[];
  cidade: string | null;
  /** A cidade não foi encontrada no mapa (nome errado?). */
  semCidade?: boolean;
}

/**
 * Procura no mapa gratuito o hotel de um link colado. Com cidade, procura SÓ nela: hotel de outra cidade nunca aparece,
 * e se o nome não bater a pessoa escolhe na lista da cidade. Sem cidade, tenta tirá-la do nome; senão busca só pelo nome.
 */
export async function localizarHotelDoLink(nome: string, cidade: string | null, pais: string | null, signal?: AbortSignal): Promise<HoteisDoLink> {
  const vazio: HoteisDoLink = { parecidos: [], daCidade: [], cidade: null };
  if (nome.trim().length < 3) return vazio;
  const br = semAcento(pais ?? "") === "brasil";
  let lugar = cidade?.trim() || null, soNome = nome.replace(/\s+by\s+.*$/i, "");
  if (!lugar && (br || !pais)) {
    const c = await cidadeNoNome(nome, signal).catch(() => null);
    if (c) { lugar = c.cidade; soNome = c.resto; }
  }
  if (lugar) {
    const f: FiltrosHotel = { nome: soNome, pais: br ? "Brasil" : "", estado: "", cidade: lugar, praia: "" };
    const r = await buscarComFiltros(f, 1, signal);
    let lista = r.hoteis;
    // Overpass fora do ar: usa a busca do Nominatim dentro da área.
    if (!lista.length && r.centro) lista = await nominatimNoRaio(r.centro.lat, r.centro.lon, Math.min(r.raio ?? 8000, 12000)).catch(() => []);
    const unicos = new Map<string, OsmHotel>();
    // Sem endereço no mapa, a cidade é a procurada; ponto e área repetidos do mesmo hotel contam uma vez.
    for (const h of lista) { const k = semAcento(h.name); if (ehHospedagem(h) && !unicos.has(k)) unicos.set(k, { ...h, city: h.city ?? lugar }); }
    const daCidade = [...unicos.values()].sort((x, y) => x.name.localeCompare(y.name, "pt-BR"));
    const nota = (h: OsmHotel) => notaNoLugar(soNome, h.name, lugar);
    const parecidos = daCidade.filter((h) => nota(h) >= 0.35).sort((x, y) => nota(y) - nota(x)).slice(0, 5);
    // Cidade tirada do nome: com 2+ palavras ("Poços de Caldas") é certa; com 1 ("Hotel Santos") pode ser só o nome do hotel.
    if (cidade?.trim() || parecidos.length || lugar.includes(" ")) return { parecidos, daCidade, cidade: lugar, semCidade: !r.centro };
  }
  const r = await buscarHotelInteligente(nome, signal);
  const nota = (h: OsmHotel) => notaNoLugar(nome, h.name, h.city);
  return { ...vazio, parecidos: r.hoteis.filter((h) => ehHospedagem(h) && nota(h) >= 0.6 && (!br || noBrasil(h))).sort((x, y) => nota(y) - nota(x)).slice(0, 5) };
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
