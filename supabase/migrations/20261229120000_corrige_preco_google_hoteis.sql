-- Preços do "Google Hotéis" gravados em 28 e 29/12/2026 podiam estar divididos duas vezes pelas noites e sem as crianças,
-- com link de anúncio que vence. Tira só essas leituras (a próxima verificação grava as certas) e refaz os alertas afetados.
with afetados as (
  select a.id,
    coalesce((select jsonb_agg(o) from jsonb_array_elements(a.last_result->'ofertas') o where o->>'source' not like '%(Google Hotéis%'), '[]'::jsonb) as limpas
  from public.hotel_alerts a
  where jsonb_typeof(a.last_result->'ofertas') = 'array'
    and exists (select 1 from jsonb_array_elements(a.last_result->'ofertas') o where o->>'source' like '%(Google Hotéis%')
)
update public.hotel_alerts a set
  last_result = jsonb_set(a.last_result, '{ofertas}', f.limpas),
  last_price = (select min((o->>'price_total')::numeric) from jsonb_array_elements(f.limpas) o where o->>'price_total' is not null),
  -- Avisado com base nesse preço: volta a vigiar e pode avisar de novo, agora com preço e link certos.
  status = case when a.status = 'triggered' and a.last_notified_at >= '2026-12-28 22:00-03' then 'active' else a.status end,
  last_notified_price = case when a.last_notified_at >= '2026-12-28 22:00-03' then null else a.last_notified_price end,
  last_notified_at = case when a.last_notified_at >= '2026-12-28 22:00-03' then null else a.last_notified_at end,
  next_check_at = now() + interval '15 minutes' -- depois que as funções novas estiverem no ar
from afetados f where f.id = a.id;

delete from public.hotel_price_history where source like '%(Google Hotéis%' and checked_at >= '2026-12-28 00:00-03';
