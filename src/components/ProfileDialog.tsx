import { useEffect, useState } from "react";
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

export const WhatsAppHelp = () => (
  <details className="rounded-lg bg-muted/50 p-4 text-sm">
    <summary className="cursor-pointer font-medium">Como ativar o WhatsApp (grátis)</summary>
    <ol className="list-decimal pl-5 mt-3 space-y-1 text-muted-foreground">
      <li>Salve o número <strong className="text-foreground">+34 644 71 81 99</strong> nos contatos (CallMeBot).</li>
      <li>Envie para ele no WhatsApp a mensagem: <code className="text-foreground">I allow callmebot to send me messages</code></li>
      <li>Você recebe a sua chave (apikey) em instantes; cole no campo "Chave CallMeBot".</li>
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

  useEffect(() => {
    if (open) {
      setPhone(profile?.whatsapp_phone ?? "");
      setApikey(profile?.callmebot_apikey ?? "");
      setChannel(profile?.notify_channel ?? "email");
      setError("");
    }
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
    if (error) return setError("Não foi possível salvar. Tente novamente.");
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
          <WhatsAppHelp />
          {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
          <Button type="submit" className="w-full" disabled={saving}>{saving ? "Salvando..." : "Salvar"}</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
};

export default ProfileDialog;
