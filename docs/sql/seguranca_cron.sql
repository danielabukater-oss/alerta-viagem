-- SUBSTITUÍDO em 22/12/2026 por supabase/migrations/20261222101000_rotinas_permissoes.sql (chamar_funcao). Só histórico.
-- Segurança das rotinas automáticas (17/12/2026).
-- Problema: o modo "rodar todos os alertas" das funções check-flight-prices, check-hotel-prices,
-- check-cruise-alerts e atualizar-cruzeiros podia ser disparado por qualquer pessoa com a chave PÚBLICA do
-- site (que está no navegador). Isso gasta créditos do Lovable Cloud e cotas das APIs. E check-flight-prices
-- aceitava a chave pública com o id de um alerta qualquer, sem conferir o dono.
-- Correção: um segredo que só o banco conhece. As rotinas do pg_cron mandam o cabeçalho x-cron-secret;
-- as funções (versão de 17/12/2026) recusam o modo automático sem ele.
--
-- ORDEM SEGURA: 1) rodar este arquivo (as funções antigas ignoram o cabeçalho, nada para);
--               2) publicar as funções novas (Lovable: "deploy das edge functions sem mudar código").
-- Enquanto a tabela não tiver o segredo, as funções novas continuam aceitando (troca sem parada).
-- Idempotente.

create table if not exists public.segredos_internos (
  chave text primary key,
  valor text not null,
  criado_em timestamptz not null default now()
);
alter table public.segredos_internos enable row level security; -- sem políticas: só o banco (service role) lê
revoke all on public.segredos_internos from anon, authenticated;

insert into public.segredos_internos (chave, valor)
values ('cron', replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''))
on conflict (chave) do nothing;

-- Coloca o cabeçalho em todas as rotinas que chamam funções do servidor (/functions/v1/).
-- Funciona com o formato que o Lovable usa: headers := '{"Content-Type": "application/json", ...}'::jsonb
do $$
declare j record; novo text; seg text; faltam text[] := '{}';
begin
  select valor into seg from public.segredos_internos where chave = 'cron';
  for j in select jobid, jobname, command from cron.job where command like '%/functions/v1/%' loop
    if j.command like '%x-cron-secret%' then
      novo := regexp_replace(j.command, '"x-cron-secret"\s*:\s*"[^"]*"', '"x-cron-secret": "' || seg || '"');
    else
      novo := regexp_replace(j.command, '"Content-Type"\s*:\s*"application/json"', '"Content-Type": "application/json", "x-cron-secret": "' || seg || '"', 'i');
    end if;
    if novo = j.command and j.command not like '%x-cron-secret%' then
      faltam := faltam || j.jobname;
    else
      perform cron.alter_job(j.jobid, command := novo);
    end if;
  end loop;
  if array_length(faltam, 1) > 0 then
    raise notice 'Rotinas sem cabeçalho (ajustar à mão antes de publicar as funções): %', faltam;
  end if;
end $$;

-- Conferência: todas as rotinas que chamam funções devem aparecer com tem_segredo = true.
select jobname, schedule, command like '%x-cron-secret%' as tem_segredo
from cron.job where command like '%/functions/v1/%' order by jobname;
