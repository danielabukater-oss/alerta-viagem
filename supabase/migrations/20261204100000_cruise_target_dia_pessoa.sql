-- Cruzeiros: preço-alvo "por dia e por pessoa" (preço por pessoa ÷ noites), igual ao que os cartões mostram.
alter table public.cruise_alerts drop constraint if exists cruise_alerts_target_basis_check;
alter table public.cruise_alerts add constraint cruise_alerts_target_basis_check
  check (target_basis in ('dia_pessoa','pessoa','cabine','total'));
alter table public.cruise_alerts alter column target_basis set default 'dia_pessoa';
