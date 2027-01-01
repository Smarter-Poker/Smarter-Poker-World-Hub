-- TIER: 2   AFFECTS: Poker Near Me reminders and Going, pnm-tournament-digests job
-- IRREVERSIBLE: no
-- When a room changes a time or a price the collector writes a new row and retires
-- the old one. A player's reminder stayed on the retired row and was dropped without a
-- word. It now moves to the new row and the player is told what changed. A tournament
-- with no new row is given an hour to come back, and then the player is told that too.
set local lock_timeout = '3s';

do $$ begin
  if to_regprocedure('smarter_private.pnm_queue_tournament_reminders(timestamptz)') is null
    or to_regclass('public.pnm_tournament_going') is null
    or not exists (select from cron.job where jobname = 'pnm-tournament-digests' and active
      and command like '%pnm_queue_tournament_digests();%pnm_queue_tournament_reminders();')
  then raise exception 'Tournament reminder prerequisites changed'; end if;
  if md5(pg_get_functiondef('smarter_private.pnm_queue_tournament_reminders(timestamptz)'::regprocedure)) is distinct from 'fbad46085f9db06668ed507ca2d1babc'
  then raise exception 'Unexpected predecessor: pnm_queue_tournament_reminders'; end if;
end $$;

alter table public.pnm_tournament_reminders add column unlisted_since timestamptz;
alter table public.pnm_tournament_going add column unlisted_since timestamptz;
alter table public.pnm_tournament_going add column only_me boolean not null default false;
alter table public.pnm_tournament_going add column answered_at timestamptz;
grant update (only_me, answered_at) on public.pnm_tournament_going to service_role;
comment on column public.pnm_tournament_going.only_me is 'True: accepted friends do not see it either.';
comment on column public.pnm_tournament_going.answered_at is 'When the player answered, or dismissed, How Did It Go.';

-- "No Limit Hold'em 6:00PM $200 Buy In" is a template: the time and price are columns.
create function smarter_private.pnm_tournament_name(p text) returns text
language sql immutable set search_path = pg_catalog, pg_temp as $$
  select coalesce(nullif(trim(regexp_replace(coalesce(p, ''), '\s+\d{1,2}:\d{2}\s*[AP]M\s+\$[\d,]+\s+Buy[- ]?In\s*$', '', 'i')), ''), 'Tournament')
$$;

create function smarter_private.pnm_follow_moved_tournaments(at_time timestamptz default statement_timestamp())
returns integer language plpgsql security invoker set search_path = pg_catalog, public as $$
declare
  r record;
  n record;
  sent integer := 0;
  v_old text;
  v_new text;
  v_title text;
  v_body text;
begin
  if not exists (select from public.pnm_tournament_reminders) and not exists (select from public.pnm_tournament_going) then return 0; end if;
  if not pg_try_advisory_xact_lock(hashtextextended('pnm-moved-tournaments', 0)) then return 0; end if;

  -- Back on the schedule before anybody was told: nothing happened.
  update public.pnm_tournament_reminders w set unlisted_since = null from public.venue_daily_tournaments t
    where t.id = w.tournament_id and w.unlisted_since is not null and t.is_active and t.is_suppressed is not true;
  update public.pnm_tournament_going w set unlisted_since = null from public.venue_daily_tournaments t
    where t.id = w.tournament_id and w.unlisted_since is not null and t.is_active and t.is_suppressed is not true;

  for r in
    select w.user_id, w.tournament_id, min(w.created_at) as asked_at, min(w.unlisted_since) as unlisted_since,
      t.venue_id, v.name as venue_name, t.event_date, t.start_time, t.buy_in,
      smarter_private.pnm_tournament_name(t.tournament_name) as name, coalesce(v.timezone, t.timezone) as zone, d.starts_at, d.due_at
    from (select user_id, tournament_id, created_at, unlisted_since from public.pnm_tournament_reminders
          union all select user_id, tournament_id, created_at, unlisted_since from public.pnm_tournament_going) w
    join public.venue_daily_tournaments t on t.id = w.tournament_id
    join public.poker_venues v on v.id = t.venue_id
    cross join lateral smarter_private.pnm_tournament_reminder_due(t.event_date, t.start_time, t.late_registration, coalesce(v.timezone, t.timezone)) d
    where (t.is_active is not true or t.is_suppressed is true) and d.starts_at > at_time
    group by w.user_id, w.tournament_id, t.venue_id, v.name, t.event_date, t.start_time, t.buy_in, t.tournament_name, v.timezone, t.timezone, d.starts_at, d.due_at
    limit 500
  loop
    -- The same start and price under another label is the same tournament. Otherwise only
    -- a row written after the player asked can be a change: what was already listed
    -- beside it that day is a different tournament.
    select c.id, c.start_time, c.buy_in, e.starts_at,
      e.starts_at = r.starts_at and c.buy_in is not distinct from r.buy_in as same
    into n
    from public.venue_daily_tournaments c
    cross join lateral smarter_private.pnm_tournament_reminder_due(c.event_date, c.start_time, c.late_registration, r.zone) e
    where c.venue_id = r.venue_id and c.event_date = r.event_date and c.id <> r.tournament_id
      and c.is_active and c.is_suppressed is not true and e.starts_at is not null
      and ((e.starts_at = r.starts_at and c.buy_in is not distinct from r.buy_in)
        or (c.created_at > r.asked_at and (e.starts_at = r.starts_at
          or lower(smarter_private.pnm_tournament_name(c.tournament_name)) = lower(r.name))))
    order by (e.starts_at = r.starts_at and c.buy_in is not distinct from r.buy_in) desc, e.starts_at = r.starts_at desc,
      abs(extract(epoch from e.starts_at - r.starts_at)), c.created_at desc
    limit 1;

    if found then
      insert into public.pnm_tournament_reminders(user_id, tournament_id, created_at)
        select user_id, n.id, created_at from public.pnm_tournament_reminders where user_id = r.user_id and tournament_id = r.tournament_id
        on conflict do nothing;
      insert into public.pnm_tournament_going(user_id, tournament_id, created_at, only_me)
        select user_id, n.id, created_at, only_me from public.pnm_tournament_going where user_id = r.user_id and tournament_id = r.tournament_id
        on conflict do nothing;
      delete from public.pnm_tournament_reminders where user_id = r.user_id and tournament_id = r.tournament_id;
      delete from public.pnm_tournament_going where user_id = r.user_id and tournament_id = r.tournament_id;
      continue when n.same;
      v_title := case when n.starts_at <> r.starts_at then 'A Tournament Changed Its Time' else 'A Tournament Changed Its Price' end;
      v_old := to_char(r.starts_at at time zone r.zone, 'FMHH12:MI AM');
      v_new := to_char(n.starts_at at time zone r.zone, 'FMHH12:MI AM');
      v_body := r.name || ' At ' || r.venue_name || ' On ' || to_char(r.event_date, 'Dy, Mon FMDD') || '. '
        || case when n.starts_at <> r.starts_at then 'It Now Starts At ' || v_new || ', Not ' || v_old || '. ' else '' end
        || case when n.buy_in is distinct from r.buy_in and n.buy_in > 0 and r.buy_in > 0
             then 'The Buy-In Is Now $' || n.buy_in || ', Not $' || r.buy_in || '. ' else '' end
        || 'Your Plans Moved With It.';
      if public.pnm_follow_alert_allowed(r.user_id) and public.pnm_follow_alert_send(r.user_id,
        'tournament-moved:' || r.tournament_id || ':' || n.id, v_title, v_body, '/hub/poker-near-me/tournament/' || n.id,
        jsonb_build_object('tournament_id', n.id, 'venue_id', r.venue_id)) is not null then sent := sent + 1; end if;
    -- An hour, or sooner when the reminder itself would be due.
    elsif at_time >= r.due_at or at_time >= r.unlisted_since + interval '60 minutes' then
      delete from public.pnm_tournament_reminders where user_id = r.user_id and tournament_id = r.tournament_id;
      delete from public.pnm_tournament_going where user_id = r.user_id and tournament_id = r.tournament_id;
      if public.pnm_follow_alert_allowed(r.user_id) and public.pnm_follow_alert_send(r.user_id,
        'tournament-gone:' || r.tournament_id, 'A Tournament Is No Longer Listed',
        r.name || ' At ' || r.venue_name || ' On ' || to_char(r.event_date, 'Dy, Mon FMDD') || ' At '
          || to_char(r.starts_at at time zone r.zone, 'FMHH12:MI AM') || ' Is Off The Schedule. Call The Room Before You Go.',
        '/hub/venues/' || r.venue_id, jsonb_build_object('venue_id', r.venue_id)) is not null then sent := sent + 1; end if;
    elsif r.unlisted_since is null then
      update public.pnm_tournament_reminders set unlisted_since = at_time where user_id = r.user_id and tournament_id = r.tournament_id;
      update public.pnm_tournament_going set unlisted_since = at_time where user_id = r.user_id and tournament_id = r.tournament_id;
    end if;
  end loop;

  delete from public.pnm_tournament_going w using public.venue_daily_tournaments t
    where t.id = w.tournament_id and t.event_date < (at_time at time zone 'UTC')::date - 30;
  return sent;
end $$;

-- The reminder: same rules, the plain name, and it opens the tournament's own page.
create or replace function smarter_private.pnm_queue_tournament_reminders(at_time timestamptz default statement_timestamp())
returns integer language plpgsql security invoker set search_path = pg_catalog, public as $$
declare
  r record;
  sent integer := 0;
begin
  if not exists (select from public.pnm_tournament_reminders) then return 0; end if;
  if not pg_try_advisory_xact_lock(hashtextextended('pnm-tournament-reminders', 0)) then return 0; end if;
  for r in
    select m.user_id, m.tournament_id, v.id as venue_id, v.name as venue_name,
      smarter_private.pnm_tournament_name(t.tournament_name) as tournament_name, t.buy_in,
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
      concat_ws(' ', case when r.buy_in > 0 and strpos(r.tournament_name, '$') = 0 then '$' || r.buy_in end,
        r.tournament_name, 'At', r.venue_name) || '. '
        || case when r.closes_at is not null
          then 'Late Registration Closes At ' || to_char(r.closes_at at time zone r.zone, 'FMHH12:MI AM') || '.'
          else 'Starts At ' || to_char(r.starts_at at time zone r.zone, 'FMHH12:MI AM') || '.'
            || coalesce(' Late Registration: ' || nullif(trim(r.late_registration), '') || '.', '') end
        || ' Confirm With The Room.',
      '/hub/poker-near-me/tournament/' || r.tournament_id, jsonb_build_object('tournament_id', r.tournament_id, 'venue_id', r.venue_id)
    ) is not null then sent := sent + 1; end if;
  end loop;
  return sent;
end $$;

revoke all on function smarter_private.pnm_tournament_name(text) from public, anon, authenticated, service_role;
revoke all on function smarter_private.pnm_follow_moved_tournaments(timestamptz) from public, anon, authenticated, service_role;

-- periodic-work: joins the existing one-minute PNM producer, before the reminders are sent; no new job.
select cron.alter_job(job_id := jobid, command :=
  'select smarter_private.pnm_queue_tournament_digests(); select smarter_private.pnm_follow_moved_tournaments(); select smarter_private.pnm_queue_tournament_reminders();')
from cron.job where jobname = 'pnm-tournament-digests';

do $$ begin
  if (select count(*) from cron.job where jobname = 'pnm-tournament-digests' and active
        and command like '%digests();%moved_tournaments();%reminders();') <> 1
    or has_function_privilege('authenticated', 'smarter_private.pnm_follow_moved_tournaments(timestamptz)', 'execute')
    or has_table_privilege('authenticated', 'public.pnm_tournament_going', 'select')
  then raise exception 'Moved tournament post-apply check failed'; end if;
  perform smarter_private.pnm_follow_moved_tournaments();
end $$;
