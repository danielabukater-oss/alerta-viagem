// Famílias (Daniel, 29/12/2026): perfis de quem viaja, usados nas buscas de passagens, hotéis e cruzeiros.
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";

export interface Familia { id: string; nome: string; adultos: number; idades: number[] }

// A tabela ainda não está nos tipos gerados do banco.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const tabelaFamilias = () => (supabase as any).from("familias");

export function useFamilias() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["familias", user?.id],
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await tabelaFamilias().select("id, nome, adultos, idades").order("created_at");
      if (error) throw error;
      return (data ?? []) as Familia[];
    },
  });
}
