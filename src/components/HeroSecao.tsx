// Resumo no alto de cada página: três números em um cartão branco (nova estrutura). O título fica no topo (SiteHeader).
export default function HeroSecao({ subtitulo, numeros }: {
  /** Só para quem ainda não entrou: diz o que a seção faz. */
  subtitulo?: string | null;
  numeros: { valor: string | number; rotulo: string; cor?: "ok" | "secao" }[];
}) {
  return (
    <section className="rounded-[14px] border bg-card p-2 shadow-sm" aria-label="Resumo">
      {subtitulo && <p className="mb-2 px-1.5 pt-1 text-sm text-muted-foreground">{subtitulo}</p>}
      <div className="grid grid-cols-3 gap-2">
        {numeros.map((n) => (
          <div key={n.rotulo} className={`min-w-0 rounded-[10px] px-2 py-2 ${n.cor === "ok" ? "bg-green-100" : n.cor === "secao" ? "bg-suave" : "bg-muted"}`}>
            <p className={`truncate text-lg font-extrabold leading-tight ${n.cor === "ok" ? "text-green-800" : n.cor === "secao" ? "text-primary" : ""}`}>{n.valor}</p>
            <p className="mt-0.5 text-xs text-muted-foreground">{n.rotulo}</p>
          </div>
        ))}
      </div>
    </section>
  );
}
