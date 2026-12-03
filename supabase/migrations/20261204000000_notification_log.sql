-- Registro de cada aviso enviado (WhatsApp/e-mail) com a resposta do serviço, para conferir entregas.
create table if not exists public.notification_log (
  id bigserial primary key,
  created_at timestamptz not null default now(),
  user_id uuid,
  site text not null,
  alert_id uuid,
  channel text not null,
  ok boolean not null,
  reply text
);
alter table public.notification_log enable row level security;
revoke all on public.notification_log from anon, authenticated;
