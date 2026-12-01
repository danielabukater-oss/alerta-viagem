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

This project was built with [Lovable](https://lovable.dev).

**Live app**: https://alerta-viagem.lovable.app

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/ec694bf1-2dc1-432f-b322-32584ca27182).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
