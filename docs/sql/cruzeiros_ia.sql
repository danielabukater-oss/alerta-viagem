-- IA dos cruzeiros (função atualizar-cruzeiros). Idempotente.
-- SUBSTITUÍDO em 22/12/2026 por supabase/migrations/20261222101000_rotinas_permissoes.sql. Só histórico.
-- 1) Limites pequenos e contador do mês (a função zera o contador quando o mês vira).
insert into public.app_settings (key, value, updated_at)
values ('ia_cruzeiros', '{"mes":"","gemini":0,"lovable":0,"limite_gemini":20,"limite_lovable":4,"max_paginas":3,"modelo_gemini":"gemini-flash-lite-latest","modelo_lovable":"google/gemini-2.5-flash","ultima":null,"resumo":null}'::jsonb, now())
on conflict (key) do nothing;

-- Para mudar um limite (ex.: Gemini 10 por mês):
-- update public.app_settings set value = jsonb_set(value, '{limite_gemini}', '10') where key = 'ia_cruzeiros';

-- 2) Rotina semanal (segunda 06:47 em São Paulo = 09:47 UTC), DEPOIS de publicar a função.
-- Usa o mesmo cabeçalho do cron 'check-cruise-alerts-daily'. Antes do horário do cron diário que compara os alvos (11:41 UTC).
select cron.unschedule('atualizar-cruzeiros-semanal') where exists (select 1 from cron.job where jobname = 'atualizar-cruzeiros-semanal');
select cron.schedule('atualizar-cruzeiros-semanal', '47 9 * * 1', replace(
  (select command from cron.job where jobname = 'check-cruise-alerts-daily'),
  '/functions/v1/check-cruise-alerts', '/functions/v1/atualizar-cruzeiros'));
