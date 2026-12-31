-- Notificações na tela do celular (Conta › Notificações). Cada linha = um celular/navegador que a pessoa ligou.
create table if not exists public.push_aparelhos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  aparelho text not null default 'Celular',
  created_at timestamptz not null default now()
);
create index if not exists push_aparelhos_user_id on public.push_aparelhos (user_id);
alter table public.push_aparelhos enable row level security;
drop policy if exists "aparelhos do dono: ver" on public.push_aparelhos;
create policy "aparelhos do dono: ver" on public.push_aparelhos for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists "aparelhos do dono: tirar" on public.push_aparelhos;
create policy "aparelhos do dono: tirar" on public.push_aparelhos for delete to authenticated using (user_id = (select auth.uid()));
revoke all on public.push_aparelhos from anon, authenticated;
grant select, delete on public.push_aparelhos to authenticated;
grant all on public.push_aparelhos to service_role;

-- Quais seções avisam no celular.
alter table public.profiles add column if not exists push_secoes text[] not null default '{passagens,hoteis,cruzeiros}';
alter table public.profiles drop constraint if exists profiles_push_secoes_ok;
alter table public.profiles add constraint profiles_push_secoes_ok check (push_secoes <@ array['passagens','hoteis','cruzeiros']::text[]);

-- Cadastro só por aqui: aceita apenas os serviços oficiais de notificação (Google, Apple, Mozilla, Microsoft), porque o
-- servidor envia para este endereço. O mesmo celular em outra conta passa para a conta nova. Até 10 por pessoa.
create or replace function public.push_registrar(p_endpoint text, p_p256dh text, p_auth text, p_aparelho text)
returns void language plpgsql security definer set search_path = '' as $$
declare eu uuid := auth.uid();
begin
  if eu is null then raise exception 'Faça login.'; end if;
  if char_length(p_endpoint) > 1000 or p_endpoint !~ '^https://(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|([a-z0-9-]+\.)+push\.apple\.com|([a-z0-9-]+\.)+notify\.windows\.com)/' then
    raise exception 'Serviço de notificação não reconhecido.';
  end if;
  if p_p256dh !~ '^[A-Za-z0-9_-]{87}$' or p_auth !~ '^[A-Za-z0-9_-]{22}$' then raise exception 'Chave do aparelho inválida.'; end if;
  insert into public.push_aparelhos as t (user_id, endpoint, p256dh, auth, aparelho)
  values (eu, p_endpoint, p_p256dh, p_auth, left(coalesce(nullif(btrim(p_aparelho), ''), 'Celular'), 60))
  on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, aparelho = excluded.aparelho,
    created_at = case when t.user_id = excluded.user_id then t.created_at else now() end;
  delete from public.push_aparelhos where user_id = eu and endpoint <> p_endpoint and id not in (
    select id from public.push_aparelhos where user_id = eu and endpoint <> p_endpoint order by created_at desc limit 9);
end $$;
revoke all on function public.push_registrar(text, text, text, text) from public, anon;
grant execute on function public.push_registrar(text, text, text, text) to authenticated;
