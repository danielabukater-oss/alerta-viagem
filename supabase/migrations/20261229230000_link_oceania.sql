-- A busca da Oceania mudou de endereço (find-a-cruise dava 404; o novo está no menu do site, 29/12/2026).
update public.app_settings set value = jsonb_set(
  jsonb_set(value, '{urls}', (select jsonb_agg(case when u = 'https://www.oceaniacruises.com/find-a-cruise' then 'https://www.oceaniacruises.com/cruise-finder' else u end) from jsonb_array_elements_text(value->'urls') u)),
  '{status}', coalesce(value->'status', '{}'::jsonb) - 'https://www.oceaniacruises.com/find-a-cruise')
where key = 'links_cruzeiros' and jsonb_typeof(value->'urls') = 'array';
