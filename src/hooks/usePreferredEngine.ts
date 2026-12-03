import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useProfile } from "@/hooks/useProfile";
import { isEngine, type Engine } from "@/lib/flightLinks";

const KEY = "preferred_search_engine";
const EVT = "preferred-engine-change";
// Armazenamento do navegador pode estar bloqueado (aba anônima, cookies bloqueados): nunca deixa a página quebrar.
const readLocal = (): Engine => { try { const v = typeof window !== "undefined" ? localStorage.getItem(KEY) : null; return isEngine(v) ? v : "google"; } catch { return "google"; } };

export function usePreferredEngine() {
  const { user } = useAuth();
  const { data: profile } = useProfile();
  const qc = useQueryClient();
  const [local, setLocal] = useState<Engine>(readLocal);
  useEffect(() => {
    const h = () => setLocal(readLocal());
    window.addEventListener(EVT, h);
    return () => window.removeEventListener(EVT, h);
  }, []);
  const fromProfile = profile?.preferred_search_engine;
  const engine: Engine = user && isEngine(fromProfile) ? fromProfile : local;

  const setEngine = async (e: Engine) => {
    try { localStorage.setItem(KEY, e); } catch { /* ignora */ }
    window.dispatchEvent(new Event(EVT));
    if (user) {
      qc.setQueryData(["profile", user.id], (p: Record<string, unknown> | null | undefined) => ({ whatsapp_phone: null, callmebot_apikey: null, notify_channel: "email", ...(p ?? {}), preferred_search_engine: e }));
      const { error } = await supabase.from("profiles").upsert({ user_id: user.id, preferred_search_engine: e }, { onConflict: "user_id" });
      if (error) console.error("Falha ao salvar buscador preferido", error);
    }
  };
  return { engine, setEngine };
}
