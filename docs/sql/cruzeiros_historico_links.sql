-- Cruzeiros (Daniel, 10/12/2026): histórico de preços de cada ALERTA e verificador automático de links.
-- Idempotente: pode rodar de novo. Igual à migration supabase/migrations/20261222100600_cruzeiros_historico_links.sql.
--
-- 1) Histórico do alerta (gráfico + "Histórico de promoções"):
--    toda vez que um alerta é verificado (cron diário check-cruise-alerts, "Buscar agora" no site), o próprio
--    banco grava UMA linha por alerta por dia em cruise_alert_history (gatilho em cruise_alerts), com o
--    melhor preço achado naquela verificação, a saída e a fonte. Nada é inventado: é o last_price gravado
--    pela verificação, com a fonte do último cruise_prices daquela saída.
-- 2) Verificador de links (sem IA): uma vez por dia o site abre cada endereço-base de companhia e de site
--    de promoção (pg_net) e anota o código HTTP em app_settings 'links_cruzeiros'. 404/410/5xx em 2 dias
--    seguidos = "quebrado": o site passa esse link para o fim da lista (src/lib/cruzeiros.ts linksOrdenadosSaida).
--    403/3xx contam como "no ar" (muitos sites bloqueiam robôs, mas abrem para pessoas). As respostas ficam
--    só 10 minutos no banco (apagadas ao ler).

-- ---------- 1) Histórico do alerta ----------
create table if not exists public.cruise_alert_history (
  id bigserial primary key,
  alert_id uuid not null references public.cruise_alerts(id) on delete cascade,
  user_id uuid not null,
  dia date not null,
  checked_at timestamptz not null default now(),
  sailing_id uuid references public.cruise_sailings(id) on delete set null,
  price numeric not null,
  currency text not null,
  source text,
  source_url text,
  observed_at timestamptz,
  unique (alert_id, dia)
);
create index if not exists cruise_alert_history_alerta on public.cruise_alert_history (alert_id, dia);
alter table public.cruise_alert_history enable row level security;
drop policy if exists cruise_alert_history_own on public.cruise_alert_history;
create policy cruise_alert_history_own on public.cruise_alert_history for select to authenticated using (user_id = auth.uid());
grant select on public.cruise_alert_history to authenticated;

create or replace function public.cruise_alert_historico() returns trigger
language plpgsql security definer set search_path = public as $$
declare sid uuid; p record; quando timestamptz;
begin
  if new.last_price is null or new.last_checked_at is null then return new; end if;
  if tg_op = 'UPDATE' and new.last_checked_at is not distinct from old.last_checked_at
     and new.last_price is not distinct from old.last_price
     and new.best_sailing_id is not distinct from old.best_sailing_id then return new; end if;
  sid := coalesce(new.sailing_id, new.best_sailing_id);
  -- Sem "if": com sid nulo a consulta só não acha nada e p fica com campos nulos (com o "if" p ficava sem valor e dava erro).
  select source, source_url, observed_at into p from public.cruise_prices where sailing_id = sid order by observed_at desc limit 1;
  quando := coalesce(new.last_checked_at, now());
  insert into public.cruise_alert_history (alert_id, user_id, dia, checked_at, sailing_id, price, currency, source, source_url, observed_at)
  values (new.id, new.user_id, (quando at time zone 'America/Sao_Paulo')::date, quando, sid, new.last_price,
          coalesce(new.last_price_currency, new.currency, 'BRL'), p.source, p.source_url, p.observed_at)
  on conflict (alert_id, dia) do update set checked_at = excluded.checked_at, sailing_id = excluded.sailing_id, price = excluded.price,
    currency = excluded.currency, source = excluded.source, source_url = excluded.source_url, observed_at = excluded.observed_at;
  return new;
end $$;
revoke all on function public.cruise_alert_historico() from public, anon, authenticated;

drop trigger if exists cruise_alert_historico on public.cruise_alerts;
create trigger cruise_alert_historico after insert or update of last_price, last_checked_at, best_sailing_id on public.cruise_alerts
  for each row execute function public.cruise_alert_historico();

-- Começo do histórico com o que já foi observado de verdade: os preços coletados da saída de cada alerta
-- (um por dia de coleta) e a última verificação do alerta.
insert into public.cruise_alert_history (alert_id, user_id, dia, checked_at, sailing_id, price, currency, source, source_url, observed_at)
select a.id, a.user_id, (cp.observed_at at time zone 'America/Sao_Paulo')::date, cp.observed_at, cp.sailing_id, cp.price, cp.currency, cp.source, cp.source_url, cp.observed_at
from public.cruise_alerts a
join lateral (
  select distinct on ((x.observed_at at time zone 'America/Sao_Paulo')::date) x.*
  from public.cruise_prices x where x.sailing_id = coalesce(a.sailing_id, a.best_sailing_id)
  order by (x.observed_at at time zone 'America/Sao_Paulo')::date, x.observed_at desc
) cp on true
on conflict (alert_id, dia) do nothing;

insert into public.cruise_alert_history (alert_id, user_id, dia, checked_at, sailing_id, price, currency)
select a.id, a.user_id, (a.last_checked_at at time zone 'America/Sao_Paulo')::date, a.last_checked_at, coalesce(a.sailing_id, a.best_sailing_id),
       a.last_price, coalesce(a.last_price_currency, a.currency, 'BRL')
from public.cruise_alerts a where a.last_price is not null and a.last_checked_at is not null
on conflict (alert_id, dia) do nothing;

-- ---------- 2) Verificador automático de links ----------
create table if not exists public.links_cruzeiros_pedidos (
  id bigint primary key,           -- id do pedido no pg_net
  url text not null,
  criado_em timestamptz not null default now()
);
alter table public.links_cruzeiros_pedidos enable row level security; -- sem políticas: só o banco usa

-- Lista dos endereços (mesma de enderecosParaVerificar() em src/lib/cruzeiros.ts).
insert into public.app_settings (key, value, updated_at)
values ('links_cruzeiros', jsonb_build_object('urls', jsonb_build_array(
  'https://www.msccruzeiros.com.br/Search-Result','https://www.costacruzeiros.com/','https://www.royalcaribbean.com/cruises',
  'https://www.ncl.com/vacations','https://www.celebritycruises.com/cruises','https://www.princess.com/cruise-search/',
  'https://www.hollandamerica.com/en/us/find-a-cruise','https://www.carnival.com/cruise-search',
  'https://disneycruise.disney.go.com/cruises-destinations/list/','https://www.cunard.com/en-us/find-a-cruise',
  'https://www.virginvoyages.com/book/voyage-planner/find-a-voyage','https://www.oceaniacruises.com/find-a-cruise',
  'https://www.vikingcruises.com/oceans/search-cruises/index.html','https://aida.de/kreuzfahrt',
  'https://www.melhoresdestinos.com.br/cruzeiros-brasil-temporada-2026-27.html',
  'https://www.melhoresdestinos.com.br/corazul-cruzeiros-brasil-valores.html',
  'https://www.melhoresdestinos.com.br/costa-cruzeiros-venda-temporada-2026-27-desconto.html',
  'https://www.cvc.com.br/cruzeiros','https://www.vacationstogo.com/cruise_port/Brazil_(Any_Port).cfm',
  'https://www.vacationstogo.com/index.cfm','https://www.vacationstogo.com/south_america_cruises.cfm'),
  'status', '{}'::jsonb), now())
on conflict (key) do update set value = jsonb_set(coalesce(public.app_settings.value, '{}'::jsonb), '{urls}', excluded.value->'urls'), updated_at = now();

create or replace function public.links_cruzeiros_buscar() returns void
language plpgsql security definer set search_path = public, extensions as $$
declare u text;
begin
  begin delete from net._http_response where id in (select id from public.links_cruzeiros_pedidos);
  exception when others then null; end;
  delete from public.links_cruzeiros_pedidos;
  for u in select jsonb_array_elements_text(value->'urls') from public.app_settings where key = 'links_cruzeiros' loop
    insert into public.links_cruzeiros_pedidos (id, url)
    values (net.http_get(u, headers := '{"User-Agent":"Mozilla/5.0 (Linux; Android 14) AlertaViagem/1.0"}'::jsonb, timeout_milliseconds := 20000), u);
  end loop;
end $$;

create or replace function public.links_cruzeiros_ler() returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare v jsonb; st jsonb; r record; ant jsonb; falha boolean; falhas int;
begin
  select value into v from public.app_settings where key = 'links_cruzeiros';
  v := coalesce(v, '{}'::jsonb);
  st := coalesce(v->'status', '{}'::jsonb);
  for r in
    select p.id, p.url, h.status_code, h.timed_out, h.error_msg
    from public.links_cruzeiros_pedidos p left join net._http_response h on h.id = p.id
  loop
    ant := coalesce(st->r.url, '{}'::jsonb);
    -- falha = página não existe (404/410) ou erro do servidor (5xx); sem resposta/bloqueio não conta
    falha := r.status_code in (404, 410) or r.status_code >= 500;
    falhas := case when falha then coalesce((ant->>'falhas')::int, 0) + 1 else 0 end;
    st := st || jsonb_build_object(r.url, jsonb_build_object(
      'codigo', r.status_code, 'falhas', falhas, 'quebrado', falhas >= 2, 'visto_em', now()));
    delete from public.links_cruzeiros_pedidos where id = r.id;
    begin delete from net._http_response where id = r.id; exception when others then null; end;
  end loop;
  update public.app_settings set value = v || jsonb_build_object('status', st, 'atualizado_em', now()), updated_at = now()
  where key = 'links_cruzeiros';
  begin
    delete from cron.job_run_details
    where jobid in (select jobid from cron.job where jobname like 'links-cruzeiros%') and start_time < now() - interval '3 days';
  exception when others then null; end;
  return st;
end $$;

revoke all on function public.links_cruzeiros_buscar() from public, anon, authenticated;
revoke all on function public.links_cruzeiros_ler() from public, anon, authenticated;

select cron.unschedule(jobname) from cron.job where jobname in ('links-cruzeiros-buscar', 'links-cruzeiros-ler');
select cron.schedule('links-cruzeiros-buscar', '13 8 * * *', 'select public.links_cruzeiros_buscar()');
select cron.schedule('links-cruzeiros-ler', '23 8 * * *', 'select public.links_cruzeiros_ler()');
