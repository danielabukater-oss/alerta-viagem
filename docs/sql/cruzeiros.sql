-- Cruzeiros (/cruzeiros). Idempotente.
-- Calendário e preços: só leitura pública; quem grava é o robô semanal (tarefa agendada, papel postgres).
-- Alertas/monitoramento: cada usuário só vê os seus (RLS).

create table if not exists public.cruise_ships (
  id uuid primary key default gen_random_uuid(),
  line text not null,
  ship text not null,
  season_start date,            -- chegada ao Brasil (início da temporada)
  season_end date,              -- última saída do Brasil
  first_brazil_port text,
  last_brazil_port text,
  home_ports text[] not null default '{}',
  price_from numeric,
  price_currency text,
  price_note text,
  price_source_url text,
  notes text,
  source_url text,
  updated_at timestamptz not null default now(),
  unique (line, ship)
);

create table if not exists public.cruise_sailings (
  id uuid primary key default gen_random_uuid(),
  sailing_key text not null unique,      -- linha|navio|embarque|data (chave composta estável)
  line text not null,
  ship text not null,
  embark_port text not null,
  embark_country text,
  embark_date date not null,
  disembark_port text,
  disembark_country text,
  disembark_date date,
  nights int,
  itinerary text[] not null default '{}',
  kind text not null default 'temporada' check (kind in ('temporada','reposicionamento','internacional','escala')),
  brazil_role text check (brazil_role in ('embarque_desembarque','embarque','desembarque','escala')),
  region text not null default 'brasil',
  official_url text,
  source_url text not null,
  notes text,
  updated_at timestamptz not null default now()
);
create index if not exists cruise_sailings_date_idx on public.cruise_sailings (embark_date);

create table if not exists public.cruise_prices (
  id uuid primary key default gen_random_uuid(),
  sailing_id uuid references public.cruise_sailings (id) on delete cascade,
  ship_id uuid references public.cruise_ships (id) on delete cascade,
  price numeric not null check (price > 0),
  currency text not null,
  basis text not null default 'a partir de, por pessoa em cabine dupla',
  source text not null,
  source_url text,
  observed_at timestamptz not null default now(),
  check (sailing_id is not null or ship_id is not null)
);
create index if not exists cruise_prices_sailing_idx on public.cruise_prices (sailing_id, observed_at desc);

create table if not exists public.cruise_alerts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  sailing_id uuid references public.cruise_sailings (id) on delete set null,
  label text not null,                 -- ex.: "MSC Musica · Santos 16/11/2026" ou "Busca: Santos, jan/2027"
  search jsonb not null default '{}',  -- filtros completos para repetir a busca
  adults int not null default 2 check (adults between 1 and 12),
  children_ages int[] not null default '{}',
  cabins int not null default 1 check (cabins between 1 and 6),
  cabin_type text not null default 'qualquer' check (cabin_type in ('qualquer','interna','externa','varanda','suite')),
  target_price numeric check (target_price is null or target_price > 0),
  target_basis text not null default 'dia_pessoa' check (target_basis in ('dia_pessoa','pessoa','cabine','total')),
  currency text not null default 'BRL',
  trip_name text,
  status text not null default 'ativo' check (status in ('ativo','pausado','atingido')),
  last_price numeric,
  last_price_currency text,
  last_checked_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists cruise_alerts_user_idx on public.cruise_alerts (user_id);

alter table public.cruise_ships enable row level security;
alter table public.cruise_sailings enable row level security;
alter table public.cruise_prices enable row level security;
alter table public.cruise_alerts enable row level security;

drop policy if exists cruise_ships_read on public.cruise_ships;
create policy cruise_ships_read on public.cruise_ships for select to anon, authenticated using (true);
drop policy if exists cruise_sailings_read on public.cruise_sailings;
create policy cruise_sailings_read on public.cruise_sailings for select to anon, authenticated using (true);
drop policy if exists cruise_prices_read on public.cruise_prices;
create policy cruise_prices_read on public.cruise_prices for select to anon, authenticated using (true);

drop policy if exists cruise_alerts_own on public.cruise_alerts;
create policy cruise_alerts_own on public.cruise_alerts for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

revoke insert, update, delete on public.cruise_ships, public.cruise_sailings, public.cruise_prices from anon, authenticated;
grant select on public.cruise_ships, public.cruise_sailings, public.cruise_prices to anon, authenticated;
grant select, insert, update, delete on public.cruise_alerts to authenticated;

-- Limite: 30 cruzeiros monitorados por usuário.
create or replace function public.cruise_alerts_limit()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.cruise_alerts where user_id = new.user_id) >= 30 then
    raise exception 'Limite de 30 cruzeiros monitorados';
  end if;
  return new;
end $$;
drop trigger if exists cruise_alerts_limit on public.cruise_alerts;
create trigger cruise_alerts_limit before insert on public.cruise_alerts
  for each row execute function public.cruise_alerts_limit();
revoke all on function public.cruise_alerts_limit() from public, anon, authenticated;

-- 02/12/2026: período de monitoramento do alerta.
alter table public.cruise_alerts add column if not exists monitor_until date;

-- Avisos de alerta de cruzeiro (função check-cruise-alerts, 03/12/2026)
alter table public.cruise_alerts
  add column if not exists last_notified_at timestamptz,
  add column if not exists last_notified_price numeric,
  add column if not exists best_sailing_id uuid references public.cruise_sailings (id) on delete set null;
-- Cron diário (11:41 UTC = 08:41 em São Paulo) com a chave anon, como o de hotéis:
-- select cron.schedule('check-cruise-alerts-daily', '41 11 * * *', $$select net.http_post(url:='https://aekhfdaxzvznrjssottc.supabase.co/functions/v1/check-cruise-alerts', headers:='{"Content-Type":"application/json","Authorization":"Bearer <ANON_KEY>"}'::jsonb, body:='{}'::jsonb, timeout_milliseconds:=60000)$$);
