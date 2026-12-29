-- Consultor de viagem ("Consultar IA"): guarda as respostas (12 h por pessoa) e as buscas públicas em comum (user_id nulo).
-- Só o servidor lê e grava; some sozinho em 14 dias.
create table if not exists public.consultas_ia (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  chave text not null,
  dados jsonb,
  criado_em timestamptz not null default now()
);
create index if not exists consultas_ia_busca on public.consultas_ia (chave, criado_em desc);
create index if not exists consultas_ia_dono on public.consultas_ia (user_id, criado_em desc);
alter table public.consultas_ia enable row level security;
revoke all on public.consultas_ia from anon, authenticated;
grant all on public.consultas_ia to service_role;

-- Cotas: Bright Data (5.000/mês) dividida entre hotéis (3.700) e agenda de eventos da IA (1.100, 3 buscas por consulta).
CREATE OR REPLACE FUNCTION public.fonte_voo_reserve(p_fonte text, p_bloqueio text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  d date := (now() AT TIME ZONE 'UTC')::date;
  m date := date_trunc('month', now() AT TIME ZONE 'UTC')::date;
  lim_dia integer; lim_mes integer; hoje integer; mes integer;
BEGIN
  SELECT l.dia, l.mes INTO lim_dia, lim_mes FROM (VALUES
    ('brightdata_hotel', 110, 3700), ('brightdata_ia', 90, 1100), ('gemini_ia', 60, 1200), ('kiwi', 40, 1000), ('apify', 40, 800), ('apify_cruzeiro', 2, 10), ('scrapedo', 6, 90), ('hasdata', 4, 55), ('hasdata_hotel', 1, 10)
  ) AS l(fonte, dia, mes) WHERE l.fonte = p_fonte;
  IF lim_dia IS NULL THEN RAISE EXCEPTION 'Fonte desconhecida'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('fonte_voo_' || p_fonte));
  IF p_bloqueio IS NOT NULL THEN
    IF p_bloqueio NOT IN ('monthly_limit','unauthorized','rate_limit') THEN RAISE EXCEPTION 'Motivo desconhecido'; END IF;
    INSERT INTO public.api_usage(provider, day, blocked_until, block_reason)
      VALUES (p_fonte, d, CASE WHEN p_bloqueio = 'monthly_limit' THEN (m + interval '1 month')::date ELSE d + 1 END, p_bloqueio)
      ON CONFLICT (provider, day) DO UPDATE SET blocked_until = excluded.blocked_until, block_reason = excluded.block_reason;
    RETURN jsonb_build_object('allowed', false, 'reason', p_bloqueio);
  END IF;
  IF EXISTS (SELECT 1 FROM public.api_usage WHERE provider = p_fonte AND blocked_until > d) THEN RETURN jsonb_build_object('allowed', false, 'reason', 'blocked'); END IF;
  SELECT coalesce(sum(count) FILTER (WHERE day = d), 0), coalesce(sum(count), 0) INTO hoje, mes FROM public.api_usage WHERE provider = p_fonte AND day >= m;
  IF hoje >= lim_dia THEN RETURN jsonb_build_object('allowed', false, 'reason', 'daily_limit'); END IF;
  IF mes >= lim_mes THEN RETURN jsonb_build_object('allowed', false, 'reason', 'monthly_limit'); END IF;
  INSERT INTO public.api_usage(provider, day, count) VALUES (p_fonte, d, 1) ON CONFLICT (provider, day) DO UPDATE SET count = api_usage.count + 1;
  RETURN jsonb_build_object('allowed', true);
END;
$$;
REVOKE ALL ON FUNCTION public.fonte_voo_reserve(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fonte_voo_reserve(text, text) TO service_role;

