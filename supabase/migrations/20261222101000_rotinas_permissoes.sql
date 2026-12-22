-- Rotinas automáticas (pg_cron) e permissões finais.

-- IA dos cruzeiros: só o Gemini grátis (chave própria), com limite mensal pequeno.
insert into public.app_settings (key, value)
values ('ia_cruzeiros', '{"mes":"","gemini":0,"limite_gemini":20,"max_paginas":3,"modelo_gemini":"gemini-flash-lite-latest","ultima":null,"resumo":null}'::jsonb)
on conflict (key) do nothing;

-- Chama uma função do servidor com o segredo das rotinas. O endereço ('url_funcoes') é gravado pela
-- publicação do GitHub (.github/workflows/publicar.yml), para esta migration servir em qualquer projeto.
create or replace function public.chamar_funcao(p_nome text) returns bigint
language plpgsql security definer set search_path = '' as $$
declare base text; seg text;
begin
  select valor into base from public.segredos_internos where chave = 'url_funcoes';
  select valor into seg from public.segredos_internos where chave = 'cron';
  if base is null then raise exception 'url_funcoes ainda não configurada'; end if;
  return net.http_post(
    url := base || '/' || p_nome,
    body := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', seg),
    timeout_milliseconds := 60000);
end $$;

-- Alertas cujo período de monitoramento acabou.
create or replace function public.pausar_alertas_encerrados() returns void
language plpgsql security definer set search_path = '' as $$
declare hoje date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  update public.flight_alerts set status = 'paused' where status = 'active' and monitor_until < hoje;
  update public.hotel_alerts set status = 'paused' where status = 'active' and monitor_until < hoje;
  update public.cruise_alerts set status = 'pausado' where status = 'ativo' and monitor_until < hoje;
end $$;

-- Horários em UTC (São Paulo = UTC-3). cron.schedule com o mesmo nome atualiza a rotina.
select cron.schedule('check-flight-prices-hourly', '0 * * * *', $q$select public.chamar_funcao('check-flight-prices')$q$);
select cron.schedule('check-hotel-prices-hourly', '15 * * * *', $q$select public.chamar_funcao('check-hotel-prices')$q$);
select cron.schedule('check-cruise-alerts-daily', '41 11 * * *', $q$select public.chamar_funcao('check-cruise-alerts')$q$);
select cron.schedule('atualizar-cruzeiros-semanal', '47 9 * * 1', $q$select public.chamar_funcao('atualizar-cruzeiros')$q$);
select cron.schedule('pausar-alertas-encerrados', '7 6 * * *', 'select public.pausar_alertas_encerrados()');

-- ---------- Permissões ----------
-- Projetos novos do Supabase podem não liberar tabelas novas sozinhos: aqui fica tudo explícito.
-- RLS continua valendo por cima; tabela que não aparece para anon/authenticated é só do servidor.
grant usage on schema public to anon, authenticated, service_role;
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;

grant select on public.app_settings, public.cruise_ships, public.cruise_sailings, public.cruise_prices to anon, authenticated;
grant select, insert, update, delete on public.profiles, public.flight_alerts, public.hotels, public.hotel_alerts,
  public.hotel_saved_offers, public.cruise_alerts to authenticated;
grant select on public.flight_price_history, public.hotel_price_history, public.cruise_alert_history to authenticated;

revoke all on function public.chamar_funcao(text), public.pausar_alertas_encerrados(),
  public.update_updated_at_column() from public, anon, authenticated;
