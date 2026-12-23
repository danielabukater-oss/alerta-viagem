// Marca <html data-secao="..."> pela página aberta: a cor principal (botões, abas, links) muda com a seção:
// Passagens azul, Hotéis laranja, Cruzeiros verde-água (src/index.css). Fica no <html> para valer também nas janelas.
import { useLayoutEffect } from "react";
import { useLocation } from "react-router-dom";

export const secaoDe = (pathname: string) =>
  pathname.startsWith("/hoteis") ? "hoteis" : pathname.startsWith("/cruzeiros") ? "cruzeiros" : pathname === "/" ? "passagens" : "geral";

export default function TemaSecao() {
  const { pathname } = useLocation();
  useLayoutEffect(() => { document.documentElement.dataset.secao = secaoDe(pathname); window.scrollTo(0, 0); }, [pathname]);
  return null;
}
