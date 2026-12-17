// Barra de baixo do APP INSTALADO (tela cheia, Android e iPhone), como nos apps de celular:
// Passagens · Hotéis · Cruzeiros · Meus alertas. No navegador (site) ela não aparece e nada muda.
// Também volta ao topo ao trocar de tela (no app não há barra do navegador para isso).
import { useEffect } from "react";
import { Link, useLocation } from "react-router-dom";
import { BedDouble, Bell, Plane, Ship } from "lucide-react";
import { useModoApp } from "@/lib/app";
import { hoteisVisiveis } from "@/lib/features";

export default function BarraApp() {
  const modoApp = useModoApp();
  const { pathname } = useLocation();
  useEffect(() => { if (modoApp) window.scrollTo(0, 0); }, [pathname, modoApp]);
  if (!modoApp) return null;

  const itens = [
    // Cada seção com a sua cor quando ativa (azul, âmbar, verde-água), como nas telas da nova estrutura.
    { to: "/", rotulo: "Passagens", Icone: Plane, cor: "text-blue-700", fundo: "bg-blue-600/10" },
    ...(hoteisVisiveis() ? [{ to: "/hoteis", rotulo: "Hotéis", Icone: BedDouble, cor: "text-amber-700", fundo: "bg-amber-600/10" }] : []),
    { to: "/cruzeiros", rotulo: "Cruzeiros", Icone: Ship, cor: "text-teal-700", fundo: "bg-teal-600/10" },
    { to: "/meus-alertas", rotulo: "Meus alertas", Icone: Bell, cor: "text-primary", fundo: "bg-primary/10" },
  ];
  return (
    <nav aria-label="Seções do app" className="barra-app fixed inset-x-0 bottom-0 z-40 border-t bg-background/95 backdrop-blur">
      <div className="mx-auto grid max-w-3xl" style={{ gridTemplateColumns: `repeat(${itens.length}, minmax(0, 1fr))` }}>
        {itens.map(({ to, rotulo, Icone, cor, fundo }) => {
          const ativo = to === "/" ? pathname === "/" : pathname.startsWith(to);
          return (
            <Link key={to} to={to} aria-current={ativo ? "page" : undefined}
              className={`flex flex-col items-center gap-0.5 py-2 text-[11px] font-medium ${ativo ? `${cor} font-semibold` : "text-muted-foreground"}`}>
              <span className={`flex h-7 w-12 items-center justify-center rounded-full ${ativo ? fundo : ""}`}><Icone className="h-5 w-5" aria-hidden /></span>
              {rotulo}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
