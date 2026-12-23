import { useRef, useEffect, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useProfile } from "@/hooks/useProfile";
import { useToast } from "@/hooks/use-toast";
import { useQueryClient } from "@tanstack/react-query";
import { normalizePhone } from "@/lib/phone";
import { EngineSelect } from "@/components/OfferCard";
import { CMB_MSG, NumerosRobo } from "@/components/WhatsAppGuide";

/** Celular, chave CallMeBot e canal padrão. `soEditar`: já abre no formulário (janela "Configurar WhatsApp" dos alertas). */
export function DadosConta({ soEditar = false, onPronto }: { soEditar?: boolean; onPronto?: () => void }) {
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
  // Abre só para VER (Daniel): editar celular/chave/canal só depois de tocar em "Editar meus dados".
  const [editando, setEditando] = useState(soEditar);
  const sendTest = async () => {
    setTesting(true);
    const { data, error } = await supabase.functions.invoke("check-flight-prices", { body: { whatsapp_test: true } });
    setTesting(false);
    let msg = data?.error as string | undefined;
    if (error && !msg) { try { msg = (await (error as any).context?.json())?.error; } catch { /* */ } }
    if (error || msg) return toast({ title: "Teste não enviado", description: msg ?? "Tente novamente.", variant: "destructive" });
    toast({ title: "Mensagem enviada! Confira seu WhatsApp" });
  };

  // Preenche só na abertura (ou quando o perfil chega pela 1ª vez), para não apagar o que a pessoa
  // está digitando se outro campo (ex.: buscador preferido) atualizar o perfil.
  const preenchido = useRef(false);
  useEffect(() => {
    if (preenchido.current || profile === undefined) return;
    preenchido.current = true;
    setPhone(profile?.whatsapp_phone ?? "");
    setApikey(profile?.callmebot_apikey ?? "");
    setChannel(profile?.notify_channel ?? "email");
    setError("");
  }, [profile]);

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
    if (onPronto) onPronto(); else setEditando(false);
  };

  return (
    <>
        {!editando ? (
          <div className="space-y-3">
            <dl className="divide-y rounded-[10px] border text-sm">
              <div className="flex items-center justify-between gap-3 px-3 py-2"><dt className="text-muted-foreground">Celular (WhatsApp)</dt><dd className="font-medium">{profile?.whatsapp_phone || "não cadastrado"}</dd></div>
              <div className="flex items-center justify-between gap-3 px-3 py-2"><dt className="text-muted-foreground">Chave CallMeBot</dt><dd className="font-medium">{profile?.callmebot_apikey ? "cadastrada" : "não cadastrada"}</dd></div>
              <div className="flex items-center justify-between gap-3 px-3 py-2"><dt className="text-muted-foreground">Avisos por</dt><dd className="font-medium">{({ email: "E-mail", whatsapp: "WhatsApp", both: "E-mail e WhatsApp" } as Record<string, string>)[profile?.notify_channel ?? "email"] ?? "E-mail"}</dd></div>
            </dl>
            <Button type="button" variant="outline" className="w-full" onClick={() => setEditando(true)}>Editar meus dados</Button>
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
          {!profile?.callmebot_apikey && <div className="text-sm"><p className="font-semibold">Ainda não tem a chave?</p><p className="text-muted-foreground">Mande <code className="text-foreground">{CMB_MSG}</code> para o robô no WhatsApp; ele responde com a chave.</p><NumerosRobo /></div>}
          <Button type="button" variant="outline" className="w-full" disabled={testing || !phone.trim() || !apikey.trim()} onClick={sendTest}>{testing ? "Enviando..." : "Enviar mensagem de teste"}</Button>
          <p className="text-xs text-muted-foreground">O teste usa o celular e a chave já salvos no perfil.</p>
          {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
          <div className="flex gap-2">
            <Button type="button" variant="outline" className="flex-1" onClick={() => { if (onPronto) return onPronto(); setEditando(false); preenchido.current = false; setPhone(profile?.whatsapp_phone ?? ""); setApikey(profile?.callmebot_apikey ?? ""); setChannel(profile?.notify_channel ?? "email"); setError(""); }}>Cancelar</Button>
            <Button type="submit" className="flex-1" disabled={saving}>{saving ? "Salvando..." : "Salvar"}</Button>
          </div>
        </form>
        )}
    </>
  );
}

/** Janela usada pelos formulários de alerta ("Configurar WhatsApp"), sem sair da tela. A conta completa é a página /conta. */
export default function ProfileDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {/* Sem foco automático: abrir não pode chamar o teclado. */}
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md" onOpenAutoFocus={(e) => e.preventDefault()}>
        <DialogHeader><DialogTitle>Configurar avisos</DialogTitle><DialogDescription>Celular, chave do WhatsApp e canal padrão.</DialogDescription></DialogHeader>
        <DadosConta soEditar onPronto={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}
