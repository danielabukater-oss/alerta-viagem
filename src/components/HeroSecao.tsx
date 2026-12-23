// Resumo no alto de cada página: três números em um cartão branco (nova estrutura). O título fica no topo (SiteHeader).
export default function HeroSecao({ subtitulo, numeros }: {
  /** Só para quem ainda não entrou: diz o que a seção faz. */
  subtitulo?: string | null;
  numeros: { valor: string | number; rotulo: string; cor?: "ok" | "secao" }[];
}) {
  return (
    <section className="rounded-[14px] border bg-card p-3.5" aria-label="Resumo">
      {subtitulo && <p className="mb-3 text-sm text-muted-foreground">{subtitulo}</p>}
      <div className="grid grid-cols-3 gap-2">
        {numeros.map((n) => (
          <div key={n.rotulo} className="min-w-0">
            <p className={`truncate text-[22px] font-extrabold leading-tight ${n.cor === "ok" ? "text-green-700" : n.cor === "secao" ? "text-primary" : ""}`}>{n.valor}</p>
            <p className="mt-0.5 text-xs text-muted-foreground">{n.rotulo}</p>
          </div>
        ))}
      </div>
    </section>
  );
}
