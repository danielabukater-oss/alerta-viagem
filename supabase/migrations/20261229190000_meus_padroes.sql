-- "Meus padrões" (Conta): o que já vem preenchido em todo alerta novo e a gerência dos grupos de viagem.
alter table public.profiles
  add column if not exists alert_frequency text not null default '24h',
  add column if not exists origin_code text,
  add column if not exists origin_text text,
  add column if not exists default_family uuid references public.familias(id) on delete set null;
alter table public.profiles drop constraint if exists profiles_padroes_ok;
alter table public.profiles add constraint profiles_padroes_ok check (alert_frequency in ('6h','12h','24h') and (origin_code is null or origin_code ~ '^[A-Z]{3}$') and char_length(coalesce(origin_text,'')) <= 120);

-- Grupos criados antes de ter alerta (os outros continuam no trip_name dos alertas).
create table if not exists public.viagens (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  nome text not null check (char_length(btrim(nome)) between 1 and 60),
  criado_em timestamptz not null default now(),
  primary key (user_id, nome)
);
alter table public.viagens enable row level security;
drop policy if exists "viagens do dono" on public.viagens;
create policy "viagens do dono" on public.viagens for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke all on public.viagens from anon, authenticated;
grant select, insert, update, delete on public.viagens to authenticated;
grant all on public.viagens to service_role;

-- Renomear, juntar (nome que já existe) ou desfazer (p_para nulo) um grupo nas 3 seções de uma vez. Nunca apaga alerta.
create or replace function public.viagem_mudar(p_de text, p_para text) returns integer language plpgsql security invoker set search_path = '' as $$
declare eu uuid := auth.uid(); novo text := nullif(btrim(p_para), ''); n integer; t integer := 0;
begin
  if eu is null or btrim(coalesce(p_de, '')) = '' then raise exception 'Pedido inválido'; end if;
  if char_length(novo) > 60 then raise exception 'Nome muito comprido'; end if;
  update public.flight_alerts set trip_name = novo where user_id = eu and lower(btrim(trip_name)) = lower(btrim(p_de)); get diagnostics n = row_count; t := t + n;
  update public.hotel_alerts set trip_name = novo where user_id = eu and lower(btrim(trip_name)) = lower(btrim(p_de)); get diagnostics n = row_count; t := t + n;
  update public.cruise_alerts set trip_name = novo where user_id = eu and lower(btrim(trip_name)) = lower(btrim(p_de)); get diagnostics n = row_count; t := t + n;
  delete from public.viagens where user_id = eu and lower(btrim(nome)) = lower(btrim(p_de));
  if novo is not null then insert into public.viagens (user_id, nome) values (eu, novo) on conflict do nothing; end if;
  return t;
end $$;
-- Mover alertas escolhidos para um grupo (ou para fora, com p_para nulo).
create or replace function public.viagem_mover(p_voos uuid[], p_hoteis uuid[], p_cruzeiros uuid[], p_para text) returns void language plpgsql security invoker set search_path = '' as $$
declare eu uuid := auth.uid(); novo text := nullif(btrim(p_para), '');
begin
  if eu is null then raise exception 'Pedido inválido'; end if;
  if char_length(novo) > 60 then raise exception 'Nome muito comprido'; end if;
  update public.flight_alerts set trip_name = novo where user_id = eu and id = any(p_voos);
  update public.hotel_alerts set trip_name = novo where user_id = eu and id = any(p_hoteis);
  update public.cruise_alerts set trip_name = novo where user_id = eu and id = any(p_cruzeiros);
  if novo is not null then insert into public.viagens (user_id, nome) values (eu, novo) on conflict do nothing; end if;
end $$;
revoke all on function public.viagem_mudar(text, text), public.viagem_mover(uuid[], uuid[], uuid[], text) from public, anon;
grant execute on function public.viagem_mudar(text, text), public.viagem_mover(uuid[], uuid[], uuid[], text) to authenticated;
