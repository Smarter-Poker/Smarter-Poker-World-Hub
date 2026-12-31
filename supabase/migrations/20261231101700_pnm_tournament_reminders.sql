-- TIER: 2   AFFECTS: Poker Near Me tournament reminders, notifications, pnm-tournament-digests job
-- IRREVERSIBLE: no
-- A player asks to be reminded about one dated tournament. The reminder is sent
-- 30 minutes before late registration closes when the club states a clock time,
-- and 60 minutes before the start when it does not. Times are the room's own.
--
-- The first reminder feature could never work: public.user_pwa_alerts stores a
-- tournament as a bigint while tournaments are keyed by uuid, nothing ever
-- wrote to it, its sender read every start as Eastern time and was not on any
-- schedule. This uses the delivery route the nearby digests already use, and the
-- same one-minute job, so no new schedule is created.
begin;
set local lock_timeout = '3s';

do $$
begin
  if to_regclass('public.pnm_tournament_reminders') is not null
    or to_regprocedure('smarter_private.pnm_queue_tournament_reminders(timestamptz)') is not null
    or to_regprocedure('smarter_private.pnm_tournament_reminder_due(date,text,text,text)') is not null
    or to_regprocedure('public.pnm_follow_alert_allowed(uuid)') is null
    or to_regprocedure('public.pnm_follow_alert_send(uuid,text,text,text,text,jsonb)') is null
    or not exists (select from cron.job where jobname = 'pnm-tournament-digests' and active and schedule = '* * * * *'
      and command = 'select smarter_private.pnm_queue_tournament_digests();')
  then raise exception 'Tournament reminder prerequisites changed'; end if;
end $$;

create table public.pnm_tournament_reminders (
  user_id uuid not null references auth.users(id) on delete cascade,
  tournament_id uuid not null references public.venue_daily_tournaments(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, tournament_id)
);
create index pnm_tournament_reminders_by_event on public.pnm_tournament_reminders (tournament_id);
alter table public.pnm_tournament_reminders enable row level security;
revoke all on public.pnm_tournament_reminders from public, anon, authenticated;
grant select, insert, delete on public.pnm_tournament_reminders to service_role;
comment on table public.pnm_tournament_reminders is
  'One row per player and dated tournament they asked to be reminded about. Written only by /api/poker/tournament-alerts; removed when sent or past.';

-- When to send, and the cut-off when the club states a clock time. A cut-off at
-- or before the start belongs to the next day; more than 12 hours is not one.
create function smarter_private.pnm_tournament_reminder_due(
  p_date date, p_start text, p_late text, p_zone text,
  out starts_at timestamptz, out closes_at timestamptz, out due_at timestamptz)
language plpgsql stable set search_path = pg_catalog, pg_temp as $$
declare
  clock constant text := '^(0?[1-9]|1[0-2]):[0-5][0-9] *(am|pm)$';
  late text := lower(trim(regexp_replace(coalesce(p_late, ''), '^until +', '', 'i')));
begin
  if p_date is null or lower(trim(coalesce(p_start, ''))) !~ clock
    or not exists (select from pg_timezone_names where name = p_zone) then return; end if;
  starts_at := (p_date + trim(p_start)::time) at time zone p_zone;
  if late ~ clock then
    closes_at := (p_date + late::time) at time zone p_zone;
    if closes_at <= starts_at then closes_at := ((p_date + 1) + late::time) at time zone p_zone; end if;
    if closes_at > starts_at + interval '12 hours' then closes_at := null; end if;
  end if;
  due_at := coalesce(closes_at - interval '30 minutes', starts_at - interval '60 minutes');
end $$;

create function smarter_private.pnm_queue_tournament_reminders(at_time timestamptz default statement_timestamp())
returns integer language plpgsql security invoker set search_path = pg_catalog, public as $$
declare
  r record;
  sent integer := 0;
begin
  if not exists (select from public.pnm_tournament_reminders) then return 0; end if;
  if not pg_try_advisory_xact_lock(hashtextextended('pnm-tournament-reminders', 0)) then return 0; end if;
  for r in
    select m.user_id, m.tournament_id, v.id as venue_id, v.name as venue_name, t.tournament_name, t.buy_in,
      trim(t.start_time) as start_time, t.late_registration, d.*, coalesce(v.timezone, t.timezone) as zone,
      (t.is_active and t.is_suppressed is not true and v.is_active and v.is_suppressed is not true) as listed
    from public.pnm_tournament_reminders m
    join public.venue_daily_tournaments t on t.id = m.tournament_id
    join public.poker_venues v on v.id = t.venue_id
    cross join lateral smarter_private.pnm_tournament_reminder_due(
      t.event_date, t.start_time, t.late_registration, coalesce(v.timezone, t.timezone)) d
    where d.due_at is null or d.due_at <= at_time
    order by d.due_at nulls first
    limit 500
    for update of m skip locked
  loop
    -- Removed first: a reminder is sent at most once, and one that is late,
    -- cancelled or unlisted is dropped rather than sent wrong.
    delete from public.pnm_tournament_reminders where user_id = r.user_id and tournament_id = r.tournament_id;
    continue when r.due_at is null or not r.listed
      or at_time >= least(r.due_at + interval '25 minutes', coalesce(r.closes_at, r.starts_at))
      or not public.pnm_follow_alert_allowed(r.user_id);
    if public.pnm_follow_alert_send(r.user_id, 'tournament-reminder:' || r.tournament_id,
      case when r.closes_at is not null then 'Late Registration Closes Soon' else 'Tournament Starts Soon' end,
      concat_ws(' ', case when r.buy_in > 0 then '$' || r.buy_in end,
        coalesce(nullif(trim(r.tournament_name), ''), 'Tournament'), 'At', r.venue_name) || '. '
        || case when r.closes_at is not null
          then 'Late Registration Closes At ' || to_char(r.closes_at at time zone r.zone, 'FMHH12:MI AM') || '.'
          else 'Starts At ' || to_char(r.starts_at at time zone r.zone, 'FMHH12:MI AM') || '.'
            || coalesce(' Late Registration: ' || nullif(trim(r.late_registration), '') || '.', '') end
        || ' Confirm With The Room.',
      '/hub/venues/' || r.venue_id, jsonb_build_object('tournament_id', r.tournament_id, 'venue_id', r.venue_id)
    ) is not null then sent := sent + 1; end if;
  end loop;
  return sent;
end $$;
revoke all on function smarter_private.pnm_tournament_reminder_due(date,text,text,text) from public, anon, authenticated, service_role;
revoke all on function smarter_private.pnm_queue_tournament_reminders(timestamptz) from public, anon, authenticated, service_role;

-- periodic-work: joins the existing one-minute PNM producer; no new job.
select cron.alter_job(job_id := jobid, command :=
  'select smarter_private.pnm_queue_tournament_digests(); select smarter_private.pnm_queue_tournament_reminders();')
from cron.job where jobname = 'pnm-tournament-digests';

do $$
begin
  if (select count(*) from cron.job where jobname = 'pnm-tournament-digests' and active and schedule = '* * * * *'
        and command like '%pnm_queue_tournament_digests();%pnm_queue_tournament_reminders();') <> 1
    or has_table_privilege('authenticated', 'public.pnm_tournament_reminders', 'select')
    or has_function_privilege('authenticated', 'smarter_private.pnm_queue_tournament_reminders(timestamptz)', 'execute')
    or smarter_private.pnm_queue_tournament_reminders() <> 0
  then raise exception 'Tournament reminder post-apply check failed'; end if;
end $$;
commit;
