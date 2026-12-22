-- Limites que as telas já anunciam (10 alertas de passagem e 15 de hotel ativos por pessoa) e que existiam no
-- banco antigo, sem estar em nenhum arquivo. Cruzeiros já têm o seu (30, em 20261222100200).
-- Só vale para quem está logado; rotinas do servidor e a cópia dos dados antigos não são barradas.
create or replace function public.limite_alertas_ativos() returns trigger
language plpgsql security definer set search_path = '' as $$
declare maximo int := tg_argv[0]::int; n int; uid uuid := auth.uid();
begin
  if uid is null or new.status <> 'active' or (tg_op = 'UPDATE' and old.status = 'active') then return new; end if;
  perform pg_advisory_xact_lock(hashtext(tg_table_name || uid::text)); -- dois envios juntos não furam o limite
  execute format('select count(*) from public.%I where user_id = $1 and status = ''active'' and id <> $2', tg_table_name) into n using uid, new.id;
  if n >= maximo then raise exception 'Limite de % alertas ativos', maximo; end if;
  return new;
end $$;
revoke all on function public.limite_alertas_ativos() from public, anon, authenticated;

create trigger limite_alertas_ativos before insert or update of status on public.flight_alerts
  for each row execute function public.limite_alertas_ativos('10');
create trigger limite_alertas_ativos before insert or update of status on public.hotel_alerts
  for each row execute function public.limite_alertas_ativos('15');
