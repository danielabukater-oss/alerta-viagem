# Alerta de Viagem fora do Lovable

| Parte | Onde fica | Quem publica |
|---|---|---|
| Código | GitHub (este repositório) | — |
| Site e app | GitHub Pages: https://danielabukater-oss.github.io/alerta-viagem/ | `.github/workflows/publicar.yml` |
| Banco, login, rotinas e funções | Supabase grátis (São Paulo) | `.github/workflows/publicar.yml` |
| Vigia | GitHub Actions, a cada 3 h | `.github/workflows/vigia.yml` |

Cada envio para a `main` testa e publica tudo. Sem o secret `SUPABASE_ACCESS_TOKEN` nada é publicado.

## Ligar pela primeira vez

1. **Supabase**: entrar em https://supabase.com/dashboard com o GitHub, plano Free. Se ele pedir para criar um projeto, pode pular:
   a publicação cria sozinha. Se criar à mão, o nome tem que ser `alerta-viagem`, região São Paulo.
2. **Token**: https://supabase.com/dashboard/account/tokens → Generate new token: Organization → Daniel, Permissions → Full access,
   90 dias. Copiar direto para o secret (nunca colar em conversa). Ao vencer, gerar outro e trocar o secret.
3. **GitHub Pages**: https://github.com/danielabukater-oss/alerta-viagem/settings/pages → Source: **GitHub Actions**.
4. **Secrets**: https://github.com/danielabukater-oss/alerta-viagem/settings/secrets/actions → New repository secret.
5. **Publicar**: https://github.com/danielabukater-oss/alerta-viagem/actions/workflows/publicar.yml → Run workflow. Se ninguém clicar, a primeira publicação
   começa sozinha em até cerca de 1 hora depois do token cadastrado.

| Secret | Onde pegar | Sem ele |
|---|---|---|
| `SUPABASE_ACCESS_TOKEN` | passo 2 | nada é publicado |
| `TRAVELPAYOUTS_TOKEN` | Travelpayouts → perfil → API token | passagens não buscam preço |
| `TRAVELPAYOUTS_MARKER` | Travelpayouts (número da conta) | links sem o código de afiliado |
| `BREVO_API_KEY` | Brevo → SMTP & API → API Keys | avisos por e-mail não saem |
| `BREVO_SMTP_LOGIN` e `BREVO_SMTP_KEY` | Brevo → SMTP & API → SMTP | outras pessoas não recebem o e-mail de cadastro e de senha |
| `ALERT_SENDER_EMAIL` | e-mail remetente validado no Brevo | nenhum e-mail sai |
| `GEMINI_API_KEY` | aistudio.google.com → Get API key | preços de cruzeiros não se atualizam |
| `SERPAPI_KEY` | serpapi.com/manage-api-key (grátis, 250 buscas/mês) | sem a reserva do Google Voos quando a Travelpayouts não tem preço |
| `BRIGHTDATA_API_KEY` | brightdata.com, sem cartão: em Web Access, criar uma API do tipo "SERP API" (limite de US$ 10/mês com suspensão já ligado) e copiar a API key (5.000/mês grátis) | hotéis sem tarifa na Xotelo tentam só a HasData |
| `APIFY_TOKEN` | console.apify.com → Settings → API & Integrations (US$ 5/mês grátis) | pula para a próxima fonte (voos); cruzeiros da Costa ficam só com o Melhores Destinos e a IA |
| `SCRAPEDO_TOKEN` | dashboard.scrape.do (1.000 créditos/mês grátis) | nada: fora de uso desde 30/12/2026 |
| `HASDATA_API_KEY` | app.hasdata.com (1.000 créditos/mês grátis) | última fonte fica desligada (voos e hotéis) |

As chaves ficam só nos Secrets do GitHub e no Supabase. O repositório é público: nunca coloque chave ou dado de usuário em arquivo.

## Dados do site antigo

Usuários, alertas, hotéis e históricos estão no banco do Lovable, que só pode ser lido quando estiver ligado (pausou por falta de
créditos em 17/12/2026). Pendente: copiar para o Supabase quando ele voltar, sem passar os dados pelo repositório.
Até lá: não apagar o projeto no Lovable. O arquivo `.env` ainda aponta para o banco antigo e só o vigia usa; apagar depois da cópia.

## Limites que importam

- Supabase grátis: 500 MB de banco e pausa após cerca de 7 dias com pouco uso. As rotinas de hora em hora e o vigia geram uso.
- O GitHub desliga workflows agendados (o vigia) em repositório público que fica 60 dias sem alterações; basta religar em Actions.
- O script do Travelpayouts (index.html) é ligado ao endereço do site: cadastrar o endereço novo no painel do Travelpayouts.
