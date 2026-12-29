import { Link, useLocation } from "react-router-dom";
import { BedDouble, Bell, LogIn, LogOut, Plane, ShieldCheck, Ship, User, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { hoteisVisiveis } from "@/lib/features";
import { isAdminEmail } from "@/lib/admin";

type Props = { onLogin: () => void };

const PAGINAS = [
  { to: "/hoteis", titulo: "Hotéis", Icone: BedDouble },
  { to: "/cruzeiros", titulo: "Cruzeiros", Icone: Ship },
  { to: "/meus-alertas", titulo: "Meus alertas", Icone: Bell },
  { to: "/familias", titulo: "Famílias", Icone: Users },
  { to: "/conta", titulo: "Conta", Icone: User },
  { to: "/gerencia", titulo: "Gerência", Icone: ShieldCheck },
];
const quadrado = "relative flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border bg-card text-slate-700";

/** Topo da nova estrutura: ícone da seção + "Alerta de Viagem" + nome da seção, e o sino (todas as viagens juntas).
 *  No celular a troca de seção e a Conta ficam na barra de baixo (BarraApp); no computador, aqui. */
const SiteHeader = ({ onLogin }: Props) => {
  const { user, signOut } = useAuth();
  const { pathname } = useLocation();
  const hoteis = hoteisVisiveis();
  const pagina = PAGINAS.find((p) => pathname.startsWith(p.to)) ?? { to: "/", titulo: "Passagens", Icone: Plane };
  const tab = (to: string, label: string, Icon: typeof Plane) => {
    const active = to === "/" ? pathname === "/" : pathname.startsWith(to);
    return (
      <Link to={to} aria-current={active ? "page" : undefined}
        className={`flex flex-1 items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm transition-colors ${active ? "bg-primary font-semibold text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}>
        <Icon className="h-4 w-4" aria-hidden /><span>{label}</span>
      </Link>
    );
  };

  return (
    <>
      <header className="app-topo mx-auto flex w-full max-w-3xl items-center justify-between gap-2 px-4 pb-2 pt-4">
        <div className="flex min-w-0 items-center gap-2.5">
          <Link to={pagina.to} aria-label={pagina.titulo} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-primary text-primary-foreground shadow-sm"><pagina.Icone className="h-5 w-5" aria-hidden /></Link>
          <div className="min-w-0">
            <p className="text-[11px] font-semibold leading-tight text-slate-600">Alerta de Viagem</p>
            <h1 className="truncate text-xl font-extrabold leading-tight">{pagina.titulo}</h1>
          </div>
        </div>
        {user ? (
          <div className="flex items-center gap-2">
            {isAdminEmail(user.email) && <Link to="/gerencia" aria-label="Gerência" className={quadrado}><ShieldCheck className="h-5 w-5" aria-hidden /></Link>}
            <Link to="/meus-alertas" aria-label="Meus alertas: todas as seções juntas" className={quadrado}><Bell className="h-5 w-5" aria-hidden /></Link>
            <Link to="/familias" aria-label="Famílias" className={`${quadrado} app-esconder`}><Users className="h-5 w-5" aria-hidden /></Link>
            <Link to="/conta" aria-label="Conta" className={`${quadrado} app-esconder`}><User className="h-5 w-5" aria-hidden /></Link>
            <button type="button" onClick={signOut} aria-label="Sair" className={`${quadrado} app-esconder`}><LogOut className="h-5 w-5" aria-hidden /></button>
          </div>
        ) : (
          <div className="flex items-center gap-2">
            <Link to="/familias" aria-label="Famílias" className={`${quadrado} app-esconder`}><Users className="h-5 w-5" aria-hidden /></Link>
            <Link to="/conta" aria-label="Conta e ajuda" className={`${quadrado} app-esconder`}><User className="h-5 w-5" aria-hidden /></Link>
            <Button onClick={onLogin}><LogIn className="mr-1 h-4 w-4" aria-hidden />Entrar</Button>
          </div>
        )}
      </header>
      <nav className="app-esconder mx-auto w-full max-w-3xl px-4 pb-3 pt-1" aria-label="Trocar de seção">
        <div className="flex gap-1 rounded-xl border bg-card p-1">
          {tab("/", "Passagens", Plane)}
          {hoteis && tab("/hoteis", "Hotéis", BedDouble)}
          {tab("/cruzeiros", "Cruzeiros", Ship)}
        </div>
      </nav>
    </>
  );
};

export default SiteHeader;
