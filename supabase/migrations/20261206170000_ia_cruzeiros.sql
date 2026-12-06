-- Limites e contador da IA dos cruzeiros (função atualizar-cruzeiros). A rotina semanal fica em docs/sql/cruzeiros_ia.sql.
insert into public.app_settings (key, value, updated_at)
values ('ia_cruzeiros', '{"mes":"","gemini":0,"lovable":0,"limite_gemini":20,"limite_lovable":4,"max_paginas":3,"modelo_gemini":"gemini-flash-lite-latest","modelo_lovable":"google/gemini-2.5-flash","ultima":null,"resumo":null}'::jsonb, now())
on conflict (key) do nothing;
