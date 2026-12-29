// Bloco "Salvar alerta" padrão dos 3 sites (Passagens, Hotéis, Cruzeiros), sempre na mesma ordem:
// 1) Preço-alvo (valor + unitário ou total) · 2) Avisar por (+ aviso se falta configurar o WhatsApp)
// 3) Viagem · 4) Frequência (quando o site tem) e Monitorar até · 5) botão Salvar.
import type { ReactNode } from "react";
import { AlertTriangle, BellRing } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import BlocoRecolhivel from "@/components/BlocoRecolhivel";
import CanalAviso, { CANAIS } from "@/components/CanalAviso";
import { limparReais } from "@/lib/datas";
import { useProfile } from "@/hooks/useProfile";

export const SEM_VIAGEM = "__nenhuma";
export const NOVA_VIAGEM = "__nova";
const sel = "h-11 w-full rounded-[10px] border border-input bg-card px-2.5 text-sm";

export interface PropsSalvarAlerta {
  titulo?: string;
  alvo: {
    valor: string; setValor: (v: string) => void;
    tipo: string; setTipo: (v: string) => void;
    opcoesTipo: { id: string; nome: string }[];
    simbolo?: string; // "R$", "US$"
    extra?: ReactNode; // ex.: passageiros
    dica?: string | null;
    obrigatorio?: boolean;
  };
  canal: { valor: string; setValor: (v: string) => void; semPadrao?: boolean };
  viagem?: { opcoes: string[]; sel: string; setSel: (v: string) => void; nova: string; setNova: (v: string) => void };
  frequencia?: { valor: string; setValor: (v: string) => void };
  monitorAte: { valor: string; setValor: (v: string) => void; min: string; dica?: string };
  extras?: ReactNode; // campos próprios do site (ex.: e-mail da passagem)
  rodape?: string;
  botao: { texto: string; salvando?: boolean; disabled?: boolean; onClick?: () => void; submit?: boolean };
  onConfigurarWhatsApp?: () => void;
  /** Botão ao lado do Salvar (ex.: "Ver preços agora"). */
  antesDoBotao?: ReactNode;
}

export default function SalvarAlerta(p: PropsSalvarAlerta) {
  const { data: perfil } = useProfile();
  const canalEfetivo = p.canal.valor || perfil?.notify_channel || "email";
  const faltaWa = canalEfetivo !== "email" && !!perfil && !(perfil.whatsapp_phone && perfil.callmebot_apikey);
  const viagem = p.viagem && viagemEscolhida(p.viagem.sel, p.viagem.nova), ate = p.monitorAte.valor;
  const resumo = [CANAIS.find((c) => c.id === canalEfetivo)?.nome, p.frequencia && ({ "24h": "1 vez por dia", "12h": "a cada 12 h", "6h": "a cada 6 h" } as Record<string, string>)[p.frequencia.valor], p.viagem && (viagem || "sem viagem"), ate && `até ${ate.slice(8, 10)}/${ate.slice(5, 7)}`].filter(Boolean).join(" · ");
  return (
    <section className="space-y-3" aria-label={p.titulo ?? "Salvar alerta"}>
      {/* 1) Preço-alvo */}
      <div className="space-y-1">
        <label htmlFor="sa-alvo" className="text-xs font-semibold text-muted-foreground">Avisar abaixo de ({p.alvo.simbolo ?? "R$"}){p.alvo.obrigatorio ? "" : " · opcional"}</label>
        <div className="grid grid-cols-2 gap-2">
          <Input id="sa-alvo" inputMode="decimal" placeholder="Ex.: 1.500" value={p.alvo.valor} onChange={(e) => p.alvo.setValor(limparReais(e.target.value))} />
          <select aria-label="Valor do alvo" className={sel} value={p.alvo.tipo} onChange={(e) => p.alvo.setTipo(e.target.value)}>
            {p.alvo.opcoesTipo.map((o) => <option key={o.id} value={o.id}>{o.nome}</option>)}
          </select>
        </div>
        {p.alvo.extra}
        {p.alvo.dica && <p className="text-[11px] text-muted-foreground">{p.alvo.dica}</p>}
      </div>

      {/* Já vem preenchido de Conta › Meus padrões: fica fechado com o resumo e abre no toque (menos cliques; Daniel, 29/12/2026). */}
      <BlocoRecolhivel id="sa-mais" rotulo="Aviso, viagem e frequência" Icone={BellRing} manterAberto={faltaWa || p.viagem?.sel === NOVA_VIAGEM} resumo={resumo}>
      {/* 2) Avisar por · 3) Viagem */}
      <div className={p.viagem ? "grid grid-cols-2 gap-2" : ""}>
        <CanalAviso id="sa-canal" valor={p.canal.valor} onChange={p.canal.setValor} semPadrao={p.canal.semPadrao} />
        {p.viagem && (
          <div className="space-y-1">
            <label htmlFor="sa-viagem" className="text-xs font-semibold text-muted-foreground">Viagem · opcional</label>
            <select id="sa-viagem" className={sel} value={p.viagem.sel} onChange={(e) => p.viagem!.setSel(e.target.value)}>
              <option value={SEM_VIAGEM}>Sem viagem</option>
              {p.viagem.opcoes.map((v) => <option key={v} value={v}>{v}</option>)}
              <option value={NOVA_VIAGEM}>+ Nova viagem</option>
            </select>
          </div>
        )}
      </div>
      {p.viagem?.sel === NOVA_VIAGEM && <Input aria-label="Nome da nova viagem" maxLength={60} value={p.viagem.nova} onChange={(e) => p.viagem!.setNova(e.target.value)} placeholder="Nome da viagem (ex.: Férias julho)" />}
      {faltaWa && (
        <div className="flex flex-wrap items-center gap-2 rounded-md border border-destructive/40 bg-destructive/5 p-2 text-xs" role="alert">
          <AlertTriangle className="h-4 w-4 shrink-0 text-destructive" aria-hidden />
          <span className="min-w-[160px] flex-1">Para receber no WhatsApp, cadastre o celular e a chave CallMeBot no seu perfil.</span>
          {p.onConfigurarWhatsApp && <Button type="button" size="sm" variant="outline" onClick={p.onConfigurarWhatsApp}>Configurar WhatsApp</Button>}
        </div>
      )}

      {/* 4) Frequência e Monitorar até */}
      <div className="grid grid-cols-2 gap-2">
        {p.frequencia && (
          <div className="space-y-1">
            <label htmlFor="sa-freq" className="text-xs font-semibold text-muted-foreground">Verificar</label>
            <select id="sa-freq" className={sel} value={p.frequencia.valor} onChange={(e) => p.frequencia!.setValor(e.target.value)}>
              <option value="24h">1 vez por dia</option>
              <option value="12h">A cada 12 horas</option>
              <option value="6h">A cada 6 horas</option>
            </select>
          </div>
        )}
        <div className={`space-y-1 ${p.frequencia ? "" : "col-span-2"}`}>
          <label htmlFor="sa-ate" className="text-xs font-semibold text-muted-foreground">Monitorar até · opcional</label>
          <Input id="sa-ate" type="date" min={p.monitorAte.min} value={p.monitorAte.valor} onChange={(e) => p.monitorAte.setValor(e.target.value)} />
        </div>
      </div>
      {p.monitorAte.dica && <p className="text-[11px] text-muted-foreground">{p.monitorAte.dica}</p>}

      </BlocoRecolhivel>
      {p.extras}
      {p.rodape && <p className="text-[11px] text-muted-foreground">{p.rodape}</p>}
      <div className={p.antesDoBotao ? "grid grid-cols-2 gap-2 pt-1" : "pt-1"}>
        {p.antesDoBotao}
        <Button type={p.botao.submit ? "submit" : "button"} className="h-12 w-full whitespace-normal rounded-xl px-2 text-[15px] font-bold leading-tight" disabled={p.botao.disabled || p.botao.salvando} onClick={p.botao.onClick}>
          <BellRing className="mr-1.5 h-4 w-4 shrink-0" aria-hidden />{p.botao.salvando ? "Salvando…" : p.botao.texto}
        </Button>
      </div>
    </section>
  );
}

/** Nome da viagem a gravar a partir da escolha do bloco. */
export const viagemEscolhida = (sel: string, nova: string) => (sel === NOVA_VIAGEM ? nova.trim().slice(0, 60) : sel === SEM_VIAGEM ? "" : sel);
