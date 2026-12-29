-- Lista única de viagens (Daniel, 29/12/2026): Conta › Meus padrões › Grupos de viagem = Passagens = Hotéis = Cruzeiros.
-- A tabela viagens é o cadastro; o trip_name de qualquer alerta entra nela sozinho, sempre com a grafia já cadastrada.
create or replace function public.viagem_chave(p text) returns text language sql immutable set search_path = '' as $$ select lower(regexp_replace(coalesce(p, ''), '\s+', '', 'g')) $$;
revoke all on function public.viagem_chave(text) from public, anon;
grant execute on function public.viagem_chave(text) to authenticated, service_role;

-- "Jan 27" e "jan27" são a mesma viagem: fica a cadastrada primeiro.
delete from public.viagens v using public.viagens w
  where v.user_id = w.user_id and public.viagem_chave(v.nome) = public.viagem_chave(w.nome) and (w.criado_em, w.nome) < (v.criado_em, v.nome);
create unique index if not exists viagens_dono_chave on public.viagens (user_id, public.viagem_chave(nome));

create or replace function public.viagem_cadastrar() returns trigger language plpgsql security definer set search_path = '' as $$
declare k text := public.viagem_chave(new.trip_name); achado text;
begin
  if k = '' then new.trip_name := null; return new; end if;
  insert into public.viagens (user_id, nome) values (new.user_id, btrim(left(btrim(new.trip_name), 60))) on conflict do nothing;
  select nome into achado from public.viagens where user_id = new.user_id and public.viagem_chave(nome) = k;
  new.trip_name := coalesce(achado, btrim(new.trip_name));
  return new;
end $$;
revoke all on function public.viagem_cadastrar() from public, anon, authenticated;
-- "zz": roda depois de alerta_dono_da_conta, que garante o dono certo.
do $$ declare t text; begin
  foreach t in array array['flight_alerts', 'hotel_alerts', 'cruise_alerts'] loop
    execute format('drop trigger if exists zz_viagem_cadastrar on public.%I', t);
    execute format('create trigger zz_viagem_cadastrar before insert or update of trip_name on public.%I for each row execute function public.viagem_cadastrar()', t);
    execute format('update public.%I set trip_name = trip_name where trip_name is not null', t); -- traz o que já existe
  end loop;
end $$;

-- Renomear (inclusive só a grafia), juntar (nome que já existe) ou desfazer (p_para nulo) nas 3 seções. Nunca apaga alerta.
create or replace function public.viagem_mudar(p_de text, p_para text) returns integer language plpgsql security invoker set search_path = '' as $$
declare eu uuid := auth.uid(); de text := public.viagem_chave(p_de); novo text := nullif(btrim(p_para), ''); para text := public.viagem_chave(p_para); n integer; t integer := 0;
begin
  if eu is null or de = '' then raise exception 'Pedido inválido'; end if;
  if char_length(novo) > 60 then raise exception 'Nome muito comprido'; end if;
  if novo is not null and para <> de and exists (select 1 from public.viagens where user_id = eu and public.viagem_chave(nome) = para) then
    select nome into novo from public.viagens where user_id = eu and public.viagem_chave(nome) = para;
    delete from public.viagens where user_id = eu and public.viagem_chave(nome) = de;
  elsif novo is not null then
    update public.viagens set nome = novo where user_id = eu and public.viagem_chave(nome) = de;
    if not found then insert into public.viagens (user_id, nome) values (eu, novo); end if;
  end if;
  update public.flight_alerts set trip_name = novo where user_id = eu and public.viagem_chave(trip_name) = de; get diagnostics n = row_count; t := t + n;
  update public.hotel_alerts set trip_name = novo where user_id = eu and public.viagem_chave(trip_name) = de; get diagnostics n = row_count; t := t + n;
  update public.cruise_alerts set trip_name = novo where user_id = eu and public.viagem_chave(trip_name) = de; get diagnostics n = row_count; t := t + n;
  if novo is null then delete from public.viagens where user_id = eu and public.viagem_chave(nome) = de; end if;
  return t;
end $$;

-- Depois de excluir os alertas do grupo numa seção: tira do cadastro só se não sobrou alerta em nenhuma.
create or replace function public.viagem_limpar(p_nome text) returns void language sql security invoker set search_path = '' as $$
  delete from public.viagens v where v.user_id = auth.uid() and public.viagem_chave(v.nome) = public.viagem_chave(p_nome)
    and not exists (select 1 from public.flight_alerts a where a.user_id = v.user_id and public.viagem_chave(a.trip_name) = public.viagem_chave(v.nome))
    and not exists (select 1 from public.hotel_alerts a where a.user_id = v.user_id and public.viagem_chave(a.trip_name) = public.viagem_chave(v.nome))
    and not exists (select 1 from public.cruise_alerts a where a.user_id = v.user_id and public.viagem_chave(a.trip_name) = public.viagem_chave(v.nome))
$$;
revoke all on function public.viagem_limpar(text) from public, anon;
grant execute on function public.viagem_limpar(text) to authenticated;
