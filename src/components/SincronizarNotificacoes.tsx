import { useEffect } from "react";
import { useAuth } from "@/hooks/useAuth";
import { sincronizar } from "@/lib/notificacoes";

/** Mantém o cadastro deste celular em dia ao abrir o app (não aparece na tela). */
export default function SincronizarNotificacoes() {
  const id = useAuth().user?.id;
  useEffect(() => { if (id) void sincronizar(id); }, [id]);
  return null;
}
