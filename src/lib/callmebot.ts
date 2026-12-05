import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

// Números do robô CallMeBot (WhatsApp) mostrados no passo a passo.
// A lista fica em app_settings.callmebot_numeros (leitura pública) e é
// atualizada toda semana pela tarefa agendada do Claude, que lê as páginas
// oficiais da CallMeBot. Sem a lista no banco, usa o número abaixo.
export type NumeroRobo = {
  numero: string; // "+34 610 08 06 60"
  fonte?: string; // página da CallMeBot onde apareceu
  visto_em?: string; // data ISO em que a página mostrava o número
  situacao?: "disponivel" | "sem_aviso" | "cheio";
  obs?: string;
};
export type ListaRobos = { atualizado_em?: string; numeros: NumeroRobo[] };

export const CMB_MSG = "I allow callmebot to send me messages";
export const NUMEROS_PADRAO: NumeroRobo[] = [{ numero: "+34 610 08 06 60", fonte: "https://www.callmebot.com/blog/free-api-whatsapp-messages/", situacao: "sem_aviso" }];

export const soDigitos = (n: string) => n.replace(/\D/g, "");
export const linkWhatsApp = (n: string) => `https://wa.me/${soDigitos(n)}?text=${encodeURIComponent(CMB_MSG)}`;

/** Lista válida, sem repetidos e sem números marcados como cheios (no máximo 3). */
export function limparLista(v: unknown): NumeroRobo[] {
  const bruto = (v && typeof v === "object" && Array.isArray((v as ListaRobos).numeros)) ? (v as ListaRobos).numeros : [];
  const vistos = new Set<string>();
  const ok = bruto.filter((x): x is NumeroRobo => !!x && typeof x.numero === "string" && soDigitos(x.numero).length >= 8)
    .filter((x) => x.situacao !== "cheio")
    .filter((x) => { const d = soDigitos(x.numero); if (vistos.has(d)) return false; vistos.add(d); return true; });
  return ok.slice(0, 3);
}

export function useNumerosRobo() {
  const q = useQuery({
    queryKey: ["app_settings", "callmebot_numeros"],
    staleTime: 60 * 60 * 1000,
    queryFn: async () => {
      const { data } = await supabase.from("app_settings").select("value, updated_at").eq("key", "callmebot_numeros").maybeSingle();
      const lista = limparLista(data?.value);
      const atualizado = (data?.value as ListaRobos | undefined)?.atualizado_em ?? data?.updated_at;
      // Lista no banco, mas todos os números conhecidos estão cheios: não mostra número lotado.
      const todosCheios = !!data && lista.length === 0 && Array.isArray((data.value as ListaRobos | undefined)?.numeros);
      if (todosCheios) return { numeros: [] as NumeroRobo[], atualizado_em: atualizado, todosCheios };
      return { numeros: lista.length ? lista : NUMEROS_PADRAO, atualizado_em: lista.length ? atualizado : undefined, todosCheios: false };
    },
  });
  return { numeros: q.data?.numeros ?? NUMEROS_PADRAO, atualizado_em: q.data?.atualizado_em, todosCheios: !!q.data?.todosCheios, carregando: q.isLoading };
}
