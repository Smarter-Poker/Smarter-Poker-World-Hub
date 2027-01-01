-- TIER: 2   AFFECTS: poker_venues.has_tournaments, pnm-locations-refresh job
-- IRREVERSIBLE: no (the next half-hourly run sets it from the schedule again)
-- has_tournaments was only ever set to true. 90 rooms with nothing on their schedule still
-- said "Daily Tournaments", some of them for months. It now follows the schedule both ways.
-- The collectors read unflagged rooms every day too, so a room that starts again is found.
-- Rooms run by Club Commander or claimed by their owner are left to them.
set local lock_timeout = '3s';

create function smarter_private.pnm_sync_room_tournament_flag() returns integer
language plpgsql security invoker set search_path = pg_catalog, public as $$
declare changed integer;
begin
  with room as (
    select v.id, coalesce(v.has_tournaments, false) as says,
      exists (select from public.venue_daily_tournaments t where t.venue_id = v.id and t.is_active and t.is_suppressed is not true
        and (t.event_date is null or t.event_date >= current_date - 1))
      -- Or the room states a weekly schedule on its own website, read within 90 days.
      or exists (select from public.venue_tournament_schedules s where s.venue_id = v.id and s.is_recurring
        and s.updated_at > now() - interval '90 days') as lists,
      -- Two weeks with an empty schedule, so one bad read does not take the word away.
      exists (select from public.venue_daily_tournaments t where t.venue_id = v.id and t.is_suppressed is not true
        and t.event_date between current_date - 14 and current_date) as ran_lately
    from public.poker_venues v
    where v.is_active and v.is_suppressed is not true and v.canonical_venue_id is null
      and v.commander_enabled is not true and v.is_claimed is not true
      and coalesce(v.venue_type, '') not in ('tour', 'series', 'tour_stop', 'poker_tour', 'home_game', 'home_group')
  )
  update public.poker_venues v set has_tournaments = room.lists from room
  where room.id = v.id and room.says <> room.lists and (room.lists or not room.ran_lately);
  get diagnostics changed = row_count;
  return changed;
end $$;
revoke all on function smarter_private.pnm_sync_room_tournament_flag() from public, anon, authenticated, service_role;

do $$ begin
  if (select count(*) from cron.job where jobname = 'pnm-locations-refresh' and active and command like '%fn_refresh_active_poker_locations()%') <> 1
  then raise exception 'pnm-locations-refresh changed'; end if;
end $$;
-- periodic-work: joins the existing half-hourly PNM job; no new job.
select cron.alter_job(job_id := jobid, command := 'select public.fn_refresh_active_poker_locations(); select smarter_private.pnm_sync_room_tournament_flag();')
from cron.job where jobname = 'pnm-locations-refresh';
select smarter_private.pnm_sync_room_tournament_flag();
