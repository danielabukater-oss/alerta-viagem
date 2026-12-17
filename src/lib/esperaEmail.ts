import { useEffect, useState } from "react";

/** Segundos que o servidor de login pede para esperar ("...after 47 seconds"); null se a mensagem não disser. */
export function segundosEspera(msg: string): number | null {
  const m = /after (\d+) seconds?/i.exec(msg);
  return m ? Number(m[1]) : null;
}

/** É erro de limite de envio de e-mail / tentativas? */
export const ehLimite = (msg: string) => /rate|too many|for security purposes|after \d+ seconds?/i.test(msg);

/** Contagem regressiva para liberar o botão de reenviar (sem travar a tela). */
export function useEspera() {
  const [ate, setAte] = useState(0);
  const [agora, setAgora] = useState(() => Date.now());
  useEffect(() => {
    if (ate <= agora) return;
    const t = setInterval(() => setAgora(Date.now()), 1000);
    return () => clearInterval(t);
  }, [ate, agora]);
  const resta = Math.max(0, Math.ceil((ate - agora) / 1000));
  return { resta, esperar: (s: number) => { setAgora(Date.now()); setAte(Date.now() + s * 1000); } };
}

export const DICA_EMAIL = "O e-mail vem de no-reply@auth.lovable-app.email com o assunto \"Password Recovery\". Se não aparecer na Caixa de entrada, procure em Spam, Promoções e Lixeira. Use sempre o link do e-mail MAIS RECENTE: cada novo pedido invalida o anterior.";
