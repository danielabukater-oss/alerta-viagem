// "Instalar app": no Android abre a instalação do Chrome; no iPhone mostra o passo a passo do Safari
// (Compartilhar → Adicionar à Tela de Início). variante "botao" = ícone do cabeçalho (some se já for o app);
// variante "link" = linha no cadastro de celular/CallMeBot do "Meu perfil" (avisa quando já está no app).
import { useState } from "react";
import { CheckCircle2, Copy, Download, MessageCircle, Share, SquarePlus, MoreVertical, Smartphone } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useInstalarApp } from "@/lib/app";
import { endereco, enderecoCurto } from "@/lib/endereco";

const Passo = ({ n, children }: { n: number; children: React.ReactNode }) => (
  <li className="flex gap-3">
    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground">{n}</span>
    <span className="text-sm">{children}</span>
  </li>
);

const ENDERECO = endereco();
const CURTO = enderecoCurto();

const InstalarApp = ({ variante = "botao", onInstalado }: { variante?: "botao" | "link" | "convite"; onInstalado?: () => void }) => {
  const { instalado, podeInstalarDireto, aparelho, foraDoSafari, instalar } = useInstalarApp();
  const [aberto, setAberto] = useState(false);
  if (instalado) {
    return variante === "link"
      ? <p className="flex items-center gap-1 text-xs text-green-700"><CheckCircle2 className="h-4 w-4" aria-hidden />Você já está usando o app Alerta Viagem.</p>
      : null;
  }
  const copiar = async () => {
    try { await navigator.clipboard.writeText(ENDERECO); toast.success("Link copiado."); }
    catch { toast.info(ENDERECO); }
  };

  const clicar = async () => {
    if (podeInstalarDireto) {
      const ok = await instalar();
      if (ok) { toast.success("App instalado! Procure o ícone “Alerta Viagem” na tela inicial."); onInstalado?.(); }
      return;
    }
    setAberto(true);
  };

  return (
    <>
      {variante === "convite" ? (
        <button type="button" onClick={() => void clicar()} className="flex h-11 items-center justify-center gap-1.5 rounded-[10px] bg-primary text-sm font-semibold text-primary-foreground">
          <Download className="h-4 w-4" aria-hidden />Baixar o app
        </button>
      ) : variante === "link" ? (
        <button type="button" onClick={() => void clicar()} className="flex items-center gap-1 text-xs font-medium text-primary underline">
          <Smartphone className="h-4 w-4" aria-hidden />Baixar e instalar o app no celular
        </button>
      ) : (
        <Button variant="outline" size="sm" onClick={() => void clicar()} aria-label="Instalar app no celular">
          <Download className="w-4 h-4 sm:mr-1" aria-hidden /><span className="hidden sm:inline">Instalar app</span>
        </Button>
      )}
      <Dialog open={aberto} onOpenChange={setAberto}>
        <DialogContent className="sm:max-w-md max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Instalar o app no celular</DialogTitle>
            <DialogDescription>
              Grátis e sem loja: o ícone fica na tela inicial, abre em tela cheia e usa o mesmo login e os mesmos alertas do site.
            </DialogDescription>
          </DialogHeader>

          {(aparelho === "iphone" || aparelho === "outro") && (
            <section className="space-y-2">
              <h3 className="font-semibold">iPhone / iPad</h3>
              {foraDoSafari && (
                <p className="rounded-md border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900">
                  Você está num navegador que não instala apps no iPhone. Copie o endereço <b className="break-all">{CURTO}</b> e abra no <b>Safari</b>.
                </p>
              )}
              <ol className="space-y-2">
                <Passo n={1}>Abra <b className="break-all">{CURTO}</b> no <b>Safari</b>.</Passo>
                <Passo n={2}>Toque em <b>Compartilhar</b> <Share className="inline h-4 w-4 align-text-bottom" aria-label="ícone compartilhar" /> (na barra de baixo).</Passo>
                <Passo n={3}>Role e toque em <SquarePlus className="inline h-4 w-4 align-text-bottom" aria-label="ícone adicionar" /> <b>Adicionar à Tela de Início</b></Passo>
                <Passo n={4}>Toque em <b>Adicionar</b>. Pronto: abra pelo ícone <b>Alerta Viagem</b>.</Passo>
              </ol>
            </section>
          )}

          {(aparelho === "android" || aparelho === "outro") && (
            <section className="space-y-2">
              <h3 className="font-semibold">Android</h3>
              <ol className="space-y-2">
                <Passo n={1}>Abra <b className="break-all">{CURTO}</b> no <b>Chrome</b>.</Passo>
                <Passo n={2}>Toque no menu <MoreVertical className="inline h-4 w-4 align-text-bottom" aria-label="ícone menu" /> (três pontinhos, no alto).</Passo>
                <Passo n={3}>Toque em <b>Instalar app</b> (ou <b>Adicionar à tela inicial</b>).</Passo>
                <Passo n={4}>Confirme em <b>Instalar</b>. O ícone <b>Alerta Viagem</b> aparece junto com os outros apps.</Passo>
              </ol>
            </section>
          )}

          {aparelho === "outro" && (
            <section className="space-y-2 rounded-md border p-2">
              <p className="text-sm">Está no computador? Mande o link para o seu celular:</p>
              <div className="flex flex-wrap gap-2">
                <Button asChild size="sm" variant="outline">
                  <a href={`https://wa.me/?text=${encodeURIComponent(`Instale o app Alerta de Viagem: ${ENDERECO}`)}`} target="_blank" rel="noreferrer"><MessageCircle className="mr-1 h-4 w-4" aria-hidden />Enviar pelo WhatsApp</a>
                </Button>
                <Button size="sm" variant="outline" onClick={() => void copiar()}><Copy className="mr-1 h-4 w-4" aria-hidden />Copiar link</Button>
              </div>
            </section>
          )}

          <p className="text-xs text-muted-foreground">
            Os avisos de preço continuam chegando por WhatsApp e e-mail, como hoje. Depois de instalar, entre uma vez com seu e-mail e senha.
          </p>
        </DialogContent>
      </Dialog>
    </>
  );
};

export default InstalarApp;
