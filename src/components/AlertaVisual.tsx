// Peças visuais dos cartões de alerta, iguais às do site de Passagens: gráfico do histórico (com a linha do alvo)
// e links de compra (botão principal "Ver melhor preço" + "Abrir em: …" para os outros sites).
// Usadas nos alertas de Hotéis e Cruzeiros para ficarem com a mesma cara dos alertas de passagem.
import { ExternalLink } from "lucide-react";
import { LineChart, Line, ResponsiveContainer, Tooltip, YAxis, ReferenceLine } from "recharts";
import { Button } from "@/components/ui/button";

export interface PontoGrafico { price: number; t: string }

/** Gráfico do histórico de preço (mesmo tamanho e estilo do de passagens). */
export function GraficoPreco({ serie, alvo, formatar, rotulo = "Histórico de preços", rodape, aviso }: {
  serie: PontoGrafico[];
  alvo?: number | null;
  formatar: (v: number) => string;
  rotulo?: string;
  rodape?: string | null;
  /** Texto extra quando só há 1 preço (ex.: quando vem a próxima coleta). */
  aviso?: string;
}) {
  return (
    <div className="space-y-1">
      <div className="h-20 rounded-lg bg-muted/40 p-1" aria-label={rotulo}>
        {serie.length > 1 ? (
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={serie}>
              {/* Inclui o alvo na escala, para a linha tracejada sempre aparecer. */}
              <YAxis hide domain={alvo != null && alvo > 0 ? [(m: number) => Math.min(m, alvo) * 0.97, (m: number) => Math.max(m, alvo) * 1.03] : ["auto", "auto"]} />
              {alvo != null && alvo > 0 && <ReferenceLine y={alvo} stroke="hsl(var(--accent))" strokeDasharray="4 4" />}
              <Tooltip formatter={(v: number) => formatar(v)} labelFormatter={(_, p) => (p?.[0] ? new Date(p[0].payload.t).toLocaleString("pt-BR") : "")}
                contentStyle={{ background: "hsl(var(--popover))", border: "1px solid hsl(var(--border))", borderRadius: 8 }} />
              <Line type="monotone" dataKey="price" stroke="hsl(var(--primary))" strokeWidth={2} dot={false} />
            </LineChart>
          </ResponsiveContainer>
        ) : (
          <p className="flex h-full flex-col items-center justify-center px-2 text-center text-xs text-muted-foreground">
            {serie.length === 1
              ? <><span>1 preço registrado: <b className="text-foreground">{formatar(serie[0].price)}</b> em {new Date(serie[0].t).toLocaleDateString("pt-BR")}</span><span>{aviso ?? "O gráfico aparece após duas verificações"}</span></>
              : "O gráfico aparece após duas verificações"}
          </p>
        )}
      </div>
      {rodape && serie.length > 1 && <p className="px-1 text-[11px] text-muted-foreground">{rodape}</p>}
    </div>
  );
}

/** Resumo "menor · maior · média · variação" de uma série. */
export function resumoSerie(serie: PontoGrafico[], formatar: (v: number) => string): string | null {
  if (serie.length < 2) return null;
  const v = serie.map((s) => s.price);
  const media = v.reduce((a, b) => a + b, 0) / v.length;
  const varPct = Math.round(((v[v.length - 1] - v[0]) / v[0]) * 100);
  return `Menor ${formatar(Math.min(...v))} · maior ${formatar(Math.max(...v))} · média ${formatar(media)} · ${varPct > 0 ? "+" : ""}${varPct}% desde o início`;
}

/** Botão principal + "Abrir em: A · B · C" (mesmo formato dos links de passagens). */
export function LinksCompra({ principal, outros }: {
  principal: { rotulo: string; url: string } | null;
  outros: { nome: string; url: string }[];
}) {
  const resto = outros.filter((o, i, arr) => o.url !== principal?.url && arr.findIndex((x) => x.url === o.url) === i);
  if (!principal && !resto.length) return null;
  return (
    <div className="space-y-1.5">
      {principal && (
        <Button size="sm" asChild className="h-auto min-h-10 max-w-full whitespace-normal bg-green-700 py-1.5 text-left font-bold hover:bg-green-800">
          <a href={principal.url} target="_blank" rel="noopener noreferrer">{principal.rotulo}<ExternalLink className="ml-1 h-3 w-3 shrink-0" aria-hidden /></a>
        </Button>
      )}
      {!!resto.length && (
        <p className="flex flex-wrap gap-x-2 gap-y-1 text-xs text-muted-foreground">
          {principal ? "Abrir em:" : "Ver preço em:"}
          {resto.map((o, i) => (
            <span key={o.url}><a className="text-primary underline" href={o.url} target="_blank" rel="noopener noreferrer">{o.nome}</a>{i < resto.length - 1 ? " ·" : ""}</span>
          ))}
        </p>
      )}
    </div>
  );
}
