// Barra de baixo (celular, no site e no app instalado): Passagens · Hotéis · Cruzeiros · Famílias · Conta.
// No computador ela não aparece: a troca fica no topo (SiteHeader).
import { Link, useLocation } from "react-router-dom";
import { BedDouble, Plane, Ship, User, Users } from "lucide-react";
import { useTemBarra } from "@/lib/app";
import { hoteisVisiveis } from "@/lib/features";

export default function BarraApp() {
  const tem = useTemBarra();
  const { pathname } = useLocation();
  if (!tem || pathname.startsWith("/redefinir-senha")) return null;
  const itens = [
    { to: "/", rotulo: "Passagens", Icone: Plane },
    ...(hoteisVisiveis() ? [{ to: "/hoteis", rotulo: "Hotéis", Icone: BedDouble }] : []),
    { to: "/cruzeiros", rotulo: "Cruzeiros", Icone: Ship },
    { to: "/familias", rotulo: "Famílias", Icone: Users },
    { to: "/conta", rotulo: "Conta", Icone: User },
  ];
  return (
    <nav aria-label="Seções do app" className="barra-app fixed inset-x-0 bottom-0 z-40 border-t bg-card">
      <div className="mx-auto grid max-w-3xl" style={{ gridTemplateColumns: `repeat(${itens.length}, minmax(0, 1fr))` }}>
        {itens.map(({ to, rotulo, Icone }) => {
          const ativo = to === "/" ? pathname === "/" : pathname.startsWith(to);
          return (
            <Link key={to} to={to} aria-current={ativo ? "page" : undefined}
              className={`flex min-h-[3.75rem] flex-col items-center justify-center gap-0.5 text-[11px] ${ativo ? "font-bold text-primary" : "font-medium text-slate-600"}`}>
              <span className={`flex h-7 w-14 items-center justify-center rounded-full ${ativo ? "bg-suave" : ""}`}><Icone className="h-[22px] w-[22px]" aria-hidden /></span>{rotulo}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
