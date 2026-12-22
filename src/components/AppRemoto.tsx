// Peças do app ligadas à gerência remota:
// - AvisoAtualizacao: faixa "Nova versão" (opcional) ou tela "Atualização obrigatória" (quando a /gerencia exige).
// - ErroTela: se uma tela quebrar, mostra "Algo deu errado" com Recarregar e manda o erro para a /gerencia.
// - RelatarProblema: caixa para a pessoa descrever um problema; chega na /gerencia com página, versão e aparelho.
import { Component, useState, type ErrorInfo, type ReactNode } from "react";
import { AlertTriangle, Bug, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { atualizarAgora, BUILD_ATUAL, procurarAtualizacao, useVersaoApp } from "@/lib/versao";
import { registrarErro } from "@/lib/erros";
import { endereco } from "@/lib/endereco";

export const AvisoAtualizacao = () => {
  const s = useVersaoApp();
  const [fechado, setFechado] = useState<string | null>(null);
  const [indo, setIndo] = useState(false);
  const ir = () => { setIndo(true); void atualizarAgora(s.tipo === "atual" ? null : s.publicada); };

  if (s.tipo === "obrigatoria") {
    return (
      <div role="alertdialog" aria-modal="true" aria-labelledby="att-titulo" className="fixed inset-0 z-[100] flex items-center justify-center bg-background/95 p-4">
        <div className="w-full max-w-sm space-y-3 rounded-xl border bg-card p-5 text-center shadow-lg">
          <RefreshCw className="mx-auto h-8 w-8 text-primary" aria-hidden />
          <h2 id="att-titulo" className="text-lg font-semibold">Atualização necessária</h2>
          <p className="text-sm text-muted-foreground">{s.mensagem ?? "Há uma versão nova do Alerta de Viagem com correções importantes. Leva só alguns segundos."}</p>
          <Button className="w-full" disabled={indo} onClick={ir}>{indo ? "Atualizando…" : "Atualizar agora"}</Button>
        </div>
      </div>
    );
  }
  if (s.tipo === "nova" && fechado !== s.publicada) {
    return (
      <div role="status" className="app-acima-barra fixed inset-x-0 bottom-0 z-50 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <div className="mx-auto flex max-w-xl items-center gap-2 rounded-lg border bg-card p-3 text-sm shadow-lg">
          <RefreshCw className="h-4 w-4 shrink-0 text-primary" aria-hidden />
          <span className="flex-1">{s.mensagem ?? "Nova versão do app disponível."}</span>
          <Button size="sm" disabled={indo} onClick={ir}>{indo ? "…" : "Atualizar"}</Button>
          <Button size="sm" variant="ghost" onClick={() => setFechado(s.publicada)} aria-label="Depois">Depois</Button>
        </div>
      </div>
    );
  }
  return null;
};

/**
 * "Atualizar versão" (site e app): procura a versão publicada agora; se houver nova, baixa e reabre.
 * Se já estiver na mais nova, avisa e oferece recarregar assim mesmo (limpa o que ficou guardado no celular).
 */
export const BotaoAtualizarVersao = ({ compacto = false, className = "" }: { compacto?: boolean; className?: string }) => {
  const [indo, setIndo] = useState(false);
  const procurar = async () => {
    setIndo(true);
    const r = await procurarAtualizacao();
    if (r.tipo === "nova") {
      toast.success("Versão nova encontrada. Atualizando…");
      await atualizarAgora(r.publicada);
      return;
    }
    setIndo(false);
    if (r.tipo === "atual") {
      toast.success(`Você já está na versão mais nova (${BUILD_ATUAL}).`, {
        action: { label: "Recarregar assim mesmo", onClick: () => { setIndo(true); void atualizarAgora(); } },
      });
    } else {
      toast.error("Não deu para conferir agora (sem internet?). Tente de novo em instantes.", {
        action: { label: "Recarregar", onClick: () => { setIndo(true); void atualizarAgora(); } },
      });
    }
  };
  return (
    <Button type="button" variant={compacto ? "link" : "outline"} size="sm" disabled={indo}
      className={`${compacto ? "h-auto p-0 text-xs" : ""} ${className}`} onClick={() => void procurar()}>
      <RefreshCw className={`mr-1 h-4 w-4 ${indo ? "animate-spin" : ""}`} aria-hidden />{indo ? "Procurando…" : "Atualizar versão"}
    </Button>
  );
};

export const RelatarProblema = ({ compacto = false }: { compacto?: boolean }) => {
  const [aberto, setAberto] = useState(false);
  const [texto, setTexto] = useState("");
  const [enviando, setEnviando] = useState(false);
  const enviar = async () => {
    if (texto.trim().length < 5) return toast.error("Conte em poucas palavras o que aconteceu.");
    setEnviando(true);
    const ok = await registrarErro("relato", texto.trim());
    setEnviando(false);
    if (!ok) return toast.error("Não foi possível enviar agora. Tente de novo em instantes.");
    toast.success("Obrigado! O problema foi enviado para a equipe.");
    setTexto(""); setAberto(false);
  };
  if (!aberto) {
    return (
      <Button type="button" variant={compacto ? "link" : "outline"} size="sm" className={compacto ? "h-auto p-0 text-xs" : ""} onClick={() => setAberto(true)}>
        <Bug className="mr-1 h-4 w-4" aria-hidden />Relatar problema
      </Button>
    );
  }
  return (
    <div className="space-y-2 rounded-md border p-3 text-left">
      <label htmlFor="relato" className="text-sm font-medium">O que aconteceu?</label>
      <Textarea id="relato" rows={3} maxLength={500} value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Ex.: ao salvar o alerta de hotel apareceu erro e nada aconteceu." />
      <p className="text-[11px] text-muted-foreground">Enviamos junto a página, a versão do app e o tipo de aparelho. Não escreva senhas.</p>
      <div className="flex gap-2">
        <Button type="button" size="sm" disabled={enviando} onClick={() => void enviar()}>{enviando ? "Enviando…" : "Enviar"}</Button>
        <Button type="button" size="sm" variant="ghost" onClick={() => setAberto(false)}>Cancelar</Button>
      </div>
    </div>
  );
};

export class ErroTela extends Component<{ children: ReactNode }, { erro: Error | null }> {
  state = { erro: null as Error | null };
  static getDerivedStateFromError(erro: Error) { return { erro }; }
  componentDidCatch(erro: Error, info: ErrorInfo) {
    void registrarErro("tela", erro.message || "tela quebrou", `${erro.stack ?? ""}\n--- componentes ---${info.componentStack ?? ""}`);
  }
  render() {
    if (!this.state.erro) return this.props.children;
    return (
      <div className="mx-auto max-w-md space-y-3 p-6 text-center">
        <AlertTriangle className="mx-auto h-10 w-10 text-amber-500" aria-hidden />
        <h1 className="text-lg font-semibold">Algo deu errado nesta tela</h1>
        <p className="text-sm text-muted-foreground">O erro já foi enviado para a equipe. Tente recarregar; se continuar, conte abaixo o que estava fazendo.</p>
        <div className="flex justify-center gap-2">
          <Button onClick={() => location.reload()}><RefreshCw className="mr-1 h-4 w-4" aria-hidden />Recarregar</Button>
          <Button variant="outline" onClick={() => { location.href = endereco(); }}>Ir para o início</Button>
        </div>
        <RelatarProblema />
      </div>
    );
  }
}
