// Lista única de viagens (Daniel, 29/12/2026): a de Conta › Meus padrões › Grupos de viagem é a mesma de Passagens, Hotéis e
// Cruzeiros. Criar, renomear, juntar, mover e desfazer passam sempre por useMudarGrupos; o banco cadastra o que vier dos alertas.
import { useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { periodoCurto } from "@/lib/datas";
import { agruparViagens, type AlertaGrupo } from "@/lib/viagensPuro";

// Tabelas e funções que ainda não estão nos tipos gerados do banco.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;
type Linha = Record<string, never> & { id: string; trip_name: string | null };

export function useGruposViagem() {
  const { user } = useAuth();
  const q = useQuery({
    queryKey: ["grupos-viagem", user?.id], enabled: !!user,
    queryFn: async () => {
      const [v, h, c, g] = await Promise.all([
        db.from("flight_alerts").select("id, trip_name, origin, destination, departure_date, return_date, depart_from, depart_to, search_mode"),
        db.from("hotel_alerts").select("id, trip_name, check_in, check_out, depart_from, depart_to, hotels(name)"),
        db.from("cruise_alerts").select("id, trip_name, label"),
        db.from("viagens").select("nome"),
      ]);
      const erro = v.error ?? h.error ?? c.error ?? g.error;
      if (erro) throw erro;
      const alertas: AlertaGrupo[] = [
        ...(v.data as (Linha & Record<string, string | null>)[]).map((a) => ({ id: a.id, secao: "voo" as const, grupo: a.trip_name, nome: `${a.origin} → ${a.destination}`, sub: a.search_mode === "flexible" ? periodoCurto(a.depart_from, a.depart_to) : periodoCurto(a.departure_date, a.return_date) })),
        ...(h.data as (Linha & Record<string, string | null> & { hotels: { name: string } | null })[]).map((a) => ({ id: a.id, secao: "hotel" as const, grupo: a.trip_name, nome: a.hotels?.name ?? "Hotel", sub: periodoCurto(a.check_in ?? a.depart_from, a.check_out ?? a.depart_to) })),
        ...(c.data as (Linha & { label: string })[]).map((a) => ({ id: a.id, secao: "cruzeiro" as const, grupo: a.trip_name, nome: a.label, sub: "" })),
      ];
      return { alertas, criados: (g.data as { nome: string }[]).map((x) => x.nome) };
    },
  });
  const grupos = useMemo(() => agruparViagens(q.data?.alertas ?? [], q.data?.criados ?? []), [q.data]);
  return { ...q, grupos };
}
/** Nomes dos grupos, para a lista "Viagem" dos formulários. */
export const useNomesViagens = () => { const { grupos } = useGruposViagem(); return useMemo(() => grupos.filter((g) => g.nome).map((g) => g.nome as string), [grupos]); };

export function useMudarGrupos() {
  const qc = useQueryClient(), { user } = useAuth();
  const depois = () => Promise.all(["grupos-viagem", "alerts", "hotel-alerts", "cruise-alerts", "trip-names"].map((k) => qc.invalidateQueries({ queryKey: [k] })));
  const rodar = async (p: PromiseLike<{ error: unknown }>) => { const { error } = await p; if (error) return false; await depois(); return true; };
  return {
    criar: (nome: string) => rodar(db.from("viagens").upsert({ user_id: user?.id, nome }, { onConflict: "user_id,nome", ignoreDuplicates: true })),
    /** Renomeia; se o nome novo já existe, junta os dois; nulo desfaz o grupo (os alertas ficam). */
    mudar: (de: string, para: string | null) => rodar(db.rpc("viagem_mudar", { p_de: de, p_para: para })),
    /** Depois de excluir os alertas do grupo numa seção: some do cadastro só se nenhuma seção tem mais alerta dele. */
    limpar: (nome: string) => rodar(db.rpc("viagem_limpar", { p_nome: nome })),
    mover: (a: Pick<AlertaGrupo, "id" | "secao">[], para: string | null) => { const ids = (s: AlertaGrupo["secao"]) => a.filter((x) => x.secao === s).map((x) => x.id); return rodar(db.rpc("viagem_mover", { p_voos: ids("voo"), p_hoteis: ids("hotel"), p_cruzeiros: ids("cruzeiro"), p_para: para })); },
  };
}
