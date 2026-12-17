// Cartão "Vigia automático" da /gerencia: mostra a última conferência do vigia do banco
// (docs/sql/vigia_saude.sql, roda a cada hora e avisa no WhatsApp) e os problemas encontrados.
import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, ShieldAlert, Clock } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { idadePreco } from "@/lib/idadePreco";

type Saude = { verificado_em?: string; ok?: boolean; problemas?: string[]; info?: string[]; avisado_em?: string | null };

export default function VigiaSaude() {
  const q = useQuery({
    queryKey: ["app_settings", "saude"],
    refetchInterval: 5 * 60 * 1000,
    queryFn: async (): Promise<Saude | null> => {
      const { data, error } = await supabase.from("app_settings").select("value").eq("key", "saude").maybeSingle();
      if (error) throw error;
      return (data?.value as Saude | undefined) ?? null;
    },
  });
  const s = q.data;
  const idade = idadePreco(s?.verificado_em, Date.now(), 3);
  const parado = !!idade?.velho;
  const instalado = !!s;
  const ok = instalado && s.ok && !parado;
  return (
    <section className={`rounded-xl border p-3 text-sm ${ok ? "border-green-300 bg-green-50" : "border-orange-300 bg-orange-50"}`}>
      <h2 className="flex items-center gap-2 font-bold">
        {ok ? <CheckCircle2 className="h-5 w-5 text-green-700" aria-hidden /> : <ShieldAlert className="h-5 w-5 text-orange-700" aria-hidden />}
        Vigia automático {ok ? "— tudo certo" : instalado ? "— atenção" : "— não instalado"}
      </h2>
      {!instalado ? (
        <p className="mt-1 text-xs text-muted-foreground">{q.isLoading ? "Carregando…" : "Rode docs/sql/vigia_saude.sql no banco para ligar a conferência de hora em hora com aviso no WhatsApp."}</p>
      ) : (
        <>
          <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground"><Clock className="h-3 w-3" aria-hidden />
            Confere a cada hora · última conferência {idade?.texto.replace("atualizado ", "") ?? "—"}{parado ? " (o vigia parou de rodar)" : ""}
            {s.avisado_em ? ` · último aviso no WhatsApp ${new Date(s.avisado_em).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}` : ""}</p>
          {!!s.problemas?.length && <ul className="mt-2 list-disc space-y-0.5 pl-5 text-orange-900">{s.problemas.map((p) => <li key={p}>{p}</li>)}</ul>}
          {!!s.info?.length && <p className="mt-1 text-xs text-muted-foreground">{s.info.join(" · ")}</p>}
        </>
      )}
    </section>
  );
}
