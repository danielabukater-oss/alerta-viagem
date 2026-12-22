# alerta-viagem

Prompt para Lovable AI — “Monitor Inteligente de Preços de Passagens com Alertas por E-mail”

Objetivo
Criar uma página web moderna, fácil e intuitiva, onde o usuário define rota (De/Para), período (datas ou intervalo flexível) e preço-alvo.
O sistema deve monitorar automaticamente os preços de passagens em fontes confiáveis e enviar e-mails quando a tarifa atingir o valor definido.

✈️ Funcionalidades Principais

Formulário Simples e Intuitivo

Campos:

Origem (IATA) e Destino (autocomplete com nomes de cidades/aeroportos);

Período: data única ou intervalo (com opção de flexibilidade ±3 ou ±7 dias);

Preço-alvo (em reais);

Preferências opcionais:

Máximo de escalas;

Bagagem despachada incluída;

Duração máxima (em minutos);

Companhia aérea específica;

Campo para E-mail (para envio dos alertas);

Frequência de monitoramento (30 min, 1h, 2h, 6h).

Design intuitivo: campos claros, textos de ajuda, ícones explicativos e feedback visual imediato (ex: “alerta criado com sucesso!”).

Painel de Alertas (fácil de usar)

Mostrar todos os alertas ativos, com:

Rota, preço-alvo, status (ativo/pausado);

Último preço encontrado;

Data e hora da próxima verificação.

Ações simples e rápidas:

Ativar/Pausar com um clique;

Editar ou excluir alertas diretamente na lista;

Exibir mini histórico de preços (gráfico pequeno com variação).

Monitoramento Automático

Verifica os preços em múltiplas APIs confiáveis, como:

Amadeus, Kiwi Tequila, Skyscanner Flights API (ou similares);

LATAM, Azul e GOL (quando houver API oficial);

Google Flights apenas via deeplink de busca, sem scraping.

Cache com Redis (TTL 2–5 minutos) para evitar excesso de requisições.

Envio de Alertas por E-mail

Enviar e-mail sempre que o menor preço encontrado ≤ preço-alvo.

Assunto do e-mail:
“💸 Alerta: GRU → MIA por R$ 3.199 (atingiu seu preço-alvo)”

Corpo do e-mail:

Informações do voo (companhia, datas, bagagem, escalas, duração);

Botão “Ver oferta” com deeplink direto para compra;

Mensagem explicativa (“preço caiu abaixo do seu limite definido”);

Aviso: “Preços sujeitos a alteração”.

Lógica de Monitoramento

Verifica alertas ativos conforme a frequência definida;

Se o preço encontrado for igual ou menor que o alvo → envia e-mail;

Cooldown automático (mínimo 6h) para evitar e-mails duplicados;

Armazena o último preço notificado e timestamp.

🧩 Arquitetura Técnica

Front-end:

Next.js (App Router) + Tailwind CSS;

Interface fácil, responsiva e intuitiva, com design limpo e botões claros;

Suporte a dark mode e acessibilidade (WCAG AA).

Back-end:

Node.js (NestJS ou Fastify);

Banco de dados PostgreSQL (Prisma ORM);

Redis para cache e filas;

BullMQ para agendamento dos alertas;

E-mail provider (SendGrid, SES, Resend, etc.).

📊 Exemplo de Estrutura de Dados

## Onde o projeto roda

- **Site**: https://danielabukater-oss.github.io/alerta-viagem/ (GitHub Pages)
- **Banco, login e funções**: Supabase
- **Publicação**: automática a cada envio para a `main`. Detalhes em [docs/MIGRACAO.md](docs/MIGRACAO.md).

## Rodar no computador

Crie um `.env.local` com `VITE_SUPABASE_URL` e `VITE_SUPABASE_PUBLISHABLE_KEY` do projeto e rode:

```sh
npm ci
npm run dev
```
