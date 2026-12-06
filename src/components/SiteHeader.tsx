import { Link, useLocation } from "react-router-dom";
import { BedDouble, Bell, LogIn, LogOut, Plane, ShieldCheck, Ship, User } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { hoteisVisiveis } from "@/lib/features";
import { isAdminEmail } from "@/lib/admin";
import InstalarApp from "@/components/InstalarApp";

type Props = { onLogin: () => void; onProfile: () => void };

/** Cabeçalho compartilhado. Abaixo dele, botões grandes para trocar entre Passagens, Hotéis
 *  (só se hoteisVisiveis()) e Cruzeiros. */
const SiteHeader = ({ onLogin, onProfile }: Props) => {
  const { user, signOut } = useAuth();
  const { pathname } = useLocation();
  const hoteis = hoteisVisiveis();
  const tab = (to: string, label: string, Icon: typeof Plane) => {
    const active = to === "/" ? pathname === "/" : pathname.startsWith(to);
    return (
      <Link
        to={to}
        aria-current={active ? "page" : undefined}
        className={`flex flex-1 items-center justify-center gap-2 rounded-md px-3 py-2 text-sm transition-colors ${active ? "bg-background font-semibold text-foreground shadow" : "text-muted-foreground hover:text-foreground"}`}
      >
        <Icon className="w-4 h-4" aria-hidden />
        <span>{label}</span>
      </Link>
    );
  };

  return (
    <>
      <header className="mx-auto w-full px-3 sm:px-4 py-3 sm:py-4 max-w-3xl flex items-center justify-between gap-2">
        <Link to="/" className="flex items-center gap-2 font-bold text-lg min-w-0">
          <Plane className="w-5 h-5 text-primary shrink-0" aria-hidden /> <span className="truncate">Alerta de Viagem</span>
        </Link>
        {user ? (
          <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
            <InstalarApp />
            <span className="hidden md:inline text-sm text-muted-foreground truncate max-w-[220px]">{user.email}</span>
            {isAdminEmail(user.email) && (
              <Button asChild variant="outline" size="sm" aria-label="Gerência">
                <Link to="/gerencia"><ShieldCheck className="w-4 h-4 sm:mr-1" aria-hidden /><span className="hidden sm:inline">Gerência</span></Link>
              </Button>
            )}
            <Button asChild variant={pathname.startsWith("/meus-alertas") ? "default" : "outline"} size="sm" aria-label="Meus alertas">
              <Link to="/meus-alertas"><Bell className="w-4 h-4 sm:mr-1" aria-hidden /><span className="hidden sm:inline">Meus alertas</span></Link>
            </Button>
            <Button variant="outline" size="sm" onClick={onProfile} aria-label="Meu perfil"><User className="w-4 h-4 sm:mr-1" aria-hidden /><span className="hidden sm:inline">Meu perfil</span></Button>
            <Button variant="outline" size="sm" onClick={signOut} aria-label="Sair"><LogOut className="w-4 h-4 sm:mr-1" aria-hidden /><span className="hidden sm:inline">Sair</span></Button>
          </div>
        ) : (
          <div className="flex items-center gap-2">
            <InstalarApp />
            <Button size="sm" onClick={onLogin}><LogIn className="w-4 h-4 mr-1" aria-hidden />Entrar</Button>
          </div>
        )}
      </header>
      <nav className="mx-auto w-full max-w-3xl px-3 sm:px-4 pb-3" aria-label="Trocar de seção">
        <div className="flex gap-1 rounded-lg bg-muted p-1">
          {tab("/", "Passagens", Plane)}
          {hoteis && tab("/hoteis", "Hotéis", BedDouble)}
          {tab("/cruzeiros", "Cruzeiros", Ship)}
        </div>
      </nav>
    </>
  );
};

export default SiteHeader;
