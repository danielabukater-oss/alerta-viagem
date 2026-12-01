// Utilidades puras (sem APIs do Deno) para ler sites de hotéis.
// Usadas por verify-hotel-site e check-hotel-prices; testadas em tests/hotelFunctions.test.ts.

export const LIMITE_PAGINAS_DIA = 4;
export const USER_AGENT = "AlertaDeViagemBot/1.0 (+https://alerta-viagem.lovable.app)";

/** Domínios de agências, buscadores e redes sociais: nunca são "site oficial". */
const NAO_OFICIAIS = [
  "booking.com", "tripadvisor.", "decolar.com", "expedia.", "hoteis.com", "hotels.com", "trivago.", "airbnb.", "agoda.",
  "kayak.", "hurb.com", "123milhas.", "maxmilhas.", "zarpo.", "facebook.com", "instagram.com", "google.", "youtube.com",
  "wikipedia.org", "linkedin.com", "tiktok.com", "x.com", "twitter.com", "guiadasemana.", "melhoresdestinos.", "viajenaviagem.",
  "hostelworld.", "despegar.", "submarinoviagens.", "cvc.com.br", "duckduckgo.com", "bing.com", "yelp.",
];

/** Motores de reserva comuns em hotéis brasileiros e internacionais (trecho da URL → nome). */
export const MOTORES: [string, string][] = [
  ["omnibees", "Omnibees"], ["letsbook", "Letsbook"], ["hbook", "HBook"], ["silbeck", "Silbeck"], ["asksuite", "Asksuite"],
  ["synxis", "SynXis"], ["travelclick", "TravelClick"], ["cloudbeds", "Cloudbeds"], ["simplebooking", "Simple Booking"],
  ["hotelrunner", "HotelRunner"], ["siteminder", "SiteMinder"], ["thebookingbutton", "SiteMinder"], ["mews.com", "Mews"],
  ["bookassist", "Bookassist"], ["d-edge", "D-EDGE"], ["availpro", "D-EDGE"], ["roiback", "Roiback"], ["witbooking", "WitBooking"],
  ["bookingengine", "Motor próprio"], ["reservas.", "Motor próprio"], ["reserve.", "Motor próprio"],
];

export function normalizarUrl(u: string | null | undefined): string | null {
  if (!u) return null;
  let t = String(u).trim().split(/[;\s]/)[0];
  if (!t) return null;
  if (!/^https?:\/\//i.test(t)) t = `https://${t}`;
  try {
    const url = new URL(t);
    if (!/^https?:$/.test(url.protocol) || !url.hostname.includes(".")) return null;
    return url.toString();
  } catch {
    return null;
  }
}

export function hostDe(u: string): string {
  try { return new URL(u).hostname.toLowerCase().replace(/^www\./, ""); } catch { return ""; }
}

/** Domínio registrável aproximado: hotel.com.br, hotel.com, hotel.pt. */
export function dominioBase(u: string): string {
  const partes = hostDe(u).split(".").filter(Boolean);
  if (partes.length <= 2) return partes.join(".");
  const sld = partes[partes.length - 2];
  const doisNiveis = ["com", "net", "org", "gov", "edu", "tur", "art", "blog", "co", "ind", "eco", "inf"].includes(sld) && partes[partes.length - 1].length === 2;
  return partes.slice(doisNiveis ? -3 : -2).join(".");
}

export function ehNaoOficial(u: string): boolean {
  const h = hostDe(u);
  if (!h) return true;
  return NAO_OFICIAIS.some((d) =>
    d.endsWith(".")
      ? h.startsWith(d) || h.includes(`.${d}`) // prefixo: tripadvisor.com.br, br.trivago.com…
      : h === d || h.endsWith(`.${d}`),
  );
}

const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const GENERICAS = new Set(["hotel", "hoteis", "pousada", "resort", "hostel", "inn", "suites", "suite", "flat", "apart", "the", "de", "do", "da", "dos", "das", "e", "and", "by", "spa", "boutique", "residence", "palace"]);

/** Palavras do nome que identificam o hotel (sem "hotel", "pousada", artigos…). */
export function palavrasDoNome(nome: string): string[] {
  const p = semAcento(nome).split(/[^a-z0-9]+/).filter((w) => w.length >= 3 && !GENERICAS.has(w));
  return p.length ? p : semAcento(nome).split(/[^a-z0-9]+/).filter((w) => w.length >= 3);
}

export function textoDoHtml(html: string): { titulo: string; texto: string } {
  const titulo = (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "").replace(/\s+/g, " ").trim();
  const metas = [...html.matchAll(/<meta[^>]+(?:property|name)=["'](?:og:site_name|og:title|description|og:description)["'][^>]*>/gi)]
    .map((m) => m[0].match(/content=["']([^"']*)["']/i)?.[1] ?? "").join(" ");
  const corpo = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ");
  return { titulo: decodificar(titulo), texto: decodificar(`${titulo} ${metas} ${corpo}`) };
}

function decodificar(s: string) {
  return s.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
}

/** Fração das palavras do nome encontradas no título/metadados/texto da página. */
export function nomeNaPagina(nome: string, html: string): number {
  const palavras = palavrasDoNome(nome);
  if (!palavras.length) return 0;
  const { texto } = textoDoHtml(html);
  const t = semAcento(texto);
  return palavras.filter((w) => new RegExp(`\\b${w}\\b`).test(t)).length / palavras.length;
}

export function linksDoHtml(html: string, base: string): string[] {
  const out: string[] = [];
  for (const m of html.matchAll(/<(?:a|iframe|form)[^>]+(?:href|src|action)=["']([^"'#]+)["']/gi)) {
    try { out.push(new URL(decodificar(m[1]), base).toString()); } catch { /* link inválido */ }
  }
  return [...new Set(out)];
}

/** Detecta o motor de reservas pelo HTML e devolve o link de reserva encontrado, se houver. */
export function detectarMotor(html: string, base: string): { motor: string | null; link: string | null } {
  const links = linksDoHtml(html, base);
  for (const [trecho, nome] of MOTORES) {
    const link = links.find((l) => l.toLowerCase().includes(trecho) && !/\.(css|js|png|jpe?g|svg|webp|woff2?)(\?|$)/i.test(l));
    if (link) return { motor: nome, link };
  }
  const baixo = html.toLowerCase();
  for (const [trecho, nome] of MOTORES.slice(0, 18)) if (baixo.includes(trecho)) return { motor: nome, link: null };
  const reservar = links.find((l) => /reserv|booking|book-now|booknow|disponibilidade|availability/i.test(l) && !ehNaoOficial(l));
  return { motor: null, link: reservar ?? null };
}

const ddmmyyyy = (d: string) => d.split("-").reverse().join("");
const ddmmyyyyBarra = (d: string) => d.split("-").reverse().join("/");

/** Preenche datas e hóspedes num link de reserva conhecido (mantém o link se os nomes dos campos forem desconhecidos). */
export function linkReservaComDatas(link: string, ci: string, co: string, adultos: number, criancas: number[]): string {
  let u: URL;
  try { u = new URL(link); } catch { return link; }
  const host = u.hostname.toLowerCase();
  if (host.includes("omnibees")) {
    u.searchParams.set("CheckIn", ddmmyyyy(ci));
    u.searchParams.set("CheckOut", ddmmyyyy(co));
    u.searchParams.set("ad", String(adultos));
    u.searchParams.set("ch", String(criancas.length));
    if (criancas.length) u.searchParams.set("ag", criancas.join(";"));
    return u.toString();
  }
  const pares: [RegExp, string][] = [
    [/^(check_?in|checkin_?date|arrival|arrive|datain|data_?entrada|dtcheckin|startdate|from|dateIn|fromDate)$/i, ci],
    [/^(check_?out|checkout_?date|departure|depart|dataout|data_?saida|dtcheckout|enddate|to|dateOut|toDate)$/i, co],
    [/^(adults?|adultos|ad|numadults|adult_?count)$/i, String(adultos)],
    [/^(children|criancas|child|ch|numchildren|kids)$/i, String(criancas.length)],
  ];
  let mudou = false;
  for (const k of [...u.searchParams.keys()]) {
    for (const [re, v] of pares) {
      if (re.test(k)) {
        const atual = u.searchParams.get(k) ?? "";
        const valor = /^\d{2}\/\d{2}\/\d{4}$/.test(atual) && /\d{4}-/.test(v) ? ddmmyyyyBarra(v) : /^\d{8}$/.test(atual) && /\d{4}-/.test(v) ? ddmmyyyy(v) : v;
        u.searchParams.set(k, valor);
        mudou = true;
      }
    }
  }
  return mudou ? u.toString() : link;
}

/** Procura um trecho de promoção publicado na página (máx. 160 caracteres). */
export function textoPromocao(html: string): string | null {
  const { texto } = textoDoHtml(html);
  const re = /([^.!?|]{0,80}\b(promo[çc][aã]o|promo\b|oferta especial|black friday|desconto|\d{1,2}\s?% ?(off|de desconto)|pacote especial|tarifa especial|cupom|early booking|last minute)\b[^.!?|]{0,80})/i;
  const m = texto.match(re);
  if (!m) return null;
  const t = m[1].replace(/\s+/g, " ").trim();
  return t.length > 160 ? `${t.slice(0, 157)}…` : t;
}

/** robots.txt simplificado: regras para User-agent: * (e para o nosso robô). */
export function robotsPermite(robots: string | null, caminho: string): boolean {
  if (!robots) return true;
  const linhas = robots.split(/\r?\n/).map((l) => l.replace(/#.*/, "").trim()).filter(Boolean);
  let aplica = false;
  let emBloco = false;
  const regras: { allow: boolean; path: string }[] = [];
  for (const l of linhas) {
    const [k, ...resto] = l.split(":");
    const v = resto.join(":").trim();
    const chave = k.trim().toLowerCase();
    if (chave === "user-agent") {
      if (!emBloco) aplica = false;
      emBloco = true;
      if (v === "*" || /alertadeviagem/i.test(v)) aplica = true;
    } else {
      emBloco = false;
      if (aplica && (chave === "disallow" || chave === "allow") && v) regras.push({ allow: chave === "allow", path: v });
    }
  }
  const casa = (p: string) => {
    const re = new RegExp(`^${p.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\\\$$/, "$")}`);
    return re.test(caminho);
  };
  const melhor = regras.filter((r) => casa(r.path)).sort((a, b) => b.path.length - a.path.length || Number(b.allow) - Number(a.allow))[0];
  return !melhor || melhor.allow;
}

export type StatusOficial = "confirmado" | "provavel" | "nao_confirmado" | "nao_verificado" | "nao_encontrado";

export interface Sinais {
  nome: number; // 0–1
  mesmoDominioOsm: boolean;
  motor: string | null;
  registroBr: boolean | null; // null = não se aplica / não consultado
  agencia: boolean;
}

/** Pontua os sinais e explica o resultado em português. */
export function avaliarSite(s: Sinais): { status: StatusOficial; motivo: string } {
  if (s.agencia) return { status: "nao_confirmado", motivo: "• O link é de agência, buscador ou rede social, não do próprio hotel." };
  let pontos = 0;
  const linhas: string[] = [];
  if (s.nome >= 0.99) { pontos += 2; linhas.push("✓ Nome do hotel aparece no site."); }
  else if (s.nome >= 0.5) { pontos += 1; linhas.push("~ Parte do nome do hotel aparece no site."); }
  else linhas.push("✗ Nome do hotel não aparece no site.");
  if (s.mesmoDominioOsm) { pontos += 2; linhas.push("✓ Mesmo domínio cadastrado no OpenStreetMap."); }
  if (s.motor) { pontos += 1; linhas.push(`✓ Motor de reservas encontrado (${s.motor}).`); }
  else linhas.push("~ Nenhum motor de reservas identificado.");
  if (s.registroBr === true) { pontos += 1; linhas.push("✓ Domínio registrado no Registro.br."); }
  else if (s.registroBr === false) linhas.push("✗ Domínio .br não encontrado no Registro.br.");
  const status: StatusOficial = pontos >= 4 ? "confirmado" : pontos >= 2 && s.nome >= 0.5 ? "provavel" : "nao_confirmado";
  return { status, motivo: linhas.join("\n") };
}

/** Extrai links de resultado da página HTML do DuckDuckGo (parâmetro uddg). */
export function linksDuckDuckGo(html: string): string[] {
  const out: string[] = [];
  for (const m of html.matchAll(/href="[^"]*?uddg=([^"&]+)/g)) {
    try { out.push(decodeURIComponent(m[1])); } catch { /* ignora */ }
  }
  for (const m of html.matchAll(/class="result__a"[^>]*href="(https?:[^"]+)"/g)) out.push(decodificar(m[1]));
  return [...new Set(out)];
}
