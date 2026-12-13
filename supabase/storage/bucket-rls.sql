-- Idempotent setup for WEG private runtime asset storage.
-- Does NOT create application tables or alter existing auth/public schemas.
-- Run as project owner/postgres in the dedicated WEG Supabase project only.

do $$
begin
  if exists (
    select 1 from storage.buckets where id = 'weg-assets' and public = true
  ) then
    raise exception 'Refusing to continue: bucket weg-assets must remain private (public = false).';
  end if;
end $$;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'weg-assets',
  'weg-assets',
  false,
  8388608, -- 8 MiB, matches src/platform/storage.ts limit
  array['image/webp', 'application/octet-stream']
)
on conflict (id) do nothing;

alter table storage.objects enable row level security;

-- Least-privilege read policy for short-lived server-minted JWTs on /object/authenticated/.
-- Prevents ordinary user JWTs or unauthenticated callers from reading or listing bucket objects.
drop policy if exists "weg_assets_scoped_read" on storage.objects;

create policy "weg_assets_scoped_read"
on storage.objects
for select
to authenticated
using (
  bucket_id = 'weg-assets'
  and coalesce((select auth.jwt()) ->> 'weg_scope', '') = 'weg-assets:read'
  and (
    name like 'worlds/%'
    or name like 'moments/%'
  )
);
