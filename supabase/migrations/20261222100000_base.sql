-- Banco completo do Alerta de Viagem fora do Lovable (22/12/2026): parte 1, tabelas de base.
-- Refeito a partir dos tipos do site (src/integrations/supabase/types.ts), das funções e do docs/sql,
-- porque as tabelas de hotéis, perfil e configurações foram criadas dentro do Lovable e nunca viraram migration.
-- Regra geral: cada pessoa só vê e mexe no que é dela (RLS); rotinas do servidor usam a service role.

create extension if not exists pg_cron;
create extension if not exists pg_net;

create or replace function public.update_updated_at_column()
returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at = now(); return new; end $$;

-- ---------- Configurações públicas do site (sem dado pessoal) e segredos internos ----------
create table public.app_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.app_settings enable row level security;
create policy app_settings_read on public.app_settings for select to anon, authenticated using (true);
insert into public.app_settings (key, value) values ('hoteis_liberado', 'true'::jsonb);

create table public.segredos_internos (
  chave text primary key,
  valor text not null,
  criado_em timestamptz not null default now()
);
alter table public.segredos_internos enable row level security; -- sem políticas: só o servidor lê
insert into public.segredos_internos (chave, valor)
values ('cron', replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''));

-- ---------- Perfil ----------
create table public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  whatsapp_phone text,
  callmebot_apikey text,
  notify_channel text not null default 'email' check (notify_channel in ('email', 'whatsapp', 'both')),
  preferred_search_engine text not null default 'google',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
create policy profiles_own on public.profiles for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create trigger profiles_updated_at before update on public.profiles
  for each row execute function public.update_updated_at_column();

-- ---------- Passagens ----------
create table public.flight_alerts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users (id) on delete cascade,
  user_email text not null,
  origin text not null,
  destination text not null,
  destination_type text not null default 'airport' check (destination_type in ('airport', 'region')),
  search_mode text not null default 'exact' check (search_mode in ('exact', 'flexible')),
  departure_date date,
  return_date date,
  depart_from date,
  depart_to date,
  trip_days int,
  trip_days_flex int not null default 1,
  target_price numeric(10, 2) not null,
  target_type text not null default 'pessoa' check (target_type in ('pessoa', 'total')),
  passengers int not null default 1 check (passengers between 1 and 9),
  frequency text not null default '6h',
  max_stops text default 'any',
  checked_baggage text default 'any',
  notify_channel text not null default 'email' check (notify_channel in ('email', 'whatsapp', 'both')),
  whatsapp_phone text,
  callmebot_apikey text,
  trip_name text,
  monitor_until date,
  status text not null default 'active' check (status in ('active', 'paused', 'triggered')),
  last_price numeric(10, 2),
  last_offers jsonb,
  month_stats jsonb,
  last_checked_at timestamptz,
  last_notified_at timestamptz,
  last_serpapi_at timestamptz,
  serpapi_status text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index flight_alerts_user_idx on public.flight_alerts (user_id);
create index flight_alerts_check_idx on public.flight_alerts (last_checked_at) where status = 'active';
alter table public.flight_alerts enable row level security;
create policy flight_alerts_own on public.flight_alerts for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create trigger update_flight_alerts_updated_at before update on public.flight_alerts
  for each row execute function public.update_updated_at_column();

create table public.flight_price_history (
  id uuid primary key default gen_random_uuid(),
  alert_id uuid not null references public.flight_alerts (id) on delete cascade,
  price numeric(10, 2) not null,
  airline text,
  destination text,
  depart_at text,
  return_at text,
  stops int,
  duration_minutes int,
  link text,
  source text not null,
  checked_at timestamptz not null default now()
);
create index flight_price_history_alert_idx on public.flight_price_history (alert_id, checked_at desc);
alter table public.flight_price_history enable row level security;
create policy flight_price_history_own on public.flight_price_history for select to authenticated
  using (exists (select 1 from public.flight_alerts a where a.id = alert_id and a.user_id = (select auth.uid())));

-- Estatística por rota (sem dado pessoal): só o servidor usa.
create table public.route_price_stats (
  origin text not null,
  destination text not null,
  month text not null,
  sample_date date not null default current_date,
  min_price numeric not null,
  avg_price numeric not null,
  samples int not null default 1,
  updated_at timestamptz not null default now(),
  primary key (origin, destination, month, sample_date)
);
alter table public.route_price_stats enable row level security;

-- ---------- Hotéis ----------
create table public.hotels (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  address text,
  city text,
  country text,
  lat double precision,
  lon double precision,
  osm_type text,
  osm_id bigint,
  official_url text,
  official_status text not null default 'nao_verificado',
  official_reason text,
  official_source text,
  official_checked_at timestamptz,
  booking_engine text,
  booking_engine_id text,
  booking_url text,
  booking_name text,
  booking_status text,
  booking_checked_at timestamptz,
  tripadvisor_key text,
  links_auto jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index hotels_user_idx on public.hotels (user_id);
create unique index hotels_user_osm_idx on public.hotels (user_id, osm_type, osm_id) where osm_id is not null;
alter table public.hotels enable row level security;
create policy hotels_own on public.hotels for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create trigger hotels_updated_at before update on public.hotels
  for each row execute function public.update_updated_at_column();

create table public.hotel_alerts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  hotel_id uuid not null references public.hotels (id) on delete cascade,
  search_mode text not null default 'exact' check (search_mode in ('exact', 'flexible')),
  check_in date,
  check_out date,
  depart_from date,
  depart_to date,
  nights_min int,
  nights_max int,
  adults int not null default 2,
  children_ages int[] not null default '{}',
  rooms int not null default 1,
  target_price numeric check (target_price is null or target_price > 0),
  target_type text not null default 'diaria' check (target_type in ('diaria', 'total')),
  currency text not null default 'BRL',
  frequency text not null default '12h',
  notify_channel text check (notify_channel is null or notify_channel in ('email', 'whatsapp', 'both')),
  trip_name text,
  monitor_until date,
  status text not null default 'active' check (status in ('active', 'paused', 'triggered', 'expired', 'error')),
  last_price numeric,
  last_result jsonb,
  last_promo_text text,
  last_error text,
  fail_count int not null default 0,
  last_checked_at timestamptz,
  next_check_at timestamptz default now(),
  last_notified_at timestamptz,
  last_notified_price numeric,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index hotel_alerts_user_idx on public.hotel_alerts (user_id);
create index hotel_alerts_next_idx on public.hotel_alerts (next_check_at) where status = 'active';
alter table public.hotel_alerts enable row level security;
-- O hotel do alerta também precisa ser da própria pessoa.
create policy hotel_alerts_own on public.hotel_alerts for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid())
    and exists (select 1 from public.hotels h where h.id = hotel_id and h.user_id = (select auth.uid())));
create trigger hotel_alerts_updated_at before update on public.hotel_alerts
  for each row execute function public.update_updated_at_column();

create table public.hotel_price_history (
  id uuid primary key default gen_random_uuid(),
  alert_id uuid not null references public.hotel_alerts (id) on delete cascade,
  source text not null,
  source_type text,
  check_in date,
  check_out date,
  price_total numeric,
  price_night numeric,
  currency text,
  promo_text text,
  url text,
  raw jsonb,
  checked_at timestamptz not null default now()
);
create index hotel_price_history_alert_idx on public.hotel_price_history (alert_id, checked_at desc);
alter table public.hotel_price_history enable row level security;
create policy hotel_price_history_own on public.hotel_price_history for select to authenticated
  using (exists (select 1 from public.hotel_alerts a where a.id = alert_id and a.user_id = (select auth.uid())));

create table public.hotel_saved_offers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  hotel_id uuid references public.hotels (id) on delete cascade,
  alert_id uuid references public.hotel_alerts (id) on delete set null,
  source text,
  source_type text,
  price numeric,
  check_in date,
  check_out date,
  url text,
  note text,
  created_at timestamptz not null default now()
);
create index hotel_saved_offers_user_idx on public.hotel_saved_offers (user_id);
alter table public.hotel_saved_offers enable row level security;
create policy hotel_saved_offers_own on public.hotel_saved_offers for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create table public.hotel_fetch_log (
  hotel_id uuid not null references public.hotels (id) on delete cascade,
  day date not null default ((now() at time zone 'America/Sao_Paulo')::date),
  count int not null default 0,
  blocked_until timestamptz,
  block_reason text,
  primary key (hotel_id, day)
);
alter table public.hotel_fetch_log enable row level security; -- só o servidor

-- ---------- Avisos enviados ----------
create table public.notification_log (
  id bigserial primary key,
  created_at timestamptz not null default now(),
  user_id uuid,
  site text not null,
  alert_id uuid,
  channel text not null,
  ok boolean not null,
  reply text
);
alter table public.notification_log enable row level security; -- só o servidor
