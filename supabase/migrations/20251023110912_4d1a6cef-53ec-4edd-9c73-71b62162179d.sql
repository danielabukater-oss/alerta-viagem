-- Dropar trigger e função, depois recriar com search_path correto
DROP TRIGGER IF EXISTS update_flight_alerts_updated_at ON public.flight_alerts;
DROP FUNCTION IF EXISTS public.update_updated_at_column();

-- Recriar função com search_path seguro
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER 
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

-- Recriar trigger
CREATE TRIGGER update_flight_alerts_updated_at
BEFORE UPDATE ON public.flight_alerts
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at_column();
