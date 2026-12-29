// Meus padrões (Conta): valores que já vêm preenchidos em todo alerta novo. Mudar no alerta não muda o padrão.
import { useEffect, useRef } from "react";
import { useProfile, type Profile } from "@/hooks/useProfile";
import { useFamilias, type Familia } from "@/lib/familias";

export interface Padroes { frequencia: "6h" | "12h" | "24h"; canal: string; origem: string; origemTexto: string; familia: Familia | null }
export const montarPadroes = (p: Profile | null | undefined, f: Familia[] | undefined): Padroes => ({
  frequencia: (["6h", "12h", "24h"].includes(p?.alert_frequency ?? "") ? p!.alert_frequency : "24h") as Padroes["frequencia"], canal: p?.notify_channel ?? "email",
  origem: p?.origin_code ?? "", origemTexto: p?.origin_text ?? p?.origin_code ?? "", familia: f?.find((x) => x.id === p?.default_family) ?? null,
});
/** Chama `aplicar` uma vez por conta, quando o perfil e as famílias chegam. */
export function useAplicarPadroes(aplicar: (p: Padroes) => void, ligado = true): Padroes {
  const { data: perfil } = useProfile(), { data: familias } = useFamilias();
  const feito = useRef(false), padroes = montarPadroes(perfil, familias);
  const pronto = ligado && perfil !== undefined && familias !== undefined;
  useEffect(() => { if (pronto && !feito.current) { feito.current = true; aplicar(padroes); } }, [pronto]); // eslint-disable-line react-hooks/exhaustive-deps -- só na chegada
  return padroes;
}
