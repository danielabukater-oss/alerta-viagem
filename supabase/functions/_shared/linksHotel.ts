// Depois do cadastro o site acha sozinho o link da Booking e o site oficial (Daniel, 23/12/2026), com UMA busca do Google (SerpApi).
// Só lê os resultados do Google: nunca abre a Booking. Na dúvida não devolve nada. Sem Deno nem banco: roda também no teste ao vivo.
import { notaHotel, semRede, simples } from "./buscaHotel.ts";

export interface LinksDoHotel { booking: { url: string; nome: string } | null; sites: string[]; motivo?: string }
interface Resultado { title?: string; link?: string; snippet?: string }

const LOJAS = /(^|\.)(booking|expedia|hoteis|hotels|decolar|trivago|tripadvisor|agoda|kayak|airbnb|google|facebook|instagram|maxmilhas|123milhas|zarpo|hurb|despegar|cvc|viajanet|skyscanner|momondo|hostelworld|twitter|x|tiktok|youtube|linkedin|whatsapp|trip|hotelscombined|melhoresdestinos|wikipedia|foursquare|laterooms|edreams|vrbo|temporadalivre)\.[a-z.]+$/i;

/** Página do hotel na Booking sem idioma, rastreio ou datas (aceita também a página de avaliações, que tem o mesmo nome). */
export function bookingDoResultado(link: string): string | null {
  const m = link.match(/^https?:\/\/(?:www\.|m\.)?booking\.com\/hotel\/([a-z]{2})\/([^/?#.]+)/i) ?? link.match(/^https?:\/\/(?:www\.|m\.)?booking\.com\/reviews\/([a-z]{2})\/hotel\/([^/?#.]+)/i);
  return m ? `https://www.booking.com/hotel/${m[1].toLowerCase()}/${m[2]}.html` : null;
}

export function escolherLinks(nome: string, cidade: string | null, resultados: Resultado[]): Omit<LinksDoHotel, "motivo"> {
  const alvo = semRede(nome), naCidade = (r: Resultado) => !cidade || ` ${simples(`${r.title} ${r.snippet} ${r.link}`)} `.includes(` ${simples(cidade)} `);
  const bons = resultados.filter((r) => r.link && r.title && naCidade(r))
    .map((r) => ({ r, nota: notaHotel(alvo, semRede(r.title!.split(/ [-–|] |, /)[0]), cidade) }));
  const bk = bons.filter((x) => x.nota >= 0.75 && bookingDoResultado(x.r.link!)).sort((a, b) => b.nota - a.nota)[0];
  // Site oficial: o endereço precisa trazer uma palavra do nome (ou da rede) do hotel; loja, rede social e guia ficam de fora.
  const marcas = simples(nome).split(" ").filter((p) => p.length >= 5 && !simples(cidade ?? "").split(" ").includes(p) && !/^(hotel|hoteis|pousada|resort|inclusive|suites|fazenda|chales)$/.test(p));
  const sites: string[] = [];
  for (const { r, nota } of bons) {
    const host = new URL(r.link!).hostname.toLowerCase();
    if (LOJAS.test(host) || nota < 0.75 || !marcas.some((p) => host.replace(/[^a-z0-9]/g, "").includes(p))) continue;
    if (!sites.some((s) => new URL(s).hostname === host)) sites.push(r.link!);
  }
  return { booking: bk ? { url: bookingDoResultado(bk.r.link!)!, nome: bk.r.title!.slice(0, 150) } : null, sites: sites.slice(0, 2) };
}

export async function acharLinks(nome: string, cidade: string | null, d: { serp?: string; vaga: () => Promise<string | null>; buscar?: typeof fetch; ver?: (r: Resultado[]) => void }): Promise<LinksDoHotel> {
  const nada = (motivo: string): LinksDoHotel => ({ booking: null, sites: [], motivo });
  if (!d.serp) return nada("indisponivel");
  const cheia = await d.vaga();
  if (cheia) return nada(cheia);
  try {
    const q = `${nome}${cidade && !simples(nome).includes(simples(cidade)) ? ` ${cidade}` : ""} booking.com site oficial`;
    const r = await (d.buscar ?? fetch)(`https://serpapi.com/search.json?${new URLSearchParams({ engine: "google", q, gl: "br", hl: "pt-br", google_domain: "google.com.br", api_key: d.serp })}`, { signal: AbortSignal.timeout(15000) });
    if (!r.ok) return nada(`resposta ${r.status}`);
    const j = await r.json(), org: Resultado[] = [...(j?.organic_results ?? [])];
    if (typeof j?.knowledge_graph?.website === "string") org.unshift({ title: nome, link: j.knowledge_graph.website, snippet: cidade ?? "" });
    d.ver?.(org);
    return escolherLinks(nome, cidade, org.filter((x) => { try { new URL(String(x.link)); return true; } catch { return false; } }));
  } catch { return nada("sem resposta"); }
}
