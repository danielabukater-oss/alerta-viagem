-- Vigia do site (Daniel, 17/12/2026): confere sozinho, a cada hora, se as rotinas automáticas estão
-- funcionando e avisa o Daniel no WhatsApp (CallMeBot do próprio perfil dele) quando algo para.
-- Custo zero: roda dentro do banco (pg_cron + pg_net), sem função de servidor nova e sem créditos do Lovable.
--
-- O que confere:
--   1. Passagens / Hotéis / Cruzeiros: há alertas ativos e nenhum foi verificado há muito tempo?
--   2. Rotinas do pg_cron: alguma falhou nas 2 últimas execuções? Alguma está desligada?
--   3. Chamadas às funções do servidor: muitos erros 5xx nas últimas 2 horas?
--   4. Erros do app (app_erros) e logins perdidos nas últimas 24 h (só informativo).
--
-- Resultado fica em app_settings 'saude' (sem dados pessoais: só textos dos problemas), lido pela
-- /gerencia e pelo vigia externo do GitHub (.github/workflows/vigia.yml), que também avisa quando o
-- BANCO INTEIRO para (ex.: Lovable Cloud pausado) — caso em que este vigia interno não consegue rodar.
--
-- Regras de aviso (para não encher o WhatsApp):
--   - só avisa quando o MESMO problema aparece em 2 conferências seguidas (evita alarme por 1 atraso);
--   - repete no máximo a cada 12 h enquanto o problema continuar;
--   - avisa uma vez quando tudo volta ao normal.
-- Idempotente: pode rodar de novo.

create or replace function public.vigia_saude()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  problemas text[] := '{}';
  info text[] := '{}';
  n int; ult timestamptz; horas numeric;
  r record;
  ant jsonb; assinatura text; pendente boolean; avisar boolean := false; voltou boolean := false;
  fone text; chave text; texto text;
begin
  -- 1. Verificações de preço atrasadas
  select count(*), max(last_checked_at) into n, ult from public.flight_alerts where status = 'active';
  if n > 0 and (ult is null or ult < now() - interval '6 hours') then
    horas := round(extract(epoch from (now() - coalesce(ult, now() - interval '999 hours'))) / 3600);
    problemas := problemas || format('Passagens: %s alertas ativos sem verificação há %s h', n, horas);
  end if;

  begin
    select count(*), max(last_checked_at) into n, ult from public.hotel_alerts where status = 'active';
    if n > 0 and (ult is null or ult < now() - interval '6 hours') then
      horas := round(extract(epoch from (now() - coalesce(ult, now() - interval '999 hours'))) / 3600);
      problemas := problemas || format('Hotéis: %s alertas ativos sem verificação há %s h', n, horas);
    end if;
  exception when undefined_table or undefined_column then null; end;

  begin
    select count(*), max(last_checked_at) into n, ult from public.cruise_alerts where status = 'ativo';
    if n > 0 and (ult is null or ult < now() - interval '30 hours') then
      horas := round(extract(epoch from (now() - coalesce(ult, now() - interval '999 hours'))) / 3600);
      problemas := problemas || format('Cruzeiros: %s alertas ativos sem verificação há %s h', n, horas);
    end if;
  exception when undefined_table or undefined_column then null; end;

  -- 2. Rotinas do pg_cron: desligadas ou com as 2 últimas execuções em falha
  for r in
    select j.jobname, j.active,
      (select array_agg(d.status order by d.start_time desc) from (
         select status, start_time from cron.job_run_details x where x.jobid = j.jobid order by start_time desc limit 2) d) as ult2
    from cron.job j where j.jobname <> 'vigia-saude'
  loop
    if not r.active then
      problemas := problemas || format('Rotina "%s" está desligada', r.jobname);
    elsif r.ult2 is not null and array_length(r.ult2, 1) = 2 and r.ult2[1] = 'failed' and r.ult2[2] = 'failed' then
      problemas := problemas || format('Rotina "%s" falhou nas 2 últimas execuções', r.jobname);
    end if;
  end loop;

  -- 3. Funções do servidor respondendo com erro (5xx). Timeouts de 5 s não contam (as funções seguem rodando).
  begin
    select count(*) into n from net._http_response
    where created > now() - interval '2 hours' and status_code >= 500;
    if n >= 5 then problemas := problemas || format('%s respostas com erro do servidor (5xx) nas últimas 2 h', n); end if;
    -- Rotina recusada (401/403): por exemplo, rotina sem o cabeçalho x-cron-secret (docs/sql/seguranca_cron.sql).
    select count(*) into n from net._http_response
    where created > now() - interval '2 hours' and status_code in (401, 403);
    if n >= 3 then problemas := problemas || format('%s chamadas recusadas (401/403) nas últimas 2 h — rotina sem permissão?', n); end if;
  exception when others then null; end;

  -- 4. Informativo (não dispara aviso)
  begin
    select count(*) into n from public.app_erros where criado_em > now() - interval '24 hours';
    if n > 0 then info := info || format('%s erros do app nas últimas 24 h', n); end if;
    select count(*) into n from public.app_erros where criado_em > now() - interval '24 hours' and mensagem like 'Login perdido%';
    if n > 0 then info := info || format('%s logins perdidos nas últimas 24 h', n); end if;
  exception when others then null; end;

  -- Decide se avisa
  select value into ant from public.app_settings where key = 'saude';
  assinatura := md5(array_to_string(problemas, '|'));
  pendente := coalesce(array_length(problemas, 1), 0) > 0;
  if pendente then
    -- mesmo problema na conferência anterior e (nunca avisado ou último aviso há mais de 12 h ou problema mudou)
    avisar := coalesce(ant->>'assinatura', '') = assinatura
      and (ant->>'avisado_em' is null
           or (ant->>'avisado_em')::timestamptz < now() - interval '12 hours'
           or coalesce(ant->>'assinatura_avisada', '') <> assinatura);
  else
    voltou := coalesce((ant->>'com_problema_avisado')::boolean, false);
  end if;

  if avisar or voltou then
    select p.whatsapp_phone, p.callmebot_apikey into fone, chave
    from public.profiles p join auth.users u on u.id = p.user_id
    where lower(u.email) = 'daniel.abukater@gmail.com' limit 1;
    if fone is not null and chave is not null then
      texto := case when voltou then 'Alerta de Viagem: tudo voltou ao normal.'
               else 'Alerta de Viagem - atenção:' || chr(10) || '- ' || array_to_string(problemas[1:5], chr(10) || '- ')
                    || chr(10) || 'Detalhes em /gerencia.' end;
      begin
        perform net.http_get(
          url := 'https://api.callmebot.com/whatsapp.php',
          params := jsonb_build_object('phone', regexp_replace(fone, '^\+', ''), 'text', texto, 'apikey', chave),
          timeout_milliseconds := 10000);
      exception when others then null; end;
    end if;
  end if;

  insert into public.app_settings (key, value, updated_at) values ('saude', jsonb_build_object(
      'verificado_em', now(),
      'ok', not pendente,
      'problemas', to_jsonb(problemas),
      'info', to_jsonb(info),
      'assinatura', assinatura,
      'avisado_em', case when avisar then to_jsonb(now()) else coalesce(ant->'avisado_em', 'null'::jsonb) end,
      'assinatura_avisada', case when avisar then to_jsonb(assinatura) else coalesce(ant->'assinatura_avisada', 'null'::jsonb) end,
      'com_problema_avisado', case when avisar then true when voltou or not pendente then false
                                   else coalesce((ant->>'com_problema_avisado')::boolean, false) end
    ), now())
  on conflict (key) do update set value = excluded.value, updated_at = excluded.updated_at;

  return (select value from public.app_settings where key = 'saude');
end $$;

revoke all on function public.vigia_saude() from public, anon, authenticated;

-- Roda a cada hora, no minuto 7 (fora dos horários cheios).
do $$ begin
  perform cron.unschedule(jobid) from cron.job where jobname = 'vigia-saude';
  perform cron.schedule('vigia-saude', '7 * * * *', 'select public.vigia_saude()');
end $$;

-- Limpa o histórico de execuções do pg_cron com mais de 7 dias (economiza espaço do banco gratuito).
do $$ begin
  perform cron.unschedule(jobid) from cron.job where jobname = 'limpar-historico-cron';
  perform cron.schedule('limpar-historico-cron', '17 4 * * *',
    $q$delete from cron.job_run_details where end_time < now() - interval '7 days'$q$);
end $$;
