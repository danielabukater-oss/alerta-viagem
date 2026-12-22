// Endereço do site publicado. No GitHub Pages o site mora numa pasta (/alerta-viagem/), por isso nada no
// código pode supor que ele fica na raiz do domínio: use estas funções.
const base = (): string => import.meta.env?.BASE_URL ?? "/";

/** Caminho dentro do site: caminho("version.json") → "/alerta-viagem/version.json". */
export const caminho = (p = ""): string => base() + p.replace(/^\/+/, "");

/** Endereço completo: endereco("redefinir-senha"). Sem argumento, a página inicial. */
export const endereco = (p = ""): string => window.location.origin + caminho(p);

/** Endereço para mostrar na tela ou no PDF, sem https:// e sem barra no fim. */
export const enderecoCurto = (): string => endereco().replace(/^https?:\/\//, "").replace(/\/$/, "");
