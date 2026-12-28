-- TIER: 2   AUTHOR: Codex   AFFECTS: PNM alert preferences, notifications, pg_cron
-- IRREVERSIBLE: no
-- An open browser used to be the only matcher. Explicitly armed, fixed-center
-- digests use the existing recipient gate, durable alert key and notification
-- mirror. Existing preferences, even notify_via_push=true, start disarmed.
begin;
set local lock_timeout = '3s';
do $$
begin
  if not exists (select from pg_class where oid='public.tournament_alert_preferences'::regclass and relrowsecurity)
     or to_regprocedure('public.pnm_follow_alert_allowed(uuid)') is null
     or to_regprocedure('public.pnm_follow_alert_send(uuid,text,text,text,text,jsonb)') is null
     or to_regprocedure('cron.schedule(text,text,text)') is null
     or exists (select from cron.job where jobname='pnm-tournament-digests')
     or to_regprocedure('smarter_private.pnm_arm_tournament_digest()') is not null
     or to_regprocedure('smarter_private.pnm_queue_tournament_digests(timestamptz)') is not null
  then raise exception 'PNM digest prerequisites or ownership changed'; end if;
end $$;

alter table public.tournament_alert_preferences
  add column enabled boolean not null default false,
  add column days text[] not null default '{}',
  add column distance_mi integer,
  add column center_lat double precision,
  add column center_lng double precision,
  add column push_after timestamptz,
  add constraint pnm_valid_alert_filters check (
    days <@ array['Sun','Mon','Tue','Wed','Thu','Fri','Sat']::text[]
    and cardinality(days) <= 7
    and (distance_mi is null or distance_mi between 1 and 150)
    and case when enabled and notify_via_push is true then
      not (center_lat=0 and center_lng=0) and center_lat is not null and center_lat between -90 and 90
      and center_lng is not null and center_lng between -180 and 180
      and distance_mi is not null and push_after is not null
    else center_lat is null and center_lng is null and push_after is null end
  );
create index pnm_digests_armed on public.tournament_alert_preferences (push_after,user_id)
  where enabled and notify_via_push is true;

create function smarter_private.pnm_arm_tournament_digest()
returns trigger language plpgsql security definer set search_path = public, extensions as $$
begin
  if tg_op='UPDATE' and new.user_id is distinct from old.user_id then
    raise exception 'Tournament alert owner cannot change';
  end if;
  if tg_op<>'DELETE' then
    if not new.enabled or new.notify_via_push is not true then
      new.center_lat := null;
      new.center_lng := null;
      new.push_after := null;
    else
      new.push_after := clock_timestamp() + interval '90 seconds';
    end if;
    if tg_op='UPDATE' and
      row(new.enabled,new.notify_via_push,new.center_lat,new.center_lng,new.distance_mi,new.days,
          new.preferred_formats,new.min_buyin,new.max_buyin,new.venues_filter)
      is not distinct from
      row(old.enabled,old.notify_via_push,old.center_lat,old.center_lng,old.distance_mi,old.days,
          old.preferred_formats,old.min_buyin,old.max_buyin,old.venues_filter)
    then
      new.push_after := old.push_after;
      return new;
    end if;
  end if;
  if tg_op<>'INSERT' and old.push_after is not null then
    update public.push_outbox o set status='skipped', failure_reason='pnm_tournament_preferences_changed'
    from public.pnm_follow_alert_deliveries d
    where d.user_id=old.user_id and d.alert_key like 'tournament-digest:%'
      and o.recipient_user_id=d.user_id and o.related_entity_id=d.notification_id
      and o.status='pending' and o.event='pnm_follow_update';
  end if;
  if tg_op='DELETE' then return old; end if;
  return new;
end $$;
revoke all on function smarter_private.pnm_arm_tournament_digest() from public, anon, authenticated, service_role;
create trigger pnm_arm_tournament_digest before insert or update or delete
  on public.tournament_alert_preferences for each row execute function smarter_private.pnm_arm_tournament_digest();

-- This job is a producer only. Push dispatch still applies the recipient's
-- quiet hours, caps, consent and device state. The 24-hour window is elapsed
-- time, including across DST. Event dates and days are local to each room.
create function smarter_private.pnm_queue_tournament_digests(at_time timestamptz default statement_timestamp())
returns integer language plpgsql security invoker set search_path = pg_catalog, public as $$
declare
  r record;
  ref uuid;
  notice uuid;
  sent integer := 0;
begin
  if not pg_try_advisory_xact_lock(hashtextextended('pnm-tournament-digests',0)) then return 0; end if;
  if not exists(select from public.tournament_alert_preferences where enabled and notify_via_push is true and push_after <= at_time)
    then return 0; end if;

  for r in
    with zones as materialized (select name from pg_timezone_names),
    due as materialized (
      select p.* from public.tournament_alert_preferences p
      -- Mirror the venue_alert quiet window in push-prefs.js. A digest queued
      -- overnight would otherwise be discarded and still consume its daily slot.
      left join public.notification_preferences n on n.user_id=p.user_id
      cross join lateral (select n.quiet_hours_start is not null and n.quiet_hours_end is not null as chosen) c
      left join zones q on q.name=case when c.chosen then n.quiet_hours_tz
        else coalesce(nullif(n.quiet_hours_tz,''),'America/Chicago') end
      cross join lateral (select extract(hour from at_time at time zone q.name) as h,
        case when c.chosen then n.quiet_hours_start else 22 end as h_start,
        case when c.chosen then n.quiet_hours_end else 8 end as h_end) window_hours
      where n.push_enabled is not false
        and (q.name is null or case when h_start > h_end then h >= h_end and h < h_start
             else h < h_start or h >= h_end end)
        and p.enabled and p.notify_via_push is true and p.push_after <= at_time
        and not exists (select from public.pnm_follow_alert_deliveries d
          where d.user_id=p.user_id and d.alert_key like 'tournament-digest:%'
            and d.delivered_at > at_time - interval '24 hours')
        and exists (select from public.push_subscriptions s where s.user_id=p.user_id and s.is_active)
        and public.pnm_follow_alert_allowed(p.user_id)
      for update of p skip locked
    ), rooms as materialized (
      select p.*, v.id as venue_id, v.name as venue_name, v.timezone as room_zone
      from due p join public.poker_venues v on
        v.is_active and v.is_suppressed is not true and v.is_sandbox is not true
        and v.canonical_venue_id is null and v.venue_type not in ('series','tour','home_game')
        and (v.source is distinct from 'self_registration' or v.data_quality in ('scraped_verified','canonical'))
        and (coalesce(cardinality(p.venues_filter),0)=0 or exists(
          select from unnest(p.venues_filter) k where v.id::text=trim(k) or lower(v.name)=lower(trim(k))))
        and v.latitude between -90 and 90 and v.longitude between -180 and 180
        and not (v.latitude=0 and v.longitude=0)
        and power(sin(radians(v.latitude::float8-p.center_lat)/2),2)
          + cos(radians(p.center_lat))*cos(radians(v.latitude::float8))
          * power(sin(radians(v.longitude::float8-p.center_lng)/2),2)
          <= power(sin(p.distance_mi/(2*3958.7613)),2)
    ), candidates as (
      select rm.user_id,rm.venue_id,rm.venue_name,rm.days,t.id as tournament_id,
             t.tournament_name,t.buy_in,z.name as zone,
             local_day.d + case
               when trim(t.start_time) ~* '^(0?[1-9]|1[012]):[0-5][0-9] *(am|pm)$'
                 or trim(t.start_time) ~ '^([01]?[0-9]|2[0-3]):[0-5][0-9](:[0-5][0-9])?$'
               then trim(t.start_time)::time end as local_start
      from rooms rm join public.venue_daily_tournaments t on t.venue_id=rm.venue_id
      join zones z on z.name=coalesce(nullif(t.timezone,''),rm.room_zone)
      cross join lateral (select (at_time at time zone z.name)::date + offs as d from generate_series(0,2) offs) local_day
      where t.is_active and t.is_suppressed is not true and t.pnm_reader_static_servable is true
        and t.data_quality in ('scraped_verified','scraped_inferred','manual_research')
        and ((t.event_date is not null and t.event_date <> date '1970-01-01'
              and t.is_recurring is not true and not coalesce(t.flags ? 'pnm_recurring_projection',false))
             or coalesce(t.last_scraped,t.scrape_timestamp) between at_time-interval '720 hours' and at_time)
        and (t.event_date=local_day.d or ((t.event_date is null or t.event_date=date '1970-01-01') and t.is_recurring and
          lower(trim(t.day_of_week)) in ('daily',lower(to_char(local_day.d,'Dy')),lower(to_char(local_day.d,'FMDay')))))
        and (cardinality(rm.days)=0 or to_char(local_day.d,'Dy')=any(rm.days))
        and (rm.min_buyin is null or t.buy_in >= rm.min_buyin)
        and (rm.max_buyin is null or t.buy_in <= rm.max_buyin)
        and (coalesce(cardinality(rm.preferred_formats),0)=0 or exists (
          select from unnest(rm.preferred_formats) g where lower(trim(t.game_type))=lower(trim(g))
            or (g='Stud' and lower(t.game_type) in ('stud8','stud hi-lo'))
            or (g='Omaha Hi-Lo' and lower(t.game_type) in ('plo8','omaha 8','omaha hi/lo'))))
    ), starts as (
      select *, local_start at time zone zone as starts_at from candidates
    ), matches as (
      select distinct on (user_id,venue_id,starts_at,tournament_name,buy_in) *
      from starts where starts_at > at_time and starts_at <= at_time + interval '24 hours'
        and (starts_at at time zone zone)=local_start
      order by user_id,venue_id,starts_at,tournament_name,buy_in,tournament_id
    )
    select distinct on (user_id) *, count(*) over (partition by user_id) as total
    from matches order by user_id,starts_at,venue_id,tournament_id limit 100
  loop
    ref := gen_random_uuid();
    notice := public.pnm_follow_alert_send(
      r.user_id,'tournament-digest:'||ref,
      r.total||' Nearby Tournament'||case when r.total=1 then '' else 's' end||' · '||upper(left(ref::text,6)),
      to_char(r.local_start,'Dy FMHH12:MI AM')||' local · '||left(r.venue_name,80)||' · '||
        coalesce('$'||r.buy_in::text||' ','')||coalesce(left(r.tournament_name,80),'Tournament'),
      '/hub/venues/'||r.venue_id||'?pnm_digest='||ref,
      jsonb_build_object('pnm_digest_id',ref,'venue_id',r.venue_id,'tournament_id',r.tournament_id,
                         'starts_at',r.starts_at,'total',r.total)
    );
    -- A notification may be bell-only under the delivery guard. Never
    -- count a missing mirror as a queued push or bypass the guard.
    if notice is not null and exists (
      select from public.push_outbox where recipient_user_id=r.user_id
        and related_entity_id=notice and event='pnm_follow_update' and status='pending'
    ) then sent := sent+1; end if;
  end loop;
  return sent;
end $$;
revoke all on function smarter_private.pnm_queue_tournament_digests(timestamptz) from public, anon, authenticated, service_role;
select cron.schedule('pnm-tournament-digests','* * * * *','select smarter_private.pnm_queue_tournament_digests();');

do $$
begin
  if not exists (select from cron.job where jobname='pnm-tournament-digests' and active and schedule='* * * * *')
    or not exists (select from pg_trigger where tgrelid='public.tournament_alert_preferences'::regclass and tgname='pnm_arm_tournament_digest' and tgenabled='O')
    or exists (select from public.tournament_alert_preferences where enabled or push_after is not null)
    or has_function_privilege('authenticated','smarter_private.pnm_queue_tournament_digests(timestamptz)','execute')
  then raise exception 'PNM digest post-apply check failed'; end if;
end $$;
commit;

-- Rollback: disarm business delivery without deleting account settings or notification history.
-- begin;
-- select cron.unschedule('pnm-tournament-digests');
-- update public.tournament_alert_preferences set enabled=false where enabled;
-- commit;
