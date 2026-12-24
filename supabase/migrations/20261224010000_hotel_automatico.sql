-- Acompanhamento automático de preços criado junto com o cadastro do hotel (Daniel, 23/12/2026).
-- Quando a pessoa salva um alerta próprio do mesmo hotel, o automático sai; ao editar, ele vira um alerta comum.
ALTER TABLE public.hotel_alerts ADD COLUMN IF NOT EXISTS automatico boolean NOT NULL DEFAULT false;
CREATE UNIQUE INDEX IF NOT EXISTS hotel_alerts_automatico_idx ON public.hotel_alerts (hotel_id) WHERE automatico;
