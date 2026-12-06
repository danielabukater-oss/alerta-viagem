-- App (PWA): erros vindos dos celulares/navegadores, relatos de problema e controle de atualização.
-- Idempotente. Ninguém lê a tabela direto: gravar só pela função app_registrar_erro (qualquer visitante),
-- ler/resolver só pelas funções admin_* (checam public.admin_is_admin()).

create table if not exists public.app_erros (
  id bigserial primary key,
  criado_em timestamptz not null default now(),
  user_id uuid default auth.uid(),
  tipo text not null check (tipo in ('erro', 'promessa', 'tela', 'relato', 'rede')),
  mensagem text not null,
  detalhe text,
  pagina text,
  versao text,
  aparelho text,
  instalado boolean,
  resolvido boolean not null default false,
  resolvido_em timestamptz
);
create index if not exists app_erros_criado_idx on public.app_erros (criado_em desc);
alter table public.app_erros enable row level security;
revoke all on public.app_erros from anon, authenticated;

-- Grava um erro/relato. Corta textos longos, limita a 300 registros por hora no total (anti-abuso)
-- e apaga de vez em quando o que tem mais de 60 dias.
create or replace function public.app_registrar_erro(
  p_tipo text, p_mensagem text, p_detalhe text default null, p_pagina text default null,
  p_versao text default null, p_aparelho text default null, p_instalado boolean default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_tipo not in ('erro', 'promessa', 'tela', 'relato', 'rede') or coalesce(trim(p_mensagem), '') = '' then return; end if;
  if (select count(*) from public.app_erros where criado_em > now() - interval '1 hour') >= 300 then return; end if;
  insert into public.app_erros (tipo, mensagem, detalhe, pagina, versao, aparelho, instalado)
  values (p_tipo, left(trim(p_mensagem), 500), left(p_detalhe, 4000), left(p_pagina, 300), left(p_versao, 40), left(p_aparelho, 300), p_instalado);
  if random() < 0.02 then delete from public.app_erros where criado_em < now() - interval '60 days'; end if;
end $$;
revoke all on function public.app_registrar_erro(text, text, text, text, text, text, boolean) from public;
grant execute on function public.app_registrar_erro(text, text, text, text, text, text, boolean) to anon, authenticated;

-- Gerência: erros agrupados (mesmo tipo + mensagem) e relatos individuais com o e-mail de quem relatou.
create or replace function public.admin_app_erros(p_dias int default 14)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare r jsonb;
begin
  if not public.admin_is_admin() then raise exception 'acesso negado'; end if;
  select jsonb_build_object(
    'grupos', (select coalesce(jsonb_agg(g order by g->>'ultima' desc), '[]'::jsonb) from (
      select jsonb_build_object(
        'tipo', e.tipo, 'mensagem', e.mensagem, 'n', count(*), 'pessoas', count(distinct e.user_id),
        'primeira', min(e.criado_em), 'ultima', max(e.criado_em),
        'versoes', (select jsonb_agg(distinct x.versao) from public.app_erros x where x.tipo = e.tipo and x.mensagem = e.mensagem and x.criado_em > now() - make_interval(days => p_dias)),
        'paginas', (select jsonb_agg(distinct x.pagina) from public.app_erros x where x.tipo = e.tipo and x.mensagem = e.mensagem and x.criado_em > now() - make_interval(days => p_dias)),
        'exemplo', (select jsonb_build_object('detalhe', x.detalhe, 'aparelho', x.aparelho, 'instalado', x.instalado, 'pagina', x.pagina)
                    from public.app_erros x where x.tipo = e.tipo and x.mensagem = e.mensagem order by x.criado_em desc limit 1),
        'resolvido', bool_and(e.resolvido)) g
      from public.app_erros e
      where e.tipo <> 'relato' and e.criado_em > now() - make_interval(days => p_dias)
      group by e.tipo, e.mensagem) s),
    'relatos', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', e.id, 'quando', e.criado_em, 'email', u.email, 'mensagem', e.mensagem, 'pagina', e.pagina,
        'versao', e.versao, 'aparelho', e.aparelho, 'instalado', e.instalado, 'resolvido', e.resolvido) order by e.criado_em desc), '[]'::jsonb)
      from public.app_erros e left join auth.users u on u.id = e.user_id
      where e.tipo = 'relato' and e.criado_em > now() - interval '90 days'),
    'controle', (select value from public.app_settings where key = 'app_controle')
  ) into r;
  return r;
end $$;
revoke all on function public.admin_app_erros(int) from public, anon;
grant execute on function public.admin_app_erros(int) to authenticated;

-- Marca como resolvido (ou reabre) um grupo de erros ou um relato.
create or replace function public.admin_resolver_erro(p_tipo text, p_mensagem text, p_id bigint default null, p_resolvido boolean default true)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.admin_is_admin() then raise exception 'acesso negado'; end if;
  update public.app_erros set resolvido = p_resolvido, resolvido_em = case when p_resolvido then now() end
  where (p_id is not null and id = p_id) or (p_id is null and tipo = p_tipo and mensagem = p_mensagem);
end $$;
revoke all on function public.admin_resolver_erro(text, text, bigint, boolean) from public, anon;
grant execute on function public.admin_resolver_erro(text, text, bigint, boolean) to authenticated;

-- Controle de atualização (lido por todos em app_settings 'app_controle'):
-- build_minimo = quem estiver com versão mais antiga é obrigado a atualizar; mensagem = texto do aviso.
create or replace function public.admin_app_controle(p_build_minimo text, p_mensagem text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v jsonb;
begin
  if not public.admin_is_admin() then raise exception 'acesso negado'; end if;
  v := jsonb_build_object('build_minimo', nullif(trim(p_build_minimo), ''), 'mensagem', nullif(left(trim(p_mensagem), 300), ''), 'alterado_em', now());
  insert into public.app_settings (key, value, updated_at) values ('app_controle', v, now())
  on conflict (key) do update set value = excluded.value, updated_at = now();
  return v;
end $$;
revoke all on function public.admin_app_controle(text, text) from public, anon;
grant execute on function public.admin_app_controle(text, text) to authenticated;
