-- Canal do aviso por alerta de cruzeiro (nulo = padrão do perfil), como em Passagens e Hotéis.
alter table public.cruise_alerts add column if not exists notify_channel text
  check (notify_channel is null or notify_channel in ('email','whatsapp','both'));
