// Confere plano, cota e cobrança das fontes gratuitas. O log é PÚBLICO: só imprime os campos escolhidos, nunca chave, e-mail ou nome.
const e = process.env;
const ler = async (nome: string, url: string, headers: Record<string, string>, mostra: (j: any) => unknown) => {
  try {
    const r = await fetch(url, { headers, signal: AbortSignal.timeout(20000) });
    const j = await r.json().catch(() => null);
    console.log(`${nome}: HTTP ${r.status}`, r.ok && j ? JSON.stringify(mostra(j)) : "");
  } catch (x) { console.log(`${nome}: ${(x as Error).name}`); }
};
if (e.APIFY_TOKEN) {
  const h = { Authorization: `Bearer ${e.APIFY_TOKEN}` };
  await ler("Apify plano", "https://api.apify.com/v2/users/me", h, ({ data: d }) => ({ pagante: d.isPaying, plano: d.plan?.id, mensalidadeUsd: d.plan?.monthlyBasePriceUsd, creditoUsd: d.plan?.monthlyUsageCreditsUsd, maxUsd: d.plan?.maxMonthlyUsageUsd }));
  await ler("Apify limites", "https://api.apify.com/v2/users/me/limits", h, ({ data: d }) => ({ limiteUsd: d.limits?.maxMonthlyUsageUsd, usadoUsd: d.current?.monthlyUsageUsd, ciclo: d.monthlyUsageCycle }));
} else console.log("Apify: sem chave");
if (e.SCRAPEDO_TOKEN) await ler("Scrape.do", `https://api.scrape.do/info/?token=${encodeURIComponent(e.SCRAPEDO_TOKEN)}`, {}, (j) => ({ ativo: j.IsActive, limiteMes: j.MaxMonthlyRequest, restante: j.RemainingMonthlyRequest, simultaneas: j.ConcurrentRequest }));
else console.log("Scrape.do: sem chave");
if (e.HASDATA_API_KEY) await ler("HasData", "https://api.hasdata.com/user/me/usage", { "x-api-key": e.HASDATA_API_KEY }, (j) => ({ campos: Object.keys(j), creditos: j.data?.availableCredits ?? j.availableCredits, usados: j.data?.usedCredits ?? j.usedCredits, dados: Object.keys(j.data ?? {}) }));
else console.log("HasData: sem chave");
if (e.BRIGHTDATA_API_KEY) {
  const h = { Authorization: `Bearer ${e.BRIGHTDATA_API_KEY}` };
  await ler("Bright Data saldo", "https://api.brightdata.com/customer/balance", h, (j) => ({ saldo: j.balance, pendente: j.pending_balance }));
  await ler("Bright Data zonas", "https://api.brightdata.com/zone/get_active_zones", h, (j) => (Array.isArray(j) ? j.map((z: any) => ({ nome: z.name, tipo: z.type })) : []));
} else console.log("Bright Data: sem chave");
export {};
