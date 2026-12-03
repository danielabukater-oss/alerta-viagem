-- Avisos dos alertas de cruzeiro (função check-cruise-alerts): registro do último aviso e a saída mais barata
-- encontrada para alertas de busca flexível (o robô diário confere o preço dela).
alter table public.cruise_alerts
  add column if not exists last_notified_at timestamptz,
  add column if not exists last_notified_price numeric,
  add column if not exists best_sailing_id uuid references public.cruise_sailings (id) on delete set null;
