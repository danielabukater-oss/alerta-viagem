import { Link, useLocation } from "react-router-dom";
import { BedDouble, LogIn, LogOut, Plane, User } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { hoteisVisiveis } from "@/lib/features";

type Props = { onLogin: () => void; onProfile: () => void };

/** Cabeçalho compartilhado (Passagens | Hotéis). A aba Hotéis só aparece se hoteisVisiveis(). */
// Sem a aba Hotéis, o visual é idêntico ao cabeçalho original das passagens.
const SiteHeader = ({ onLogin, onProfile }: Props) => {
  const { user, signOut } = useAuth();
  const { pathname } = useLocation();
  const hoteis = hoteisVisiveis();
  const tab = (to: string, label: string, Icon: typeof Plane) => {
    const active = to === "/" ? pathname === "/" : pathname.startsWith(to);
    return (
      <Link
        to={to}
        aria-label={label}
        aria-current={active ? "page" : undefined}
        className={`flex items-center gap-1 rounded-md px-2 py-1 text-sm ${active ? "bg-muted font-semibold" : "text-muted-foreground hover:bg-muted"}`}
      >
        <Icon className="w-4 h-4" aria-hidden />
        <span className="hidden sm:inline">{label}</span>
      </Link>
    );
  };

  return (
    <header className="mx-auto w-full px-3 sm:px-4 py-3 sm:py-4 max-w-3xl flex items-center justify-between gap-2">
      <div className="flex items-center gap-2 min-w-0">
        <Link to="/" className="flex items-center gap-2 font-bold text-lg shrink-0">
          <Plane className="w-5 h-5 text-primary" aria-hidden /> <span className={hoteis ? "hidden sm:inline" : ""}>Alerta de Viagem</span>
        </Link>
        {hoteis && (
          <nav className="flex items-center gap-1" aria-label="Seções">
            {tab("/", "Passagens", Plane)}
            {tab("/hoteis", "Hotéis", BedDouble)}
          </nav>
        )}
      </div>
      {user ? (
        <div className="flex items-center gap-2 min-w-0">
          <span className={`hidden ${hoteis ? "md:inline" : "sm:inline"} text-sm text-muted-foreground truncate max-w-[220px]`}>{user.email}</span>
          <Button variant="outline" size="sm" onClick={onProfile} aria-label="Meu perfil"><User className="w-4 h-4 sm:mr-1" aria-hidden /><span className="hidden sm:inline">Meu perfil</span></Button>
          <Button variant="outline" size="sm" onClick={signOut} aria-label="Sair"><LogOut className={hoteis ? "w-4 h-4 sm:mr-1" : "w-4 h-4 mr-1"} aria-hidden /><span className={hoteis ? "hidden sm:inline" : ""}>Sair</span></Button>
        </div>
      ) : (
        <Button size="sm" onClick={onLogin}><LogIn className="w-4 h-4 mr-1" aria-hidden />Entrar</Button>
      )}
    </header>
  );
};

export default SiteHeader;
