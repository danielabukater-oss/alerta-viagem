-- Cota das fontes gratuitas, agora também para hotéis. Bright Data (5.000/mês) e HasData (1.000 créditos: voo 15, hotel 10) são divididas entre voos e hotéis.
-- Reserva atômica, contada ANTES da chamada; sem resposta do banco a função não chama a fonte.
CREATE OR REPLACE FUNCTION public.fonte_voo_reserve(p_fonte text, p_bloqueio text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  d date := (now() AT TIME ZONE 'UTC')::date;
  m date := date_trunc('month', now() AT TIME ZONE 'UTC')::date;
  lim_dia integer; lim_mes integer; hoje integer; mes integer;
BEGIN
  SELECT l.dia, l.mes INTO lim_dia, lim_mes FROM (VALUES
    ('brightdata', 90, 2500), ('brightdata_hotel', 70, 2000), ('kiwi', 40, 1000), ('apify', 40, 800), ('apify_cruzeiro', 2, 10), ('scrapedo', 6, 90), ('hasdata', 3, 40), ('hasdata_hotel', 2, 30)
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

-- Preços de cruzeiros por fontes gratuitas rodam todo dia (06:47 em São Paulo, antes da conferência dos alvos); a IA continua 1 vez por semana.
select cron.schedule('atualizar-cruzeiros-semanal', '47 9 * * *', $q$select public.chamar_funcao('atualizar-cruzeiros')$q$);
