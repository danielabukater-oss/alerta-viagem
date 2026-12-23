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
  const { user, signOut } = useAuth();
  const { data: profile } = useProfile();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [phone, setPhone] = useState("");
  const [apikey, setApikey] = useState("");
  const [channel, setChannel] = useState("email");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  // Abre só para VER (Daniel): editar celular/chave/canal só depois de tocar em "Editar meus dados".
  const [editando, setEditando] = useState(false);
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
    if (!open) { preenchido.current = false; setEditando(false); return; }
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
    setEditando(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {/* Sem foco automático: abrir o perfil não pode abrir o teclado nem cair num campo. */}
      <DialogContent className="sm:max-w-md max-h-[90vh] overflow-y-auto" onOpenAutoFocus={(e) => e.preventDefault()}>
        <DialogHeader>
          <DialogTitle>Conta</DialogTitle>
          <DialogDescription>{user?.email}</DialogDescription>
        </DialogHeader>
        {!editando ? (
          <div className="space-y-4">
            <dl className="divide-y rounded-lg border text-sm">
              <div className="flex items-center justify-between gap-3 px-3 py-2"><dt className="text-muted-foreground">Celular (WhatsApp)</dt><dd className="font-medium">{profile?.whatsapp_phone || "não cadastrado"}</dd></div>
              <div className="flex items-center justify-between gap-3 px-3 py-2"><dt className="text-muted-foreground">Chave CallMeBot</dt><dd className="font-medium">{profile?.callmebot_apikey ? "cadastrada" : "não cadastrada"}</dd></div>
              <div className="flex items-center justify-between gap-3 px-3 py-2"><dt className="text-muted-foreground">Avisos por</dt><dd className="font-medium">{({ email: "E-mail", whatsapp: "WhatsApp", both: "E-mail e WhatsApp" } as Record<string, string>)[profile?.notify_channel ?? "email"] ?? "E-mail"}</dd></div>
            </dl>
            <Button type="button" variant="outline" className="w-full" onClick={() => setEditando(true)}>Editar meus dados</Button>
            <BotaoMoeda />
            {/* App: baixar/instalar e, logo ao lado, atualizar a versão. */}
            <div className="space-y-2 rounded-lg border p-3">
              <p className="text-sm font-medium">Aplicativo</p>
              <InstalarApp variante="link" />
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                <span>Versão {BUILD_ATUAL}</span>
                <BotaoAtualizarVersao />
              </div>
            </div>
            <Button type="button" variant="ghost" className="w-full text-destructive hover:text-destructive" onClick={() => { onOpenChange(false); void signOut(); }}>Sair da conta</Button>
          </div>
        ) : (
        <form onSubmit={save} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="pf-phone">Celular (WhatsApp)</Label>
            <Input id="pf-phone" type="tel" inputMode="tel" placeholder="(11) 91234-5678" value={phone} onChange={(e) => setPhone(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="pf-key">Chave CallMeBot</Label>
            <Input id="pf-key" placeholder="Ex: 123456" value={apikey} onChange={(e) => setApikey(e.target.value.trim())} />
          </div>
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
          <WhatsAppHelp defaultOpen={!(profile?.whatsapp_phone && profile?.callmebot_apikey)} />
          <Button type="button" variant="outline" className="w-full" disabled={testing || !phone.trim() || !apikey.trim()} onClick={sendTest}>{testing ? "Enviando..." : "Enviar mensagem de teste"}</Button>
          <p className="text-xs text-muted-foreground">O teste usa o celular e a chave já salvos no perfil.</p>
          {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
          <div className="flex gap-2">
            <Button type="button" variant="outline" className="flex-1" onClick={() => { setEditando(false); preenchido.current = false; setPhone(profile?.whatsapp_phone ?? ""); setApikey(profile?.callmebot_apikey ?? ""); setChannel(profile?.notify_channel ?? "email"); setError(""); }}>Cancelar</Button>
            <Button type="submit" className="flex-1" disabled={saving}>{saving ? "Salvando..." : "Salvar"}</Button>
          </div>
        </form>
        )}
        <div className="flex items-center justify-between gap-2 border-t pt-3 text-xs text-muted-foreground">
          <RelatarProblema compacto />
          {editando && <span>Versão {BUILD_ATUAL}</span>}
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default ProfileDialog;
