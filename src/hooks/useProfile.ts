import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";

export type Profile = { whatsapp_phone: string | null; callmebot_apikey: string | null; notify_channel: string; preferred_search_engine?: string;
  /** Conta › Meus padrões */ alert_frequency?: string; origin_code?: string | null; origin_text?: string | null; default_family?: string | null;
  /** Conta › Notificações: seções que avisam no celular */ push_secoes?: string[] };

export const useProfile = () => {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["profile", user?.id],
    enabled: !!user,
    queryFn: async (): Promise<Profile | null> => {
      const { data, error } = await supabase.from("profiles")
        .select("whatsapp_phone, callmebot_apikey, notify_channel, preferred_search_engine, alert_frequency, origin_code, origin_text, default_family, push_secoes" as "*").eq("user_id", user!.id).maybeSingle();
      if (error) throw error;
      return data as unknown as Profile | null;
    },
  });
};
