// Barra de baixo (celular, no site e no app instalado): Passagens · Hotéis · Cruzeiros · Conta.
// No computador ela não aparece: a troca fica no topo (SiteHeader).
import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { BedDouble, Plane, Ship, User } from "lucide-react";
import AuthDialog from "@/components/AuthDialog";
import ProfileDialog from "@/components/ProfileDialog";
import { useAuth } from "@/hooks/useAuth";
import { useTemBarra } from "@/lib/app";
import { hoteisVisiveis } from "@/lib/features";

export default function BarraApp() {
  const tem = useTemBarra();
  const { user } = useAuth();
  const { pathname } = useLocation();
  const [janela, setJanela] = useState<"entrar" | "conta" | null>(null);
  if (!tem || pathname.startsWith("/redefinir-senha")) return null;

  const itens = [
    { to: "/", rotulo: "Passagens", Icone: Plane },
    ...(hoteisVisiveis() ? [{ to: "/hoteis", rotulo: "Hotéis", Icone: BedDouble }] : []),
    { to: "/cruzeiros", rotulo: "Cruzeiros", Icone: Ship },
  ];
  const classe = (ativo: boolean) => `flex min-h-[3.75rem] flex-col items-center justify-center gap-1 text-[11px] ${ativo ? "font-bold text-primary" : "font-medium text-slate-500"}`;
  return (
    <>
      <nav aria-label="Seções do app" className="barra-app fixed inset-x-0 bottom-0 z-40 border-t bg-card">
        <div className="mx-auto grid max-w-3xl" style={{ gridTemplateColumns: `repeat(${itens.length + 1}, minmax(0, 1fr))` }}>
          {itens.map(({ to, rotulo, Icone }) => {
            const ativo = to === "/" ? pathname === "/" : pathname.startsWith(to);
            return <Link key={to} to={to} aria-current={ativo ? "page" : undefined} className={classe(ativo)}><Icone className="h-[22px] w-[22px]" aria-hidden />{rotulo}</Link>;
          })}
          <button type="button" className={classe(false)} onClick={() => setJanela(user ? "conta" : "entrar")}><User className="h-[22px] w-[22px]" aria-hidden />Conta</button>
        </div>
      </nav>
      <AuthDialog open={janela === "entrar" && !user} onOpenChange={(o) => setJanela(o ? "entrar" : null)} />
      <ProfileDialog open={janela === "conta" && !!user} onOpenChange={(o) => setJanela(o ? "conta" : null)} />
    </>
  );
}
