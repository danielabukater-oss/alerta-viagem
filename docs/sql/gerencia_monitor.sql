-- Gerência: acompanhamento das atualizações dos três sites (Passagens, Hotéis, Cruzeiros).
-- Uma função só, admin (checa public.admin_is_admin), devolve um JSON com:
-- rotinas automáticas (pg_cron), últimas execuções, chamadas HTTP com erro, situação de cada site,
-- e contagem de alertas por usuário em cada site. Idempotente: pode rodar de novo.

create or replace function public.admin_monitor()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare r jsonb;
begin
  if not public.admin_is_admin() then raise exception 'acesso negado'; end if;

  select jsonb_build_object(
    'agora', now(),

    -- Rotinas automáticas do banco (a cada hora / diárias).
    'rotinas', (select coalesce(jsonb_agg(jsonb_build_object(
        'job', j.jobname, 'agenda', j.schedule, 'ativo', j.active,
        'ultimo_inicio', u.start_time, 'ultimo_fim', u.end_time, 'ultimo_status', u.status, 'ultima_msg', left(u.return_message, 300),
        'execucoes_24h', (select count(*) from cron.job_run_details d where d.jobid = j.jobid and d.start_time > now() - interval '24 hours'),
        'falhas_7d', (select count(*) from cron.job_run_details d where d.jobid = j.jobid and d.start_time > now() - interval '7 days' and d.status = 'failed')
      ) order by j.jobname), '[]'::jsonb)
      from cron.job j
      left join lateral (select d.* from cron.job_run_details d where d.jobid = j.jobid order by d.start_time desc limit 1) u on true),

    'execucoes', (select coalesce(jsonb_agg(x), '[]'::jsonb) from (
        select jsonb_build_object('job', j.jobname, 'status', d.status, 'inicio', d.start_time, 'fim', d.end_time, 'msg', left(d.return_message, 300)) x
        from cron.job_run_details d join cron.job j on j.jobid = d.jobid
        order by d.start_time desc limit 150) s),

    -- Respostas das chamadas às funções do servidor (o banco guarda só as últimas horas).
    'http', jsonb_build_object(
      'total', (select count(*) from net._http_response),
      'erros', (select coalesce(jsonb_agg(e), '[]'::jsonb) from (
          select jsonb_build_object('quando', created, 'status', status_code, 'erro', error_msg, 'resposta', left(content, 200)) e
          from net._http_response where error_msg is not null or status_code >= 400
          order by created desc limit 30) s)),

    'passagens', jsonb_build_object(
      'ativos', (select count(*) from public.flight_alerts where status = 'active'),
      'verificados_2h', (select count(*) from public.flight_alerts where status = 'active' and last_checked_at > now() - interval '2 hours'),
      'ultima_verificacao', (select max(last_checked_at) from public.flight_alerts),
      'atrasados', (select coalesce(jsonb_agg(a), '[]'::jsonb) from (
          select jsonb_build_object('rota', origin || ' → ' || destination, 'email', user_email, 'ultima', last_checked_at, 'serpapi', serpapi_status) a
          from public.flight_alerts
          where status = 'active' and (last_checked_at is null or last_checked_at < now() - interval '26 hours')
          order by last_checked_at nulls first limit 30) s),
      'serpapi', (select coalesce(jsonb_agg(jsonb_build_object('status', st, 'n', n)), '[]'::jsonb) from (
          select coalesce(serpapi_status, 'sem uso') st, count(*) n from public.flight_alerts where status = 'active' group by 1) s),
      'uso_api', (select coalesce(jsonb_agg(to_jsonb(a)), '[]'::jsonb) from (
          select provider, day, count, blocked_until, block_reason from public.api_usage order by day desc, provider limit 14) a),
      'precos_dia', (select coalesce(jsonb_agg(jsonb_build_object('dia', dia, 'n', n) order by dia), '[]'::jsonb) from (
          select (checked_at at time zone 'America/Sao_Paulo')::date dia, count(*) n from public.flight_price_history
          where checked_at > now() - interval '7 days' group by 1) s),
      'avisos_7d', (select count(*) from public.flight_alerts where last_notified_at > now() - interval '7 days')),

    'hoteis', jsonb_build_object(
      'ativos', (select count(*) from public.hotel_alerts where status = 'active'),
      'verificados_2h', (select count(*) from public.hotel_alerts where status = 'active' and last_checked_at > now() - interval '2 hours'),
      'ultima_verificacao', (select max(last_checked_at) from public.hotel_alerts),
      'atrasados', (select count(*) from public.hotel_alerts where status = 'active' and next_check_at < now() - interval '2 hours'),
      'com_erro', (select coalesce(jsonb_agg(a), '[]'::jsonb) from (
          select jsonb_build_object('hotel', h.name, 'email', u.email, 'erro', a.last_error, 'falhas', a.fail_count, 'status', a.status, 'ultima', a.last_checked_at) a
          from public.hotel_alerts a join public.hotels h on h.id = a.hotel_id left join auth.users u on u.id = a.user_id
          where a.status in ('active', 'error') and (a.status = 'error' or a.fail_count > 0 or a.last_error is not null)
          order by a.fail_count desc, a.last_checked_at desc nulls last limit 50) s),
      'sem_tripadvisor', (select coalesce(jsonb_agg(distinct h.name), '[]'::jsonb) from public.hotels h
          join public.hotel_alerts a on a.hotel_id = h.id and a.status = 'active' where h.tripadvisor_key is null),
      'booking_ultima', (select max(checked_at) from public.hotel_price_history where source = 'Booking.com'),
      'booking_status', (select coalesce(jsonb_agg(jsonb_build_object('status', st, 'n', n)), '[]'::jsonb) from (
          select coalesce(booking_status, 'ainda não conferido') st, count(*) n from public.hotels group by 1) s),
      'precos_dia', (select coalesce(jsonb_agg(jsonb_build_object('dia', dia, 'fonte', fonte, 'n', n) order by dia, fonte), '[]'::jsonb) from (
          select (checked_at at time zone 'America/Sao_Paulo')::date dia, case when source = 'Booking.com' then 'Booking (robô)' else 'Xotelo/outras' end fonte, count(*) n
          from public.hotel_price_history where checked_at > now() - interval '7 days' and price_total is not null group by 1, 2) s),
      'leituras_site_hoje', (select coalesce(sum(count), 0) from public.hotel_fetch_log where day = (now() at time zone 'America/Sao_Paulo')::date),
      'avisos_7d', (select count(*) from public.hotel_alerts where last_notified_at > now() - interval '7 days')),

    'cruzeiros', jsonb_build_object(
      'ultimo_preco', (select max(observed_at) from public.cruise_prices),
      'precos_7d', (select count(*) from public.cruise_prices where observed_at > now() - interval '7 days'),
      'precos_total', (select count(*) from public.cruise_prices),
      'saidas_futuras', (select count(*) from public.cruise_sailings where embark_date >= current_date and kind <> 'escala'),
      'saidas_atualizadas', (select max(updated_at) from public.cruise_sailings),
      'navios', (select count(*) from public.cruise_ships),
      'navios_atualizados', (select max(updated_at) from public.cruise_ships),
      'alertas_ativos', (select count(*) from public.cruise_alerts where status <> 'pausado'),
      'alertas_sem_preco', (select count(*) from public.cruise_alerts where status <> 'pausado' and last_price is null),
      'alertas_conferidos_7d', (select count(*) from public.cruise_alerts where last_checked_at > now() - interval '7 days'),
      -- IA dos cruzeiros (função atualizar-cruzeiros): uso do mês e última rodada; contador zera quando o mês vira.
      'ia', (select jsonb_build_object(
          'gemini', case when value->>'mes' = to_char(now() at time zone 'America/Sao_Paulo', 'YYYY-MM') then coalesce((value->>'gemini')::int, 0) else 0 end,
          'lovable', case when value->>'mes' = to_char(now() at time zone 'America/Sao_Paulo', 'YYYY-MM') then coalesce((value->>'lovable')::int, 0) else 0 end,
          'limite_gemini', coalesce((value->>'limite_gemini')::int, 20), 'limite_lovable', coalesce((value->>'limite_lovable')::int, 4),
          'ultima', value->>'ultima', 'resumo', value->>'resumo')
        from public.app_settings where key = 'ia_cruzeiros')),

    -- Alertas por usuário nos três sites (complementa admin_list_users).
    'por_usuario', (select coalesce(jsonb_object_agg(u.id, jsonb_build_object(
        'hotel_ativos', (select count(*) from public.hotel_alerts h where h.user_id = u.id and h.status = 'active'),
        'cruzeiro_total', (select count(*) from public.cruise_alerts c where c.user_id = u.id),
        'cruzeiro_ativos', (select count(*) from public.cruise_alerts c where c.user_id = u.id and c.status <> 'pausado'),
        'hoteis_salvos', (select count(*) from public.hotels h where h.user_id = u.id))), '{}'::jsonb)
      from auth.users u)
  ) into r;
  return r;
end $$;

revoke all on function public.admin_monitor() from public, anon;
grant execute on function public.admin_monitor() to authenticated;
