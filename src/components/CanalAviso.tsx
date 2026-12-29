import { useProfile } from "@/hooks/useProfile";

// "Avisar por" de cada alerta (Passagens, Hotéis, Cruzeiros): padrão do perfil, e-mail, WhatsApp ou ambos.
// Valor "" = usa o canal do perfil (notify_channel nulo no alerta).
export const CANAIS = [
  { id: "", nome: "Padrão do perfil" },
  { id: "email", nome: "E-mail" },
  { id: "whatsapp", nome: "WhatsApp" },
  { id: "both", nome: "E-mail e WhatsApp" },
] as const;

export default function CanalAviso({ id, valor, onChange, semPadrao = false }: { id: string; valor: string; onChange: (v: string) => void; semPadrao?: boolean }) {
  const { data: perfil } = useProfile();
  const meu = CANAIS.find((c) => c.id && c.id === (perfil?.notify_channel ?? "email"))?.nome;
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="text-xs font-semibold text-muted-foreground">Avisar por</label>
      <select id={id} className="h-11 w-full rounded-[10px] border border-input bg-card px-2.5 text-sm" value={valor} onChange={(e) => onChange(e.target.value)}>
        {CANAIS.filter((c) => !semPadrao || c.id).map((c) => <option key={c.id} value={c.id}>{c.id ? c.nome : `Meu padrão${meu ? ` (${meu})` : ""}`}</option>)}
      </select>
    </div>
  );
}
