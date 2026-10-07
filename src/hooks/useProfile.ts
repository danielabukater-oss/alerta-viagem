import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";

export type Profile = { whatsapp_phone: string | null; callmebot_apikey: string | null; notify_channel: string; preferred_search_engine?: string };

export const useProfile = () => {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["profile", user?.id],
    enabled: !!user,
    queryFn: async (): Promise<Profile | null> => {
      const { data, error } = await supabase.from("profiles")
        .select("whatsapp_phone, callmebot_apikey, notify_channel, preferred_search_engine").eq("user_id", user!.id).maybeSingle();
      if (error) throw error;
      return data;
    },
  });
};
