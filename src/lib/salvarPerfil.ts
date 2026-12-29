import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";
import type { Profile } from "@/hooks/useProfile";
import { supabase } from "@/integrations/supabase/client";

export function useSalvarPerfil() {
  const { user } = useAuth(), qc = useQueryClient();
  return async (campos: Partial<Profile>) => {
    const { error } = await supabase.from("profiles").upsert({ user_id: user!.id, ...campos } as never, { onConflict: "user_id" });
    if (error) { toast.error("Não consegui salvar. Tente de novo."); return false; }
    qc.setQueryData(["profile", user!.id], (p: Profile | null | undefined) => (p ? { ...p, ...campos } : p));
    void qc.invalidateQueries({ queryKey: ["profile"] });
    return true;
  };
}
