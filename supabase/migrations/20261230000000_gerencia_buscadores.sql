-- Gerência › Preços e links (Daniel, 29/12/2026): ligar/desligar buscadores, checagem e dois botões de conserto.
create table if not exists public.gerencia_registros (
  id bigint generated always as identity primary key,
  quando timestamptz not null default now(),
  tipo text not null check (tipo in ('checagem', 'conserto_simples', 'conserto_severo', 'buscador')),
  dados jsonb not null
);
create index if not exists gerencia_registros_tipo on public.gerencia_registros (tipo, quando desc);
alter table public.gerencia_registros enable row level security; -- sem políticas: só pelas funções admin_* e pelo servidor
revoke all on public.gerencia_registros from anon, authenticated;
grant all on public.gerencia_registros to service_role;
insert into public.app_settings (key, value) values ('buscadores', '{"desligados": []}') on conflict (key) do nothing;

create or replace function public.admin_buscadores() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare d date := (now() at time zone 'UTC')::date;
begin
  if not public.admin_is_admin() then raise exception 'acesso negado'; end if;
  return jsonb_build_object(
    'desligados', coalesce((select value->'desligados' from public.app_settings where key = 'buscadores'), '[]'::jsonb),
    'uso', coalesce((select jsonb_object_agg(provider, x) from (select provider, jsonb_build_object('hoje', coalesce(sum(count) filter (where day = d), 0), 'mes', sum(count),
      'bloqueio', max(block_reason) filter (where blocked_until > d)) x from public.api_usage where day >= date_trunc('month', d)::date group by provider) t), '{}'::jsonb),
    'checagem', (select dados from public.gerencia_registros where tipo = 'checagem' order by quando desc limit 1),
    'consertos', coalesce((select jsonb_agg(jsonb_build_object('quando', quando, 'tipo', tipo, 'feito', dados->'feito') order by quando desc)
      from (select * from public.gerencia_registros where tipo like 'conserto%' order by quando desc limit 5) c), '[]'::jsonb));
end $$;

create or replace function public.admin_buscador(p_id text, p_ligado boolean) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v jsonb;
begin
  if not public.admin_is_admin() then raise exception 'acesso negado'; end if;
  if p_ligado is null or p_id not in ('travelpayouts','serpapi','kiwi','hasdata','apify','scrapedo','xotelo','brightdata_hotel','hasdata_hotel','melhoresdestinos','cruisepricecheck','apify_cruzeiro','gemini') then raise exception 'buscador desconhecido'; end if;
  insert into public.app_settings (key, value) values ('buscadores', '{"desligados": []}') on conflict (key) do nothing;
  update public.app_settings set value = jsonb_build_object('desligados', case when p_ligado then (value->'desligados') - p_id else ((value->'desligados') - p_id) || to_jsonb(p_id) end), updated_at = now()
    where key = 'buscadores' returning value into v;
  insert into public.gerencia_registros (tipo, dados) values ('buscador', jsonb_build_object('id', p_id, 'ligado', p_ligado));
  return v;
end $$;

-- Simples: nada se perde. Severo: faz o simples e ainda refaz do zero os preços dos alertas ativos. Nenhum dos dois apaga
-- alerta, usuário ou viagem, zera a contagem de uso (as cotas grátis continuam valendo) nem religa buscador desligado.
create or replace function public.admin_consertar(p_nivel text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare feito text[] := '{}'; n int; m int; r record; ult timestamptz; d date := (now() at time zone 'UTC')::date; severo boolean := p_nivel = 'severo';
begin
  if not public.admin_is_admin() then raise exception 'acesso negado'; end if;
  if p_nivel is null or p_nivel not in ('simples', 'severo') then raise exception 'nível desconhecido'; end if;
  perform pg_advisory_xact_lock(hashtext('admin_consertar'));
  select max(quando) into ult from public.gerencia_registros where tipo = 'conserto_' || p_nivel;
  if ult > now() - (case when severo then interval '1 hour' else interval '5 minutes' end) then
    raise exception 'aguarde: conserto feito há pouco'; end if;
  -- Os gatilhos de dono e de limite são para pessoas; aqui o conserto vale para os alertas de todos.
  perform set_config('request.jwt.claims', '', true), set_config('request.jwt.claim.sub', '', true);

  -- 1. Rotinas: o severo recria as padrão; os dois religam as desligadas.
  if severo then
    for r in select * from (values
      ('check-flight-prices-hourly', '0 * * * *', $q$select public.chamar_funcao('check-flight-prices')$q$), ('check-hotel-prices-hourly', '15 * * * *', $q$select public.chamar_funcao('check-hotel-prices')$q$),
      ('check-cruise-alerts-daily', '41 11 * * *', $q$select public.chamar_funcao('check-cruise-alerts')$q$), ('atualizar-cruzeiros-semanal', '47 9 * * *', $q$select public.chamar_funcao('atualizar-cruzeiros')$q$),
      ('gerencia-checagem', '23 10 * * *', $q$select public.chamar_funcao('gerencia')$q$), ('pausar-alertas-encerrados', '7 6 * * *', 'select public.pausar_alertas_encerrados()'),
      ('links-cruzeiros-buscar', '13 8 * * *', 'select public.links_cruzeiros_buscar()'), ('links-cruzeiros-ler', '23 8 * * *', 'select public.links_cruzeiros_ler()'),
      ('callmebot', '*/5 * * * *', 'select public.callmebot_rodar()'), ('vigia-saude', '7 * * * *', 'select public.vigia_saude()')) as x(nome, hora, cmd)
    loop perform cron.schedule(r.nome, r.hora, r.cmd); end loop;
    feito := feito || 'Rotinas automáticas recriadas no horário padrão'::text;
  end if;
  n := 0;
  for r in select jobid from cron.job where not active loop perform cron.alter_job(r.jobid, active := true); n := n + 1; end loop;
  if n > 0 then feito := feito || format('%s rotina(s) desligada(s) voltaram', n); end if;

  -- 2. Bloqueios de fonte: o simples solta só o passageiro; o severo solta todos (a contagem de uso não muda).
  update public.api_usage set blocked_until = null, block_reason = null where blocked_until > d and (severo or block_reason = 'rate_limit');
  get diagnostics n = row_count; if n > 0 then feito := feito || format('%s fonte(s) desbloqueada(s)', n); end if;
  if severo then update public.api_usage set account_checked_at = null, account_lease_until = null where provider = 'serpapi' and day = d; end if;

  -- 3. Hotéis parados por erro voltam.
  update public.hotel_alerts set status = 'active', fail_count = 0, last_error = null, next_check_at = now() where status = 'error';
  get diagnostics n = row_count; if n > 0 then feito := feito || format('%s alerta(s) de hotel parados por erro voltaram', n); end if;

  -- 4. Severo: esquece os preços guardados dos alertas ativos e verifica tudo de novo.
  if severo then
    delete from public.hotel_price_history h using public.hotel_alerts a where a.id = h.alert_id and a.status = 'active' and h.checked_at > now() - interval '3 days';
    get diagnostics m = row_count;
    update public.hotel_alerts set last_result = null, last_price = null, last_error = null, fail_count = 0, next_check_at = now() where status = 'active';
    get diagnostics n = row_count; feito := feito || format('%s alerta(s) de hotel zerados para nova verificação (%s leituras recentes apagadas)', n, m);
    update public.flight_alerts set last_offers = null, last_price = null, last_checked_at = last_checked_at - interval '1 day' where status = 'active';
    get diagnostics n = row_count; feito := feito || format('%s alerta(s) de passagem zerados para nova verificação', n);
  end if;

  -- 5. Roda agora o que estiver na vez (dentro das cotas de sempre).
  perform public.chamar_funcao('check-flight-prices'); perform public.chamar_funcao('check-hotel-prices');
  if severo then perform public.chamar_funcao('atualizar-cruzeiros'); end if;
  begin perform public.callmebot_rodar(); exception when others then null; end;
  feito := feito || (case when severo then 'Verificação de voos, hotéis e cruzeiros iniciada' else 'Verificação dos alertas na vez iniciada' end)::text;

  insert into public.gerencia_registros (tipo, dados) values ('conserto_' || p_nivel, jsonb_build_object('feito', feito));
  delete from public.gerencia_registros where quando < now() - interval '60 days';
  return jsonb_build_object('feito', feito);
end $$;
revoke all on function public.admin_buscadores(), public.admin_buscador(text, boolean), public.admin_consertar(text) from public, anon;
grant execute on function public.admin_buscadores(), public.admin_buscador(text, boolean), public.admin_consertar(text) to authenticated;
select cron.schedule('gerencia-checagem', '23 10 * * *', $q$select public.chamar_funcao('gerencia')$q$);
