// Ajuda da página Conta (Daniel, 23/12/2026: "Como funciona" e "Dicas" ficam em Conta, não nas telas de busca).
import { BedDouble, ChevronDown, Lightbulb, MessageCircle, Plane, Ship, type LucideIcon } from "lucide-react";
import WhatsAppPassos from "@/components/WhatsAppGuide";

const COMO: { id: string; titulo: string; Icone: LucideIcon; passos: [string, string][] }[] = [
  { id: "passagens", titulo: "Como funciona — Passagens", Icone: Plane, passos: [
    ["Escolha a rota", "Busque por cidade, aeroporto ou região inteira, como Europa."],
    ["Escolha as datas", "Use datas exatas, um período flexível ou o mês inteiro. Em Ver preços agora aparecem as melhores opções e o menor preço por companhia."],
    ["Compare preços", "Veja a média do período e abra a mesma busca no Google Voos, Skyscanner, Kayak ou Decolar."],
    ["Receba o aviso", "Diga abaixo de quanto quer ser avisado. O site confere os preços sozinho e avisa por e-mail, WhatsApp ou notificação no celular."],
  ] },
  { id: "hoteis", titulo: "Como funciona — Hotéis", Icone: BedDouble, passos: [
    ["Cadastre o hotel em Meus hotéis", "Copie o link do hotel na Booking, toque em Colar e confirme: o site localiza o hotel no mapa. No Android com o app instalado, dá para compartilhar da Booking direto para cá. Também dá pelo nome ou tocando no mapa."],
    ["Site oficial verificado", "O robô procura o site do próprio hotel e confere sinais (nome no site, domínio do OpenStreetMap, motor de reservas, Registro.br). Você pode corrigir o site a qualquer momento."],
    ["Fontes de preço", "1º o site oficial (link de reserva com suas datas e promoções publicadas); 2º preços por noite de agências via Xotelo, se você informar o link do hotel no TripAdvisor, ou pelo Google Hotéis quando ela não tem tarifa; 3º links de busca no Google Hotels, Booking, Decolar e Trivago (preço não confirmado)."],
    ["Avisos", "Quando o preço atinge o alvo você recebe e-mail ou WhatsApp, e também notificação no celular se ligar em Conta › Notificações (no máximo 1 aviso por dia por alerta)."],
    ["Limites", "O robô lê no máximo 4 páginas por hotel por dia. Sites que bloqueiam leitura ficam só com o link. Pensão, estacionamento e cancelamento aparecem como “não informado pela fonte”: confira no site."],
  ] },
  { id: "cruzeiros", titulo: "Como funciona — Cruzeiros", Icone: Ship, passos: [
    ["Escolha o destino e o período", "Marque uma ou várias regiões (ex.: América do Sul + Mediterrâneo) e salve um alerta para a busca inteira, ou crie o alerta de uma saída só."],
    ["De onde vêm os preços", "Calendário e preços vêm de fontes públicas, sempre com link e data. Nada é inventado."],
    ["Quando atualiza", "Toda segunda-feira o site relê os preços “a partir de” nas fontes; todo dia compara com os seus alvos e avisa."],
    ["Preços em dólar", "Vêm de sites internacionais; para comparar com o alvo em reais usamos o câmbio oficial do Banco Central."],
    ["Ofertas com desconto", "Vacations To Go (90-Day Ticker) aparece nos links dos resultados."],
  ] },
];

const DICAS = [
  "Seja flexível com as datas: 3 dias para mais ou para menos já podem mudar bastante o preço.",
  "Evite feriados e alta temporada quando possível.",
  "Considere viajar só com bagagem de mão.",
  "Crie mais de um alerta para comparar rotas e aeroportos alternativos.",
  "Use o mesmo nome de viagem na passagem, no hotel e no cruzeiro: em Compartilhar, no alto da tela, você envia a viagem inteira de uma vez.",
];

const Item = ({ id, titulo, Icone, children }: { id: string; titulo: string; Icone: LucideIcon; children: React.ReactNode }) => (
  <details id={id} className="group border-t first:border-t-0">
    <summary className="flex min-h-12 cursor-pointer list-none items-center gap-3 px-3.5 py-2 text-sm font-semibold [&::-webkit-details-marker]:hidden">
      <Icone className="h-5 w-5 shrink-0 text-primary" aria-hidden /><span className="flex-1">{titulo}</span><ChevronDown className="h-4 w-4 shrink-0 transition-transform group-open:rotate-180" aria-hidden />
    </summary>
    <div className="px-3.5 pb-4 pt-1">{children}</div>
  </details>
);

export default function Ajuda() {
  return (
    <section aria-labelledby="ajuda" className="space-y-2">
      <h2 id="ajuda" className="text-[15px] font-bold">Ajuda</h2>
      <div className="overflow-hidden rounded-[14px] border bg-card">
        {COMO.map((c) => (
          <Item key={c.id} id={`como-${c.id}`} titulo={c.titulo} Icone={c.Icone}>
            <ol className="space-y-3">
              {c.passos.map(([t, d], i) => (
                <li key={t} className="flex gap-3">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-bold text-primary-foreground">{i + 1}</span>
                  <div><p className="text-sm font-semibold">{t}</p><p className="text-sm text-muted-foreground">{d}</p></div>
                </li>
              ))}
            </ol>
          </Item>
        ))}
        <Item id="dicas" titulo="Dicas para economizar" Icone={Lightbulb}><ul className="list-disc space-y-1.5 pl-5 text-sm text-muted-foreground">{DICAS.map((d) => <li key={d}>{d}</li>)}</ul></Item>
        <Item id="whatsapp" titulo="Avisos no WhatsApp — passo a passo" Icone={MessageCircle}><WhatsAppPassos /></Item>
      </div>
    </section>
  );
}
