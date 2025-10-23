-- Criar tabela de alertas de preços
CREATE TABLE public.flight_alerts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_email TEXT NOT NULL,
  origin TEXT NOT NULL,
  destination TEXT NOT NULL,
  departure_date DATE,
  return_date DATE,
  target_price DECIMAL(10, 2) NOT NULL,
  frequency TEXT NOT NULL DEFAULT '1h',
  max_stops TEXT DEFAULT 'any',
  checked_baggage TEXT DEFAULT 'any',
  status TEXT NOT NULL DEFAULT 'active',
  last_price DECIMAL(10, 2),
  last_checked_at TIMESTAMP WITH TIME ZONE,
  last_notified_at TIMESTAMP WITH TIME ZONE,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
  CONSTRAINT valid_status CHECK (status IN ('active', 'paused', 'triggered'))
);

-- Criar índices para melhor performance
CREATE INDEX idx_flight_alerts_status ON public.flight_alerts(status);
CREATE INDEX idx_flight_alerts_email ON public.flight_alerts(user_email);
CREATE INDEX idx_flight_alerts_next_check ON public.flight_alerts(last_checked_at) WHERE status = 'active';

-- Criar tabela de histórico de preços
CREATE TABLE public.flight_price_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  alert_id UUID NOT NULL REFERENCES public.flight_alerts(id) ON DELETE CASCADE,
  price DECIMAL(10, 2) NOT NULL,
  airline TEXT,
  stops INTEGER,
  duration_minutes INTEGER,
  source TEXT NOT NULL,
  checked_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

-- Criar índice para histórico
CREATE INDEX idx_price_history_alert ON public.flight_price_history(alert_id, checked_at DESC);

-- Função para atualizar updated_at automaticamente
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Trigger para atualizar updated_at
CREATE TRIGGER update_flight_alerts_updated_at
BEFORE UPDATE ON public.flight_alerts
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at_column();

-- Habilitar RLS (não é necessário pois não usa autenticação por usuário)
ALTER TABLE public.flight_alerts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.flight_price_history ENABLE ROW LEVEL SECURITY;

-- Políticas públicas para permitir operações (já que não temos auth de usuários)
CREATE POLICY "Allow all operations on flight_alerts"
ON public.flight_alerts
FOR ALL
TO anon, authenticated
USING (true)
WITH CHECK (true);

CREATE POLICY "Allow all operations on price_history"
ON public.flight_price_history
FOR ALL
TO anon, authenticated
USING (true)
WITH CHECK (true);
