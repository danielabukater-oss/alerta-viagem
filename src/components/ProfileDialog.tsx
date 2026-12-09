import { useRef, useEffect, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { BotaoAtualizarVersao, RelatarProblema } from "@/components/AppRemoto";
import InstalarApp from "@/components/InstalarApp";
import { BUILD_ATUAL } from "@/lib/versao";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import BotaoMoeda from "@/components/BotaoMoeda";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useProfile } from "@/hooks/useProfile";
import { useToast } from "@/hooks/use-toast";
import { useQueryClient } from "@tanstack/react-query";
import { normalizePhone } from "@/lib/phone";
import { EngineSelect } from "@/components/OfferCard";
import { WhatsAppActions, WHATSAPP_STEPS } from "@/components/WhatsAppGuide";

export const WhatsAppHelp = ({ defaultOpen = false }: { defaultOpen?: boolean }) => (
  <details className="rounded-lg bg-muted/50 p-4 text-sm" open={defaultOpen}>
    <summary className="cursor-pointer font-medium">Como ativar o WhatsApp (grátis)</summary>
    <ol className="list-decimal pl-5 mt-3 space-y-2 text-muted-foreground">
      {WHATSAPP_STEPS.map((st, i) => <li key={i}>{st}{i === 1 && <div className="mt-2"><WhatsAppActions /></div>}</li>)}
    </ol>
  </details>
);

const ProfileDialog = ({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) => {
  const { user } = useAuth();
  const { data: profile } = useProfile();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [phone, setPhone] = useState("");
  const [apikey, setApikey] = useState("");
  const [channel, setChannel] = useState("email");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const sendTest = async () => {
    setTesting(true);
    const { data, error } = await supabase.functions.invoke("check-flight-prices", { body: { whatsapp_test: true } });
    setTesting(false);
    let msg = data?.error as string | undefined;
    if (error && !msg) { try { msg = (await (error as any).context?.json())?.error; } catch { /* */ } }
    if (error || msg) return toast({ title: "Teste não enviado", description: msg ?? "Tente novamente.", variant: "destructive" });
    toast({ title: "Mensagem enviada! Confira seu WhatsApp" });
  };

  // Preenche só quando o diálogo ABRE (ou quando o perfil chega pela 1ª vez), para não apagar o que a pessoa
  // está digitando se outro campo (ex.: buscador preferido) atualizar o perfil.
  const preenchido = useRef(false);
  useEffect(() => {
    if (!open) { preenchido.current = false; return; }
    if (preenchido.current || profile === undefined) return;
    preenchido.current = true;
    setPhone(profile?.whatsapp_phone ?? "");
    setApikey(profile?.callmebot_apikey ?? "");
    setChannel(profile?.notify_channel ?? "email");
    setError("");
  }, [open, profile]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setError("");
    const p = phone.trim() ? normalizePhone(phone) : null;
    if (phone.trim() && !p) return setError("Celular inválido. Use DDD + número, ex: (11) 91234-5678.");
    if (channel !== "email" && (!p || !apikey.trim())) return setError("Para receber por WhatsApp, informe o celular e a Chave CallMeBot.");
    setSaving(true);
    const { error } = await supabase.from("profiles").upsert(
      { user_id: user.id, whatsapp_phone: p, callmebot_apikey: apikey.trim() || null, notify_channel: channel },
      { onConflict: "user_id" },
    );
    setSaving(false);
    if (error) return setError(error.message?.includes("telefone bloqueado") ? "Este telefone não pode ser usado." : "Não foi possível salvar. Tente novamente.");
    toast({ title: "Perfil salvo" });
    qc.invalidateQueries({ queryKey: ["profile"] });
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Meu perfil</DialogTitle>
          <DialogDescription>{user?.email}</DialogDescription>
        </DialogHeader>
        <form onSubmit={save} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="pf-phone">Celular (WhatsApp)</Label>
            <Input id="pf-phone" type="tel" inputMode="tel" placeholder="(11) 91234-5678" value={phone} onChange={(e) => setPhone(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="pf-key">Chave CallMeBot</Label>
            <Input id="pf-key" placeholder="Ex: 123456" value={apikey} onChange={(e) => setApikey(e.target.value.trim())} />
          </div>
          <InstalarApp variante="link" />
          <div className="space-y-2">
            <Label htmlFor="pf-channel">Canal padrão</Label>
            <Select value={channel} onValueChange={setChannel}>
              <SelectTrigger id="pf-channel"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="email">E-mail</SelectItem>
                <SelectItem value="whatsapp">WhatsApp</SelectItem>
                <SelectItem value="both">Ambos</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <p className="text-sm font-medium">Buscador preferido</p>
            <EngineSelect id="pf-engine" />
          </div>
          <BotaoMoeda />
          <WhatsAppHelp defaultOpen={!(profile?.whatsapp_phone && profile?.callmebot_apikey)} />
          <Button type="button" variant="outline" className="w-full" disabled={testing || !phone.trim() || !apikey.trim()} onClick={sendTest}>{testing ? "Enviando..." : "Enviar mensagem de teste"}</Button>
          <p className="text-xs text-muted-foreground">O teste usa o celular e a chave já salvos no perfil.</p>
          {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
          <Button type="submit" className="w-full" disabled={saving}>{saving ? "Salvando..." : "Salvar"}</Button>
        </form>
        <div className="flex items-center justify-between gap-2 border-t pt-3 text-xs text-muted-foreground">
          <RelatarProblema compacto />
          <span className="flex items-center gap-2">Versão {BUILD_ATUAL} <BotaoAtualizarVersao compacto /></span>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default ProfileDialog;
