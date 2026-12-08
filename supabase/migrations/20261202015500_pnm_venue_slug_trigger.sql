-- Poker Near Me URL slug generator, backfill, and guard trigger (2026-12-02).
-- Root cause: 44 active listed rooms had slug IS NULL, forcing numeric ID URLs.
-- Fix: deterministic slug generator + backfill + BEFORE INSERT/UPDATE trigger
-- on public.poker_venues so every active listed room carries a clean URL slug.

create or replace function public.pnm_generate_venue_slug(v_name text, v_city text)
returns text
language sql
immutable
set search_path = ''
as $$
  with parts as (
    select
      lower(regexp_replace(regexp_replace(replace(replace(coalesce(v_name, ''), '''', ''), '’', ''), '[^a-zA-Z0-9]+', '-', 'g'), '(^-|-$)', '', 'g')) as n_slug,
      lower(regexp_replace(regexp_replace(replace(replace(coalesce(v_city, ''), '''', ''), '’', ''), '[^a-zA-Z0-9]+', '-', 'g'), '(^-|-$)', '', 'g')) as c_slug
  )
  select case
    when n_slug = '' then null
    when c_slug <> '' and position(c_slug in n_slug) = 0 then n_slug || '-' || c_slug
    else n_slug
  end
  from parts
$$;

create or replace function public.pnm_ensure_venue_slug()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  candidate text;
begin
  if new.is_active is true
     and coalesce(new.is_suppressed, false) is false
     and (new.slug is null or btrim(new.slug) = '')
     and coalesce(btrim(new.name), '') <> '' then
    candidate := public.pnm_generate_venue_slug(new.name, new.city);
    if candidate is not null then
      if exists (
        select 1 from public.poker_venues existing
         where existing.slug = candidate
           and existing.id is distinct from new.id
      ) then
        candidate := candidate || '-' || coalesce(new.id::text, floor(extract(epoch from now()))::bigint::text);
      end if;
      new.slug := candidate;
    end if;
  end if;
  return new;
end;
$$;

revoke all on function public.pnm_generate_venue_slug(text, text) from public, anon, authenticated;
revoke all on function public.pnm_ensure_venue_slug() from public, anon, authenticated;
grant execute on function public.pnm_generate_venue_slug(text, text) to service_role;

update public.poker_venues v
   set slug = public.pnm_generate_venue_slug(v.name, v.city)
 where v.is_active = true
   and coalesce(v.is_suppressed, false) = false
   and (v.slug is null or btrim(v.slug) = '')
   and v.id <> 3485
   and public.pnm_generate_venue_slug(v.name, v.city) is not null
   and not exists (
     select 1 from public.poker_venues other
      where other.id <> v.id
        and other.slug = public.pnm_generate_venue_slug(v.name, v.city)
   );

create trigger trg_pnm_ensure_venue_slug
before insert or update of name, city, slug, is_active, is_suppressed on public.poker_venues
for each row execute function public.pnm_ensure_venue_slug();
