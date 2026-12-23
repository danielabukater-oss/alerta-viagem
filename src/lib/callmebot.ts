import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

import { limparLista, numeroParaTentar, ULTIMO_DIVULGADO, NUMEROS_PADRAO, type ListaRobos, type NumeroRobo } from "@/lib/callmebotPuro";

export * from "@/lib/callmebotPuro";

export function useNumerosRobo() {
  const q = useQuery({
    queryKey: ["app_settings", "callmebot_numeros"],
    // O servidor confere as páginas da CallMeBot de 5 em 5 minutos: com o passo a passo aberto, a tela acompanha.
    staleTime: 60 * 1000,
    refetchInterval: 5 * 60 * 1000,
    queryFn: async () => {
      const { data } = await supabase.from("app_settings").select("value, updated_at").eq("key", "callmebot_numeros").maybeSingle();
      const lista = limparLista(data?.value);
      const atualizado = (data?.value as ListaRobos | undefined)?.atualizado_em ?? data?.updated_at;
      // Lista no banco, mas todos os números conhecidos estão cheios: não mostra número lotado.
      const todosCheios = !!data && lista.length === 0 && Array.isArray((data.value as ListaRobos | undefined)?.numeros);
      if (todosCheios) return { numeros: [] as NumeroRobo[], atualizado_em: atualizado, todosCheios, tentar: numeroParaTentar(data.value) };
      return { numeros: lista.length ? lista : NUMEROS_PADRAO, atualizado_em: lista.length ? atualizado : undefined, todosCheios: false, tentar: null };
    },
  });
  return { numeros: q.data?.numeros ?? NUMEROS_PADRAO, atualizado_em: q.data?.atualizado_em, todosCheios: !!q.data?.todosCheios, tentar: q.data?.tentar ?? ULTIMO_DIVULGADO, carregando: q.isLoading };
}
