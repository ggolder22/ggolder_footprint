-- Huella hídrica (ISO 14046). Ejecutar una vez en Supabase → SQL Editor, después de schema.sql.
-- Se puede volver a ejecutar sin perder datos.

-- 1. Nuevo tipo de huella: 'hidrica'
alter table public.footprints drop constraint if exists footprints_type_check;
alter table public.footprints add constraint footprints_type_check
  check (type in ('organizacion', 'evento', 'producto', 'hidrica'));

-- 2. Magnitud de cada factor de la biblioteca:
--    'co2e' = kgCO₂e por unidad de actividad (huellas de carbono)
--    'agua' = litros de agua consumida por unidad de actividad (huella hídrica)
alter table public.factors add column if not exists magnitude text not null default 'co2e';
alter table public.factors drop constraint if exists factors_magnitude_check;
alter table public.factors add constraint factors_magnitude_check check (magnitude in ('co2e', 'agua'));
