-- Página /gerencia: acesso exclusivo de daniel.abukater@gmail.com.
-- Toda permissão é checada aqui no banco (admin_is_admin), não só na tela.
-- Script idempotente: pode rodar de novo sem quebrar nada.

create table if not exists public.blocked_contacts (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('email', 'phone')),
  value text not null,
  note text,
  created_at timestamptz not null default now(),
  unique (kind, value)
);
alter table public.blocked_contacts enable row level security;
-- Sem policies: só as funções abaixo (security definer) leem/gravam.
revoke all on public.blocked_contacts from anon, authenticated;

-- Normaliza telefone para só dígitos com 55 na frente (igual ao src/lib/phone.ts).
create or replace function public.admin_norm_phone(p text)
returns text language sql immutable set search_path = '' as $$
  select case
    when d is null or d = '' then null
    when length(d) >= 12 and left(d, 2) = '55' then d
    else '55' || ltrim(d, '0')
  end
  from (select regexp_replace(coalesce(p, ''), '\D', '', 'g') d) x
$$;

create or replace function public.admin_is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from auth.users u
    where u.id = auth.uid()
      and lower(u.email) = 'daniel.abukater@gmail.com'
      and u.email_confirmed_at is not null
  )
$$;

create or replace function public.admin_list_users()
returns table (
  id uuid, email text, phone text, created_at timestamptz, last_sign_in_at timestamptz,
  email_confirmed boolean, blocked boolean,
  flight_alerts_total int, flight_alerts_active int, hotel_alerts_total int, logins_30d int
)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.admin_is_admin() then raise exception 'acesso negado'; end if;
  return query
  select u.id, u.email::text, p.whatsapp_phone, u.created_at, u.last_sign_in_at,
         u.email_confirmed_at is not null,
         coalesce(u.banned_until > now(), false),
         (select count(*)::int from public.flight_alerts f where f.user_id = u.id),
         (select count(*)::int from public.flight_alerts f where f.user_id = u.id and f.status = 'active'),
         (select count(*)::int from public.hotel_alerts h where h.user_id = u.id),
         (select count(*)::int from auth.audit_log_entries a
            where a.payload->>'actor_id' = u.id::text and a.payload->>'action' = 'login'
              and a.created_at > now() - interval '30 days')
  from auth.users u
  left join public.profiles p on p.user_id = u.id
  order by u.last_sign_in_at desc nulls last;
end $$;

create or replace function public.admin_access_log(p_limit int default 100)
returns table (at timestamptz, email text, action text, ip text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.admin_is_admin() then raise exception 'acesso negado'; end if;
  return query
  select a.created_at, coalesce(u.email::text, a.payload->>'actor_username'), a.payload->>'action', a.ip_address::text
  from auth.audit_log_entries a
  left join auth.users u on u.id::text = a.payload->>'actor_id'
  where a.payload->>'action' in ('login', 'logout', 'user_signedup', 'user_recovery_requested', 'user_updated_password', 'user_deleted')
  order by a.created_at desc
  limit least(greatest(coalesce(p_limit, 100), 1), 500);
end $$;

create or replace function public.admin_delete_user(p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.admin_is_admin() then raise exception 'acesso negado'; end if;
  if p_user = auth.uid() then raise exception 'não é possível excluir o próprio usuário'; end if;
  delete from auth.users where id = p_user; -- alertas, hotéis e perfil saem junto (on delete cascade)
end $$;

-- Bloqueia/desbloqueia o login de um usuário existente.
create or replace function public.admin_set_user_blocked(p_user uuid, p_blocked boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.admin_is_admin() then raise exception 'acesso negado'; end if;
  if p_user = auth.uid() then raise exception 'não é possível bloquear o próprio usuário'; end if;
  update auth.users set banned_until = case when p_blocked then now() + interval '100 years' else null end
  where id = p_user;
  if p_blocked then delete from auth.sessions where user_id = p_user; end if;
end $$;

create or replace function public.admin_list_blocked()
returns table (id uuid, kind text, value text, note text, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.admin_is_admin() then raise exception 'acesso negado'; end if;
  return query select b.id, b.kind, b.value, b.note, b.created_at from public.blocked_contacts b order by b.created_at desc;
end $$;

-- Bloqueia e-mail/telefone: impede novo cadastro e bloqueia o login de quem já usa esse contato.
create or replace function public.admin_block_contact(p_kind text, p_value text, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v text;
begin
  if not public.admin_is_admin() then raise exception 'acesso negado'; end if;
  if p_kind = 'email' then v := lower(trim(p_value));
  elsif p_kind = 'phone' then v := public.admin_norm_phone(p_value);
  else raise exception 'tipo inválido'; end if;
  if v is null or v = '' or (p_kind = 'phone' and length(v) not between 12 and 13) then raise exception 'valor inválido'; end if;
  if p_kind = 'email' and v = 'daniel.abukater@gmail.com' then raise exception 'não é possível bloquear o próprio e-mail'; end if;
  insert into public.blocked_contacts (kind, value, note) values (p_kind, v, nullif(trim(p_note), ''))
  on conflict (kind, value) do update set note = excluded.note;
  update auth.users u set banned_until = now() + interval '100 years'
  where u.id <> auth.uid() and (
    (p_kind = 'email' and lower(u.email) = v) or
    (p_kind = 'phone' and exists (select 1 from public.profiles p where p.user_id = u.id and public.admin_norm_phone(p.whatsapp_phone) = v)));
  delete from auth.sessions s using auth.users u
  where s.user_id = u.id and u.banned_until > now() and u.id <> auth.uid();
end $$;

create or replace function public.admin_unblock_contact(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare b public.blocked_contacts;
begin
  if not public.admin_is_admin() then raise exception 'acesso negado'; end if;
  delete from public.blocked_contacts where id = p_id returning * into b;
  if b.id is null then return; end if;
  update auth.users u set banned_until = null
  where (b.kind = 'email' and lower(u.email) = b.value)
     or (b.kind = 'phone' and exists (select 1 from public.profiles p where p.user_id = u.id and public.admin_norm_phone(p.whatsapp_phone) = b.value));
end $$;

-- Impede cadastro com e-mail bloqueado.
create or replace function public.block_signup_check()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.blocked_contacts b where b.kind = 'email' and b.value = lower(new.email)) then
    raise exception 'cadastro bloqueado';
  end if;
  return new;
end $$;
drop trigger if exists block_signup_check on auth.users;
create trigger block_signup_check before insert on auth.users
  for each row execute function public.block_signup_check();

-- Impede salvar telefone bloqueado no perfil.
create or replace function public.block_phone_check()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.whatsapp_phone is not null and exists (
    select 1 from public.blocked_contacts b where b.kind = 'phone' and b.value = public.admin_norm_phone(new.whatsapp_phone)
  ) then
    raise exception 'telefone bloqueado';
  end if;
  return new;
end $$;
drop trigger if exists block_phone_check on public.profiles;
create trigger block_phone_check before insert or update of whatsapp_phone on public.profiles
  for each row execute function public.block_phone_check();

-- Permissões: funções admin só para usuários logados (e checam o e-mail por dentro).
revoke all on function public.admin_is_admin(), public.admin_list_users(), public.admin_access_log(int),
  public.admin_delete_user(uuid), public.admin_set_user_blocked(uuid, boolean), public.admin_list_blocked(),
  public.admin_block_contact(text, text, text), public.admin_unblock_contact(uuid),
  public.block_signup_check(), public.block_phone_check() from public, anon;
grant execute on function public.admin_is_admin(), public.admin_list_users(), public.admin_access_log(int),
  public.admin_delete_user(uuid), public.admin_set_user_blocked(uuid, boolean), public.admin_list_blocked(),
  public.admin_block_contact(text, text, text), public.admin_unblock_contact(uuid) to authenticated;
