-- Números do robô CallMeBot (WhatsApp) atualizados pelo PRÓPRIO SITE, de 5 em 5 minutos,
-- gastando o mínimo de espaço no banco (pedido do Daniel):
-- um único pg_cron "callmebot" (*/5) chama callmebot_rodar(), que
--   1) callmebot_processar(): lê a resposta pedida 5 min antes, APAGA-A de net._http_response e atualiza
--      app_settings.callmebot_numeros, que o passo a passo do WhatsApp mostra (src/lib/callmebot.ts);
--   2) callmebot_buscar(): pede UMA página oficial da CallMeBot via pg_net (~250 KB, apagada na rodada seguinte);
--   3) limpa o histórico desse job em cron.job_run_details (senão cresce ~100 KB/dia para sempre).
-- Espaço que fica: só a linha app_settings.callmebot_numeros (~2 KB).
-- Regra da CallMeBot: quando o robô está cheio, a página mostra "+34*********" e
-- "The bot is currently full"; quando há vaga, mostra o número. Só entra número lido
-- em "bot phone number <número>" (nunca exemplos como +34 123 123 123).
-- Idempotente: pode rodar de novo.

create table if not exists public.callmebot_pedidos (
  id bigint primary key,           -- id do pedido no pg_net
  url text not null,
  criado_em timestamptz not null default now()
);
alter table public.callmebot_pedidos enable row level security; -- sem políticas: só o banco usa

create or replace function public.callmebot_formatar(d text) returns text
language sql immutable as $$
  select case when length(d) = 11 and left(d, 2) = '34'
    then '+34 ' || substr(d,3,3) || ' ' || substr(d,6,2) || ' ' || substr(d,8,2) || ' ' || substr(d,10,2)
    else '+' || d end
$$;

create or replace function public.callmebot_buscar() returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  -- pedidos sem resposta há mais de 1 hora: descarta (e a resposta, se chegou atrasada)
  begin delete from net._http_response where id in (select id from public.callmebot_pedidos where criado_em < now() - interval '1 hour');
  exception when others then null; end;
  delete from public.callmebot_pedidos where criado_em < now() - interval '1 hour';
  insert into public.callmebot_pedidos (id, url)
  values (net.http_get('https://www.callmebot.com/blog/free-api-whatsapp-messages/', timeout_milliseconds := 20000),
          'https://www.callmebot.com/blog/free-api-whatsapp-messages/');
end $$;

create or replace function public.callmebot_processar() returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare
  v jsonb; lista jsonb; paginas jsonb; ant jsonb;
  r record; d text; cheia boolean; achou text; mudou boolean := false; lidas int := 0;
  item jsonb; idx int; novo_estado jsonb;
begin
  select value into v from public.app_settings where key = 'callmebot_numeros';
  v := coalesce(v, '{}'::jsonb);
  lista := coalesce(v->'numeros', '[]'::jsonb);
  paginas := coalesce(v->'paginas', '{}'::jsonb);

  for r in
    select p.id, p.url, h.status_code, h.content
    from public.callmebot_pedidos p join net._http_response h on h.id = p.id
    order by p.id
  loop
    delete from public.callmebot_pedidos where id = r.id;
    begin delete from net._http_response where id = r.id; exception when others then null; end;
    if r.status_code is distinct from 200 or r.content is null then continue; end if;
    lidas := lidas + 1;
    cheia := r.content ilike '%currently full%';
    achou := (regexp_match(r.content, 'bot phone number\s*(?:<[^>]*>\s*)*\+?\s*([0-9][0-9 .-]{7,20}[0-9])', 'i'))[1];
    d := nullif(regexp_replace(coalesce(achou, ''), '\D', '', 'g'), '');
    ant := paginas->r.url;
    novo_estado := jsonb_build_object('estado', case when d is not null then 'numero' else 'mascarado' end,
                                      'numero', d, 'cheia', cheia, 'lido_em', now());

    if d is not null then
      -- número visível na página
      idx := (select i - 1 from jsonb_array_elements(lista) with ordinality e(x, i)
              where regexp_replace(x->>'numero', '\D', '', 'g') = d limit 1);
      if idx is null then
        lista := lista || jsonb_build_array(jsonb_build_object(
          'numero', public.callmebot_formatar(d), 'fonte', r.url, 'visto_em', current_date,
          'situacao', case when cheia then 'sem_aviso' else 'disponivel' end,
          'obs', 'site: número publicado pela CallMeBot'));
        mudou := true;
      elsif not cheia and coalesce(ant->>'estado', '') = 'mascarado' and lista->idx->>'situacao' = 'cheio' then
        -- a página estava com o número escondido e voltou a mostrar: há vagas de novo
        lista := jsonb_set(lista, array[idx::text], (lista->idx) || jsonb_build_object(
          'situacao', 'disponivel', 'visto_em', current_date, 'fonte', r.url,
          'obs', 'site: CallMeBot voltou a mostrar o número (vagas liberadas)'));
        mudou := true;
      end if;
    elsif cheia and ant->>'estado' = 'numero' and ant->>'numero' is not null then
      -- a página mostrava um número e agora diz cheio: marca esse número como cheio
      idx := (select i - 1 from jsonb_array_elements(lista) with ordinality e(x, i)
              where regexp_replace(x->>'numero', '\D', '', 'g') = ant->>'numero' limit 1);
      if idx is not null and lista->idx->>'situacao' <> 'cheio' then
        lista := jsonb_set(lista, array[idx::text], (lista->idx) || jsonb_build_object(
          'situacao', 'cheio', 'obs', 'site: CallMeBot passou a dizer que está cheio'));
        mudou := true;
      end if;
    end if;
    paginas := paginas || jsonb_build_object(r.url, novo_estado);
  end loop;

  if lidas = 0 then return jsonb_build_object('lidas', 0); end if;

  -- ordem: disponível, sem aviso, cheio (mais recentes primeiro); no máximo 6
  select coalesce(jsonb_agg(x order by case x->>'situacao' when 'disponivel' then 0 when 'sem_aviso' then 1 else 2 end,
                                     x->>'visto_em' desc nulls last), '[]'::jsonb)
    into lista
  from (select x from jsonb_array_elements(lista) x
        order by case x->>'situacao' when 'disponivel' then 0 when 'sem_aviso' then 1 else 2 end,
                 x->>'visto_em' desc nulls last limit 6) s;

  insert into public.app_settings (key, value, updated_at)
  values ('callmebot_numeros', v || jsonb_build_object('numeros', lista, 'paginas', paginas, 'atualizado_em', now(),
          'ultima_mudanca', case when mudou then to_jsonb(now()) else v->'ultima_mudanca' end), now())
  on conflict (key) do update set value = excluded.value, updated_at = now();

  return jsonb_build_object('lidas', lidas, 'mudou', mudou, 'numeros', lista);
end $$;

create or replace function public.callmebot_rodar() returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  perform public.callmebot_processar();
  perform public.callmebot_buscar();
  begin
    delete from cron.job_run_details
    where jobid in (select jobid from cron.job where jobname like 'callmebot%') and start_time < now() - interval '1 hour';
  exception when others then null; end;
end $$;

revoke all on function public.callmebot_buscar() from public, anon, authenticated;
revoke all on function public.callmebot_processar() from public, anon, authenticated;
revoke all on function public.callmebot_rodar() from public, anon, authenticated;

select cron.unschedule(jobname) from cron.job where jobname in ('callmebot', 'callmebot-buscar', 'callmebot-processar');
select cron.schedule('callmebot', '*/5 * * * *', 'select public.callmebot_rodar()');
