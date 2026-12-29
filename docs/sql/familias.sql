-- Famílias (perfis de quem viaja) usadas nas buscas de passagens, hotéis e cruzeiros. Cada pessoa só vê as suas.
create table if not exists public.familias (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  nome text not null check (char_length(btrim(nome)) between 1 and 40),
  adultos smallint not null default 2 check (adultos between 1 and 12),
  idades smallint[] not null default '{}' check (cardinality(idades) <= 8 and 0 <= all (idades) and 17 >= all (idades)),
  created_at timestamptz not null default now()
);
create index if not exists familias_user_id on public.familias (user_id);
alter table public.familias enable row level security;
drop policy if exists "familias do dono" on public.familias;
create policy "familias do dono" on public.familias for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke all on public.familias from anon, authenticated;
grant select, insert, update, delete on public.familias to authenticated;
grant all on public.familias to service_role;

create or replace function public.familias_limite() returns trigger language plpgsql set search_path = '' as $$
begin
  if (select count(*) from public.familias where user_id = new.user_id) >= 20 then
    raise exception 'Limite de 20 famílias atingido';
  end if;
  return new;
end $$;
revoke all on function public.familias_limite() from public, anon, authenticated;
drop trigger if exists familias_limite on public.familias;
create trigger familias_limite before insert on public.familias for each row execute function public.familias_limite();
