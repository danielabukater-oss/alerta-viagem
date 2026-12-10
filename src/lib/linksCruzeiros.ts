// Verificador automático de links de cruzeiro (sem IA): o banco abre cada página de companhia e de promoção
// uma vez por dia (docs/sql/cruzeiros_historico_links.sql) e grava o código HTTP em app_settings 'links_cruzeiros'.
// Aqui o site lê esse resultado e manda para o fim da lista os links que falharam 2 dias seguidos.
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { definirLinksQuebrados } from "@/lib/cruzeiros";

type StatusLink = { codigo: number | null; falhas: number; quebrado: boolean; visto_em: string };

export function useLinksCruzeiros() {
  return useQuery({
    queryKey: ["links-cruzeiros"],
    staleTime: 60 * 60 * 1000,
    queryFn: async () => {
      const { data } = await supabase.from("app_settings").select("value").eq("key", "links_cruzeiros").maybeSingle();
      const st = ((data?.value as { status?: Record<string, StatusLink> } | null)?.status ?? {}) as Record<string, StatusLink>;
      const quebrados = Object.entries(st).filter(([, v]) => v?.quebrado).map(([u]) => u);
      definirLinksQuebrados(quebrados);
      return { status: st, quebrados };
    },
  });
}
