-- Preço-alvo de passagem igual ao de hotel: unitário (por pessoa) ou total (todos os passageiros).
alter table public.flight_alerts
  add column if not exists target_type text not null default 'pessoa',
  add column if not exists passengers int not null default 1;
alter table public.flight_alerts drop constraint if exists flight_alerts_target_type_check;
alter table public.flight_alerts add constraint flight_alerts_target_type_check check (target_type in ('pessoa','total'));
alter table public.flight_alerts drop constraint if exists flight_alerts_passengers_check;
alter table public.flight_alerts add constraint flight_alerts_passengers_check check (passengers between 1 and 9);
