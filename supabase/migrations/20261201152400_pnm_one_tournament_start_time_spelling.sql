-- One spelling of a tournament start time (2026-12-01).
-- Root cause: sources spell the same clock time differently ("4PM",
-- "4:00PM", "6:00 PM"). start_time is part of venue_daily_tournaments'
-- upsert key, so the same event read from two sources (a venue PDF and
-- PokerAtlas) landed as two active rows and players saw it twice.
-- Fix: every write is put in the dominant spelling, H:MMAM / H:MMPM, before
-- the unique key is checked; the 36 live duplicates are retired and the
-- other 35 live rows respelled.

create or replace function public.pnm_canonical_start_time(raw text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when m is null then raw
    else (m[1]::int)::text || ':' || coalesce(m[2], '00') || upper(m[3]) || 'M'
  end
  from (select regexp_match(raw, '^\s*(1[0-2]|0?[1-9])(?::([0-5][0-9]))?\s*([AaPp])\.?\s*[Mm]\.?\s*$') as m) s
$$;

create or replace function public.pnm_vdt_canonical_start_time()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.start_time := public.pnm_canonical_start_time(new.start_time);
  return new;
end;
$$;

revoke all on function public.pnm_canonical_start_time(text) from public, anon, authenticated;
revoke all on function public.pnm_vdt_canonical_start_time() from public, anon, authenticated;
grant execute on function public.pnm_canonical_start_time(text) to service_role;

-- Retire live rows whose canonical twin is already live.
update public.venue_daily_tournaments v
   set is_active = false, updated_at = now()
 where v.is_active
   and public.pnm_canonical_start_time(v.start_time) <> v.start_time
   and exists (
     select 1 from public.venue_daily_tournaments t
      where t.is_active and t.id <> v.id
        and t.venue_id is not distinct from v.venue_id
        and t.venue_name is not distinct from v.venue_name
        and t.day_of_week is not distinct from v.day_of_week
        and t.event_date is not distinct from v.event_date
        and t.buy_in is not distinct from v.buy_in
        and t.game_type is not distinct from v.game_type
        and t.start_time = public.pnm_canonical_start_time(v.start_time));

-- Respell the remaining live rows where no row (live or retired) holds the key.
update public.venue_daily_tournaments v
   set start_time = public.pnm_canonical_start_time(v.start_time), updated_at = now()
 where v.is_active
   and public.pnm_canonical_start_time(v.start_time) <> v.start_time
   and not exists (
     select 1 from public.venue_daily_tournaments t
      where t.id <> v.id
        and t.venue_id is not distinct from v.venue_id
        and t.venue_name is not distinct from v.venue_name
        and t.day_of_week is not distinct from v.day_of_week
        and t.event_date is not distinct from v.event_date
        and t.buy_in is not distinct from v.buy_in
        and t.game_type is not distinct from v.game_type
        and t.start_time = public.pnm_canonical_start_time(v.start_time));

create trigger trg_pnm_vdt_canonical_start_time
before insert or update of start_time on public.venue_daily_tournaments
for each row execute function public.pnm_vdt_canonical_start_time();
