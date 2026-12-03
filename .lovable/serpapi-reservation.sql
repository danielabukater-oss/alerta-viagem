-- Pending: apply with the migration tool after its database connection is available.
CREATE TABLE public.api_usage (
  provider text NOT NULL,
  day date NOT NULL,
  count integer NOT NULL DEFAULT 0,
  account_checked_at timestamptz,
  account_lease_until timestamptz,
  blocked_until date,
  block_reason text,
  PRIMARY KEY (provider, day)
);
GRANT ALL ON public.api_usage TO service_role;
REVOKE ALL ON public.api_usage FROM anon, authenticated;
ALTER TABLE public.api_usage ENABLE ROW LEVEL SECURITY;
CREATE POLICY service_role_only ON public.api_usage FOR ALL TO service_role USING (true) WITH CHECK (true);
ALTER TABLE public.flight_alerts ADD COLUMN IF NOT EXISTS last_serpapi_at timestamptz;
ALTER TABLE public.flight_alerts ADD COLUMN IF NOT EXISTS serpapi_status text;
CREATE OR REPLACE FUNCTION public.serpapi_reserve(p_action text, p_alert_id uuid DEFAULT NULL, p_daily_alert boolean DEFAULT false, p_reason text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  d date := (now() AT TIME ZONE 'UTC')::date;
  m date := date_trunc('month', now() AT TIME ZONE 'UTC')::date;
  next_m date := (m + interval '1 month')::date;
  u public.api_usage%ROWTYPE;
  total integer;
  blocked text;
  last_attempt timestamptz;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('serpapi_shared_quota'));
  INSERT INTO public.api_usage(provider, day) VALUES ('serpapi', d) ON CONFLICT DO NOTHING;
  SELECT * INTO u FROM public.api_usage WHERE provider='serpapi' AND day=d FOR UPDATE;
  SELECT block_reason INTO blocked FROM public.api_usage WHERE provider='serpapi' AND blocked_until > d ORDER BY day DESC LIMIT 1;
  SELECT coalesce(sum(count),0) INTO total FROM public.api_usage WHERE provider='serpapi' AND day >= m AND day < next_m;
  IF p_action='block' THEN
    IF p_reason NOT IN ('monthly_limit','unauthorized','rate_limit') OR p_reason IS NULL THEN RAISE EXCEPTION 'Invalid block reason'; END IF;
    UPDATE public.api_usage SET blocked_until=CASE WHEN p_reason='rate_limit' THEN d + 1 ELSE next_m END, block_reason=p_reason, account_lease_until=NULL WHERE provider='serpapi' AND day=d;
    RETURN jsonb_build_object('allowed',false,'reason',p_reason);
  END IF;
  IF blocked IS NOT NULL OR total >= 240 THEN RETURN jsonb_build_object('allowed',false,'reason',coalesce(blocked,'monthly_limit')); END IF;
  IF p_action='account_ok' THEN
    UPDATE public.api_usage SET account_checked_at=now(),account_lease_until=NULL WHERE provider='serpapi' AND day=d;
    RETURN jsonb_build_object('allowed',true);
  END IF;
  IF p_action='account' THEN
    IF u.account_checked_at IS NOT NULL THEN RETURN jsonb_build_object('allowed',true,'check_account',false); END IF;
    IF u.account_lease_until > now() THEN RETURN jsonb_build_object('allowed',false,'reason','account_pending'); END IF;
    -- Exactly one account attempt per UTC day, even if the provider times out.
    UPDATE public.api_usage SET account_lease_until=((d+1)::timestamp AT TIME ZONE 'UTC') WHERE provider='serpapi' AND day=d;
    RETURN jsonb_build_object('allowed',true,'check_account',true);
  END IF;
  IF p_action='status' THEN RETURN jsonb_build_object('allowed',true); END IF;
  IF p_action <> 'search' THEN RAISE EXCEPTION 'Invalid action'; END IF;
  IF u.account_checked_at IS NULL THEN RETURN jsonb_build_object('allowed',false,'reason','account_pending'); END IF;
  IF u.count >= 8 THEN RETURN jsonb_build_object('allowed',false,'reason','daily_limit'); END IF;
  IF p_alert_id IS NOT NULL THEN
    SELECT last_serpapi_at INTO last_attempt FROM public.flight_alerts WHERE id=p_alert_id FOR UPDATE;
    IF NOT FOUND THEN RETURN jsonb_build_object('allowed',false,'reason','alert_missing'); END IF;
    IF p_daily_alert AND (last_attempt AT TIME ZONE 'UTC')::date = d THEN RETURN jsonb_build_object('allowed',false,'reason','alert_daily_limit'); END IF;
    UPDATE public.flight_alerts SET last_serpapi_at=now() WHERE id=p_alert_id;
  END IF;
  UPDATE public.api_usage SET count=count+1 WHERE provider='serpapi' AND day=d;
  RETURN jsonb_build_object('allowed',true);
END;
$$;
REVOKE ALL ON FUNCTION public.serpapi_reserve(text,uuid,boolean,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.serpapi_reserve(text,uuid,boolean,text) TO service_role;