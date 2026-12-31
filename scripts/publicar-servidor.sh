#!/usr/bin/env bash
# Publica a parte de servidor (banco, funções, login) no Supabase. Roda no GitHub Actions
# (.github/workflows/publicar.yml) e pode rodar quantas vezes quiser: só aplica o que falta.
# Precisa de SUPABASE_ACCESS_TOKEN; as outras chaves são opcionais (o que faltar vira aviso).
set -euo pipefail

NOME="alerta-viagem"
REGIAO="sa-east-1" # São Paulo
API="https://api.supabase.com/v1"
SITE_URL="${SITE_URL:?}"
SB="npx --yes supabase@3.7.0"

api() { # api MÉTODO CAMINHO [arquivo com o corpo]; o token vai por arquivo, não pela linha de comando
  curl -sS --fail-with-body --retry 3 --max-time 90 -X "$1" "$API$2" -H @"$CABECALHO" \
    -H "Content-Type: application/json" ${3:+--data-binary @"$3"}
}
erro() { echo "::error::$1"; exit 1; }
aviso() { echo "::warning::$1"; }

TMP=$(mktemp -d); chmod 700 "$TMP"; trap 'rm -rf "$TMP"' EXIT
# Espaço, quebra de linha ou aspas coladas junto com o token: tira. O formato é conferido sem mostrar nada dele.
LIMPO=$(printf '%s' "$SUPABASE_ACCESS_TOKEN" | tr -d '[:space:]"'"'")
[ -z "$LIMPO" ] || [ "$LIMPO" = "$SUPABASE_ACCESS_TOKEN" ] || echo "::add-mask::$LIMPO"
export SUPABASE_ACCESS_TOKEN="$LIMPO"
[[ "$LIMPO" =~ ^sbp_[A-Za-z0-9_]{30,}$ ]] || aviso "SUPABASE_ACCESS_TOKEN não parece um token de conta (começa com sbp_). Chaves do projeto (sb_secret_, sb_publishable_, eyJ) não servem aqui."
CABECALHO="$TMP/cab"; printf 'Authorization: Bearer %s' "$SUPABASE_ACCESS_TOKEN" > "$CABECALHO"

echo "== 1. Projeto"
api GET /projects > "$TMP/projetos" || erro "O Supabase recusou o token (secret NOVO_TOKEN). Gere outro em supabase.com/dashboard/account/tokens."
REF=$(jq -r --arg n "$NOME" '[.[] | select((.name | ascii_downcase) == $n)] | if length > 1 then "VARIOS" else (.[0].ref // .[0].id // "") end' "$TMP/projetos")
[ "$REF" != "VARIOS" ] || erro "Há mais de um projeto chamado $NOME no Supabase. Renomeie ou apague o que não usa."
if [ -z "$REF" ]; then
  api GET /organizations > "$TMP/orgs" || erro "O SUPABASE_ACCESS_TOKEN não enxerga o projeto $NOME. Gere outro com acesso (Full access) ao projeto $NOME."
  [ "$(jq length "$TMP/orgs")" = "1" ] || erro "Crie à mão, no Supabase, um projeto chamado $NOME (região São Paulo) e rode de novo: não dá para escolher a organização sozinho."
  ORG=$(jq -r '.[0].slug // .[0].id' "$TMP/orgs")
  SENHA=$(openssl rand -hex 24); echo "::add-mask::$SENHA" # não fica guardada: dá para trocar no painel do Supabase
  echo "Criando o projeto $NOME em São Paulo…"
  $SB projects create "$NOME" --org-id "$ORG" --db-password "$SENHA" --region "$REGIAO" --yes > /dev/null
  api GET /projects > "$TMP/projetos"
  REF=$(jq -r --arg n "$NOME" '[.[] | select((.name | ascii_downcase) == $n)][0] | .ref // .id // ""' "$TMP/projetos")
fi
[[ "$REF" =~ ^[a-z]{20}$ ]] || erro "Não encontrei o código do projeto no Supabase."
for i in $(seq 1 40); do
  ST=$(api GET "/projects/$REF" | jq -r .status)
  [ "$ST" = "ACTIVE_HEALTHY" ] && break
  case "$ST" in INACTIVE|PAUSING|PAUSED) erro "O projeto está pausado. Abra supabase.com/dashboard/project/$REF e clique em Restore/Resume.";; esac
  echo "Projeto: $ST (aguardando)"; sleep 15
done
[ "$ST" = "ACTIVE_HEALTHY" ] || erro "O projeto ainda não ficou pronto ($ST). Rode de novo em alguns minutos."
URL="https://$REF.supabase.co"

echo "== 2. Banco"
$SB db push --remote="$REF" --include-all --yes
$SB db query --remote="$REF" --yes "insert into public.segredos_internos (chave, valor) values ('url_funcoes', '$URL/functions/v1') on conflict (chave) do update set valor = excluded.valor" > /dev/null

echo "== 3. Chaves das funções"
# Espaço, quebra de linha ou aspas coladas junto com a chave: tira.
for V in TRAVELPAYOUTS_TOKEN TRAVELPAYOUTS_MARKER BREVO_API_KEY BREVO_SMTP_LOGIN BREVO_SMTP_KEY ALERT_SENDER_EMAIL GEMINI_API_KEY SERPAPI_KEY BRIGHTDATA_API_KEY BRIGHTDATA_ZONE APIFY_TOKEN SCRAPEDO_TOKEN HASDATA_API_KEY; do
  if [ -n "${!V:-}" ]; then
    LIMPA=$(printf '%s' "${!V}" | tr -d '[:space:]"'"'")
    [ -z "$LIMPA" ] || [ "$LIMPA" = "${!V}" ] || echo "::add-mask::$LIMPA"
    export "$V=$LIMPA"
  fi
done
# Confere cada chave no serviço dela (só o código da resposta; nada da chave aparece aqui).
confere() { # confere NOME CABEÇALHO ENDEREÇO DICA
  [ -n "${!1:-}" ] || return 0
  local c; printf '%s: %s' "$2" "${!1}" > "$TMP/chave"
  c=$(curl -s -o "$TMP/resposta" -w '%{http_code}' --max-time 30 --retry 2 -H @"$TMP/chave" "$3" || true); rm -f "$TMP/chave"
  case "$c" in 200) echo "$1: aceita.";; 400|401|403) aviso "$1 foi recusada pelo serviço ($c). $4";; *) aviso "$1: não deu para conferir agora ($c).";; esac
}
confere TRAVELPAYOUTS_TOKEN X-Access-Token "https://api.travelpayouts.com/aviasales/v3/prices_for_dates?origin=SAO&destination=RIO&currency=brl&limit=1" "Copie de novo o API token no perfil do Travelpayouts (não é o marker nem a senha)."
confere GEMINI_API_KEY x-goog-api-key "https://generativelanguage.googleapis.com/v1beta/models?pageSize=1" "Gere outra em aistudio.google.com/apikey."
confere BREVO_API_KEY api-key "https://api.brevo.com/v3/senders" "Gere outra em Brevo, SMTP e API, aba API Keys (começa com xkeysib)."
# SerpApi só aceita a chave no endereço: vai por arquivo, sem aparecer na linha de comando. Esta consulta não gasta busca.
if [ -n "${SERPAPI_KEY:-}" ]; then
  printf '%s' "$SERPAPI_KEY" > "$TMP/chave"
  C=$(curl -s -G -o "$TMP/serp" -w '%{http_code}' --max-time 30 --retry 2 --data-urlencode "api_key@$TMP/chave" https://serpapi.com/account.json || true); rm -f "$TMP/chave"
  case "$C" in
    200) echo "SERPAPI_KEY: aceita. Restam $(jq -r '.total_searches_left // "?"' "$TMP/serp") buscas neste mês."
      # Chave errada bloqueia a reserva até o mês seguinte; com uma chave aceita, libera.
      $SB db query --remote="$REF" --yes "update public.api_usage set blocked_until = null, block_reason = null where provider = 'serpapi' and block_reason = 'unauthorized'" > /dev/null;;
    401|403) aviso "SERPAPI_KEY foi recusada ($C). Copie de novo em serpapi.com/manage-api-key.";;
    *) aviso "SERPAPI_KEY: não deu para conferir agora ($C).";;
  esac; rm -f "$TMP/serp"
fi
# Fontes extras de passagens (opcionais). Chave recusada para a fonte por 1 dia: a cada publicação, libera para tentar com a chave nova.
$SB db query --remote="$REF" --yes "update public.api_usage set blocked_until = null, block_reason = null where provider in ('brightdata','brightdata_hotel','brightdata_ia','apify','scrapedo','hasdata','hasdata_hotel') and block_reason = 'unauthorized'" > /dev/null
confere_bearer() { # confere_bearer NOME ENDEREÇO DICA (não gasta busca)
  [ -n "${!1:-}" ] || return 0
  local c; printf 'Authorization: Bearer %s' "${!1}" > "$TMP/chave"
  c=$(curl -s -o "$TMP/fonte" -w '%{http_code}' --max-time 30 --retry 2 -H @"$TMP/chave" "$2" || true); rm -f "$TMP/chave"
  case "$c" in 200) echo "$1: aceita.";; 401|403) aviso "$1 foi recusada ($c). $3";; *) aviso "$1: não deu para conferir agora ($c).";; esac
}
confere_bearer APIFY_TOKEN "https://api.apify.com/v2/users/me" "Copie de novo em console.apify.com, Settings, API and Integrations."
confere_bearer BRIGHTDATA_API_KEY "https://api.brightdata.com/zone/get_active_zones" "Gere outra em brightdata.com/cp/setting/users."
if [ -n "${BRIGHTDATA_API_KEY:-}" ] && [ -z "${BRIGHTDATA_ZONE:-}" ]; then
  # Descobre sozinho o nome da zona SERP criada na conta.
  BRIGHTDATA_ZONE=$(jq -r '[.[]? | select((.type // "") | test("serp"))][0].name // ""' "$TMP/fonte" 2>/dev/null || true); export BRIGHTDATA_ZONE
  [ -n "$BRIGHTDATA_ZONE" ] || aviso "Bright Data: não achei uma zona SERP API na conta. Crie uma em brightdata.com/cp/web_access (tipo SERP API; Proxies e Unlocker pedem cartão)."
fi
rm -f "$TMP/fonte"
# Entra no SMTP do Brevo e sai, sem enviar nada: chave errada aqui deixaria todo mundo sem o e-mail de cadastro.
if [ -n "${BREVO_SMTP_LOGIN:-}" ] && [ -n "${BREVO_SMTP_KEY:-}" ]; then
  printf 'user = "%s:%s"\n' "$BREVO_SMTP_LOGIN" "$BREVO_SMTP_KEY" > "$TMP/smtp"
  C=0; curl -s -o /dev/null --max-time 40 --retry 2 --ssl-reqd -K "$TMP/smtp" -X NOOP smtp://smtp-relay.brevo.com:587 || C=$?; rm -f "$TMP/smtp"
  case "$C" in
    0) echo "BREVO_SMTP: login e chave aceitos.";;
    67) aviso "O Brevo recusou BREVO_SMTP_LOGIN ou BREVO_SMTP_KEY: os e-mails de cadastro não saem. Confira o Login e gere outra chave SMTP em app.brevo.com/settings/keys/smtp.";;
    *) aviso "BREVO_SMTP: não deu para conferir agora (curl $C).";;
  esac
fi
# Chave certa também dá 401 quando o Brevo bloqueia endereços (IP) desconhecidos; os do servidor mudam sempre.
if [ -n "${BREVO_API_KEY:-}" ] && grep -qi "ip address" "$TMP/resposta" 2>/dev/null; then
  aviso "A chave do Brevo parece certa, mas o Brevo está bloqueando IPs desconhecidos: desligue o bloqueio para chaves de API em app.brevo.com/security/authorised_ips."; elif [ -n "${BREVO_API_KEY:-}" ]; then
  echo "Brevo respondeu: $(jq -r '.code // "ok"' "$TMP/resposta" 2>/dev/null | head -c 60)"; fi
if [ -n "${BREVO_API_KEY:-}" ] && jq -e .senders "$TMP/resposta" > /dev/null 2>&1; then
  echo "Brevo: $(jq '[.senders[] | select(.active)] | length' "$TMP/resposta") remetente(s) validado(s)."
  if [ -n "${ALERT_SENDER_EMAIL:-}" ] && ! jq -e '[.senders[] | select(.active) | .email | ascii_downcase] | index(env.ALERT_SENDER_EMAIL | ascii_downcase)' "$TMP/resposta" > /dev/null; then
    aviso "ALERT_SENDER_EMAIL não é um remetente validado no Brevo: os e-mails não saem."; fi
fi
rm -f "$TMP/resposta"
printf 'SITE_URL="%s"\n' "$SITE_URL" > "$TMP/env"
for V in TRAVELPAYOUTS_TOKEN TRAVELPAYOUTS_MARKER BREVO_API_KEY ALERT_SENDER_EMAIL GEMINI_API_KEY SERPAPI_KEY BRIGHTDATA_API_KEY BRIGHTDATA_ZONE APIFY_TOKEN SCRAPEDO_TOKEN HASDATA_API_KEY; do
  if [ -n "${!V:-}" ]; then printf '%s="%s"\n' "$V" "${!V}" >> "$TMP/env"; else
    case "$V" in
      TRAVELPAYOUTS_TOKEN) aviso "Falta TRAVELPAYOUTS_TOKEN: a busca de passagens não funciona sem ele.";;
      BREVO_API_KEY|ALERT_SENDER_EMAIL) aviso "Falta $V: os avisos por e-mail não saem sem ele.";;
      GEMINI_API_KEY) aviso "Falta GEMINI_API_KEY: os preços de cruzeiros não se atualizam sozinhos.";;
    esac
  fi
done
$SB secrets set --remote="$REF" --env-file "$TMP/env" --yes > /dev/null

echo "== 4. Funções"
$SB functions deploy --remote="$REF" --use-api --yes

echo "== 5. Login"
# Confirmação de e-mail sempre ligada: é ela que garante que só o dono do e-mail entra na /gerencia.
jq -n --arg s "$SITE_URL" '{site_url: ($s + "/"), uri_allow_list: ($s + "/**"), mailer_autoconfirm: false}' > "$TMP/auth"
if [ -n "${BREVO_SMTP_LOGIN:-}" ] && [ -n "${BREVO_SMTP_KEY:-}" ] && [ -n "${ALERT_SENDER_EMAIL:-}" ]; then
  modelo() { printf '<h2>Alerta de Viagem</h2><p>%s</p><p><a href="{{ .ConfirmationURL }}">%s</a></p><p>Se não foi você, ignore este e-mail.</p>' "$1" "$2"; }
  # env.*: a chave não aparece na linha de comando
  jq --arg c "$(modelo 'Confirme seu e-mail para criar a conta.' 'Confirmar meu e-mail')" \
     --arg r "$(modelo 'Você pediu para criar uma senha nova.' 'Criar senha nova')" \
     --arg m "$(modelo 'Use o link abaixo para entrar sem senha.' 'Entrar')" \
     '. + {smtp_host: "smtp-relay.brevo.com", smtp_port: "587", smtp_user: env.BREVO_SMTP_LOGIN, smtp_pass: env.BREVO_SMTP_KEY,
       smtp_admin_email: env.ALERT_SENDER_EMAIL, smtp_sender_name: "Alerta de Viagem", rate_limit_email_sent: 30,
       mailer_subjects_confirmation: "Alerta de Viagem: confirme seu e-mail", mailer_templates_confirmation_content: $c,
       mailer_subjects_recovery: "Alerta de Viagem: nova senha", mailer_templates_recovery_content: $r,
       mailer_subjects_magic_link: "Alerta de Viagem: link para entrar", mailer_templates_magic_link_content: $m}' "$TMP/auth" > "$TMP/auth2"
  mv "$TMP/auth2" "$TMP/auth"
else
  aviso "Faltam BREVO_SMTP_LOGIN, BREVO_SMTP_KEY ou ALERT_SENDER_EMAIL: o Supabase só manda e-mail de login para o dono do projeto, e outras pessoas não conseguem se cadastrar."
fi
api PATCH "/projects/$REF/config/auth" "$TMP/auth" > /dev/null || erro "O Supabase recusou a configuração do login."

echo "== 6. Conferência"
api GET "/projects/$REF/api-keys" > "$TMP/chaves"
CHAVE=$(jq -r '([.[] | select(.type == "publishable")][0] // [.[] | select(.name == "anon")][0]).api_key // ""' "$TMP/chaves")
# Só pode ir para o site a chave pública: nova (sb_publishable_) ou antiga com papel "anon".
papel() { local p; p=$(cut -d. -f2 <<< "$1" | tr '_-' '/+'); while [ $(( ${#p} % 4 )) -ne 0 ]; do p="$p="; done; base64 -d <<< "$p" 2>/dev/null | jq -r .role 2>/dev/null || true; }
if [[ "$CHAVE" != sb_publishable_* ]] && [ "$(papel "$CHAVE")" != "anon" ]; then erro "Não encontrei a chave pública do projeto."; fi
C=$(curl -s -o /dev/null -w '%{http_code}' --max-time 30 --retry 3 -H "apikey: $CHAVE" "$URL/rest/v1/cruise_ships?select=id&limit=1")
[ "$C" = "200" ] || erro "O banco respondeu $C na conferência."
C=$(curl -s -o /dev/null -w '%{http_code}' --max-time 30 --retry 3 -H "apikey: $CHAVE" "$URL/rest/v1/flight_alerts?select=id&limit=1")
[ "$C" != "200" ] || erro "Visitante sem login conseguiu ler a tabela de alertas: publicação interrompida."
for F in check-flight-prices check-hotel-prices check-cruise-alerts atualizar-cruzeiros; do
  C=$(curl -s -o /dev/null -w '%{http_code}' --max-time 30 -X POST -H "Content-Type: application/json" -d '{}' "$URL/functions/v1/$F")
  # 403 = no ar e protegida. check-flight-prices responde 200 com aviso quando falta o TRAVELPAYOUTS_TOKEN.
  if [ "$C" != "403" ] && ! { [ "$F" = check-flight-prices ] && [ -z "${TRAVELPAYOUTS_TOKEN:-}" ] && [ "$C" = 200 ]; }; then
    erro "A função $F respondeu $C (esperado 403)."; fi
done
# Preços de cruzeiros logo após publicar (não grava preço repetido).
$SB db query --remote="$REF" --yes "select public.chamar_funcao('atualizar-cruzeiros')" > /dev/null || aviso "Não deu para atualizar os preços de cruzeiros agora; a rotina diária tenta de novo."
echo "url=$URL" >> "$GITHUB_OUTPUT"
echo "chave=$CHAVE" >> "$GITHUB_OUTPUT"
echo "Servidor pronto: $URL"
