// Acompanhamento automático de preços de um hotel recém-cadastrado: fins de semana (sexta a domingo) dos próximos 6 meses.
/** 6 sextas-feiras, uma a cada 4 semanas: 168 dias ÷ 6 = 28, então todas as datas testadas caem na sexta. A primeira fica a 2 semanas ou mais. */
export function periodoAutomatico(hoje: string): { depart_from: string; depart_to: string } {
  const d = new Date(`${hoje}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 14);
  while (d.getUTCDay() !== 5) d.setUTCDate(d.getUTCDate() + 1);
  const de = d.toISOString().slice(0, 10);
  d.setUTCDate(d.getUTCDate() + 167);
  return { depart_from: de, depart_to: d.toISOString().slice(0, 10) };
}

export function alertaAutomatico(userId: string, hotelId: string, hoje: string) {
  return { user_id: userId, hotel_id: hotelId, search_mode: "flexible", ...periodoAutomatico(hoje), nights_min: 2, nights_max: 2, adults: 2, children_ages: [], rooms: 1, target_type: "diaria", target_price: null, frequency: "24h", automatico: true };
}

/** Grupos por cidade em ordem alfabética; acento e maiúscula não separam, e os sem cidade ficam no fim. */
export function agruparPorCidade<T extends { city: string | null }>(hoteis: T[]): { chave: string; nome: string; hoteis: T[] }[] {
  const m = new Map<string, { chave: string; nome: string; hoteis: T[] }>();
  for (const h of hoteis) {
    const nome = h.city?.trim() || "Sem cidade";
    const chave = h.city?.trim() ? nome.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase() : "__sem";
    const g = m.get(chave) ?? { chave, nome, hoteis: [] };
    if (g.nome === g.chave && nome !== chave) g.nome = nome; // prefere "Campos do Jordão" a "campos do jordao"
    g.hoteis.push(h);
    m.set(chave, g);
  }
  return [...m.values()].sort((a, b) => (a.chave === "__sem" ? 1 : b.chave === "__sem" ? -1 : a.nome.localeCompare(b.nome, "pt-BR")));
}
