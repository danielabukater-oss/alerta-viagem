-- Cadastro de hotel: cota de 12 buscas por dia e 90 por mês (segue dentro das 240 do mês, divididas com os voos).
CREATE OR REPLACE FUNCTION public.serpapi_hotel_reserve()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  d date := (now() AT TIME ZONE 'UTC')::date;
  m date := date_trunc('month', now() AT TIME ZONE 'UTC')::date;
  hoje integer; mes integer; total integer;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('serpapi_shared_quota'));
  IF EXISTS (SELECT 1 FROM public.api_usage WHERE provider='serpapi' AND blocked_until > d) THEN RETURN jsonb_build_object('allowed',false,'reason','blocked'); END IF;
  SELECT coalesce(sum(count) FILTER (WHERE provider='serpapi_hotel' AND day=d),0), coalesce(sum(count) FILTER (WHERE provider='serpapi_hotel'),0), coalesce(sum(count),0)
    INTO hoje, mes, total FROM public.api_usage WHERE provider IN ('serpapi','serpapi_hotel') AND day >= m;
  IF hoje >= 12 OR mes >= 90 OR total >= 240 THEN RETURN jsonb_build_object('allowed',false,'reason','limit'); END IF;
  INSERT INTO public.api_usage(provider, day, count) VALUES ('serpapi_hotel', d, 1) ON CONFLICT (provider, day) DO UPDATE SET count = api_usage.count + 1;
  RETURN jsonb_build_object('allowed',true);
END;
$$;
