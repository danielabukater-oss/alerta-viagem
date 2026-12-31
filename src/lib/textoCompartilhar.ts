// Mensagem de "Compartilhar" (WhatsApp, e-mail…). Sem navegador nem banco: testada em tests/textoCompartilhar.test.ts.
export interface ItemTexto { emoji: string; titulo: string; quando: string; preco: string | null; viagem: string | null; link: string | null }

export function textoCompartilhar(itens: ItemTexto[]): string {
  const viagens = [...new Set(itens.map((i) => i.viagem))];
  const blocos = viagens.map((v) => [
    ...(v ? [`🧳 *${v}*`] : viagens.length > 1 ? ["🧳 *Outros*"] : []),
    ...itens.filter((i) => i.viagem === v).map((i) => [`${i.emoji} *${i.titulo}*`, `${i.quando} · ${i.preco ?? "ainda sem preço"}`, i.link].filter(Boolean).join("\n")),
  ].join("\n\n"));
  return `${blocos.join("\n\n")}\n\nPreços da última verificação. Confirme o valor na loja.`;
}
