-- Segurança dos alertas (17/12/2026) — achado crítico do Lovable em
-- supabase.from("flight_alerts").insert(...): o navegador mandava user_id e user_email livres.
-- Qualquer pessoa logada podia criar alerta com o e-mail de OUTRA pessoa (o site mandaria avisos/spam
-- para terceiros) ou tentar gravar alerta em nome de outro user_id.
-- Correção no banco (vale mesmo para quem chama a API direto, sem o site):
--   * em flight_alerts, user_id = quem está logado e user_email = e-mail da conta, sempre;
--   * em hotel_alerts e cruise_alerts, user_id = quem está logado.
-- A rotina automática (service role, sem login) não é afetada: auth.uid() é nulo nela.
-- Idempotente.

create or replace function public.alerta_dono_da_conta()
returns trigger language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then return new; end if; -- rotina do servidor (service role)
  if tg_op = 'UPDATE' and old.user_id is distinct from uid then
    raise exception 'Alerta de outra conta' using errcode = '42501';
  end if;
  new.user_id := uid;
  if tg_table_name = 'flight_alerts' then
    new.user_email := coalesce((select u.email from auth.users u where u.id = uid), new.user_email);
  end if;
  return new;
end $$;

revoke all on function public.alerta_dono_da_conta() from public, anon, authenticated;

drop trigger if exists alerta_dono_da_conta on public.flight_alerts;
create trigger alerta_dono_da_conta before insert or update on public.flight_alerts
  for each row execute function public.alerta_dono_da_conta();

do $$ begin
  if to_regclass('public.hotel_alerts') is not null then
    execute 'drop trigger if exists alerta_dono_da_conta on public.hotel_alerts';
    execute 'create trigger alerta_dono_da_conta before insert or update on public.hotel_alerts for each row execute function public.alerta_dono_da_conta()';
  end if;
  if to_regclass('public.cruise_alerts') is not null then
    execute 'drop trigger if exists alerta_dono_da_conta on public.cruise_alerts';
    execute 'create trigger alerta_dono_da_conta before insert or update on public.cruise_alerts for each row execute function public.alerta_dono_da_conta()';
  end if;
end $$;

-- Corrige alertas antigos de passagens com e-mail diferente do da conta.
update public.flight_alerts f set user_email = u.email
from auth.users u where u.id = f.user_id and u.email is not null and f.user_email is distinct from u.email;
