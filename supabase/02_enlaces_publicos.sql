-- =====================================================================
-- Enlaces públicos con QR para compartir informes emitidos.
-- Ejecutar en Supabase > SQL Editor > New query > Run (después de schema.sql).
-- Es idempotente: se puede volver a ejecutar sin perder datos.
-- =====================================================================

create table if not exists public.public_links (
  id uuid primary key default gen_random_uuid(),
  -- Token difícil de adivinar (40 caracteres hexadecimales)
  token text not null unique default (replace(gen_random_uuid()::text, '-', '') || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  footprint_id uuid not null references public.footprints (id) on delete cascade,
  -- null = siempre la última versión emitida; con valor = esa versión fija
  version_id uuid references public.footprint_versions (id) on delete cascade,
  label text,
  active boolean not null default true,
  views integer not null default 0,
  last_viewed_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists public_links_footprint_idx on public.public_links (footprint_id);

alter table public.public_links enable row level security;
drop policy if exists "enlaces propios" on public.public_links;
create policy "enlaces propios" on public.public_links for all using (owner_id = auth.uid())
  with check (
    owner_id = auth.uid()
    and exists (select 1 from public.footprints f where f.id = footprint_id and f.owner_id = auth.uid())
    and (version_id is null or exists (select 1 from public.footprint_versions v where v.id = version_id and v.footprint_id = public_links.footprint_id and v.owner_id = auth.uid()))
  );

-- Lectura pública: solo devuelve la versión emitida de un enlace activo.
-- Quita del cliente los datos internos (notas y contacto) y cuenta la visita.
create or replace function public.get_public_report(p_token text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  l public.public_links;
  v public.footprint_versions;
  latest int;
begin
  if p_token is null or length(p_token) < 20 then return null; end if;
  select * into l from public.public_links where token = p_token and active;
  if not found then return null; end if;
  if l.version_id is not null then
    select * into v from public.footprint_versions where id = l.version_id;
  else
    select * into v from public.footprint_versions where footprint_id = l.footprint_id order by version desc limit 1;
  end if;
  if not found then return null; end if;
  select max(version) into latest from public.footprint_versions where footprint_id = l.footprint_id;
  update public.public_links set views = views + 1, last_viewed_at = now() where id = l.id;
  return jsonb_build_object(
    'version', v.version, 'created_at', v.created_at, 'note', v.note, 'totals', v.totals,
    'latest_version', latest, 'footprint_id', v.footprint_id, 'fixed', l.version_id is not null,
    'data', v.data #- '{client,notes}' #- '{client,contact_email}' #- '{client,contact_name}' #- '{client,owner_id}'
  );
end $$;

revoke all on function public.get_public_report(text) from public;
grant execute on function public.get_public_report(text) to anon, authenticated;
