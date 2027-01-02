-- TIER: 2   AFFECTS: smarter_private.pnm_queue_tournament_digests (one condition)
-- IRREVERSIBLE: no
-- Owner order 2027-01-02: the weekly message goes out Thursday afternoon, before the weekend.
-- It went out at 8 AM on whatever day a player happened to turn it on. Daily and earliest are unchanged.
-- ROLLBACK: run the function in 20270101200407_the_daily_message_leads_with_the_biggest_guarantee.sql again.
BEGIN;
SET LOCAL lock_timeout = '2s';
do $$
begin
  if md5(pg_get_functiondef('smarter_private.pnm_queue_tournament_digests(timestamptz)'::regprocedure))
       is distinct from 'a7e507802a0398061e116764f5b13ca4' then
    raise exception 'Installed digest function changed';
  end if;
end $$;
create or replace function smarter_private.pnm_queue_tournament_digests(at_time timestamptz default statement_timestamp())
returns integer language plpgsql security invoker set search_path = pg_catalog, public as $$
declare
  r record;
  ref uuid;
  notice uuid;
  sent integer := 0;
begin
  if not pg_try_advisory_xact_lock(hashtextextended('pnm-tournament-digests',0)) then return 0; end if;
  if not exists(select from public.tournament_alert_preferences where enabled and notify_via_push is true and push_after <= at_time
      and not digest_paused and (snoozed_until is null or snoozed_until <= at_time))
    then return 0; end if;

  for r in
    with zones as materialized (select name from pg_timezone_names),
    due as materialized (
      select p.*, case when p.digest_frequency='weekly' then 168 else 24 end as horizon_hours
      from public.tournament_alert_preferences p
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
        and q.name is not null
        and (p.digest_frequency='earliest' or (p.digest_frequency='daily' and h >= 8)
          -- The weekly message is about the weekend, so it comes while there is time to plan one.
          or (p.digest_frequency='weekly' and h >= 15 and extract(isodow from at_time at time zone q.name)=4))
        and not p.digest_paused and (p.snoozed_until is null or p.snoozed_until <= at_time)
        and (case when h_start > h_end then h >= h_end and h < h_start
             else h < h_start or h >= h_end end)
        and p.enabled and p.notify_via_push is true and p.push_after <= at_time
        -- Any message holds the next for a day. A weekly one also holds the daily kinds for its
        -- week, but never the next Thursday: a daily sent Wednesday used to cost that week's.
        and not exists (select from public.pnm_follow_alert_deliveries d
          where d.user_id=p.user_id and d.alert_key like 'tournament-digest:%'
            and (d.delivered_at > at_time - case when p.digest_frequency='weekly' and d.digest_horizon_hours is distinct from 168
                then interval '12 hours' else interval '24 hours' end
              or (d.digest_horizon_hours=168 and p.digest_frequency<>'weekly' and d.delivered_at > at_time - interval '168 hours')))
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
      select rm.user_id,rm.venue_id,rm.venue_name,rm.days,rm.digest_frequency,rm.horizon_hours,t.id as tournament_id,
             t.tournament_name,t.buy_in,t.guaranteed,z.name as zone,
             local_day.d + case
               when trim(t.start_time) ~* '^(0?[1-9]|1[012]):[0-5][0-9] *(am|pm)$'
                 or trim(t.start_time) ~ '^([01]?[0-9]|2[0-3]):[0-5][0-9](:[0-5][0-9])?$'
               then trim(t.start_time)::time end as local_start
      from rooms rm join public.venue_daily_tournaments t on t.venue_id=rm.venue_id
      join zones z on z.name=coalesce(nullif(t.timezone,''),rm.room_zone)
      cross join lateral (select (at_time at time zone z.name)::date + offs as d from generate_series(0,rm.horizon_hours/24 + 1) offs) local_day
      where t.is_active and t.is_suppressed is not true and t.pnm_reader_static_servable is true
        and not coalesce(case when jsonb_typeof(t.flags)='array' then t.flags ?| array['cancelled','canceled']
          else t.flags @> '{"cancelled":true}'::jsonb or t.flags @> '{"canceled":true}'::jsonb end,false)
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
      from starts where starts_at > at_time and starts_at <= at_time + horizon_hours * interval '1 hour'
        and (starts_at at time zone zone)=local_start
        and ((starts_at - interval '1 hour') at time zone zone)<>local_start
        and ((starts_at + interval '1 hour') at time zone zone)<>local_start
      order by user_id,venue_id,starts_at,tournament_name,buy_in,tournament_id
    )
    select distinct on (user_id) *, count(*) over (partition by user_id) as total
    from matches
    -- A daily or weekly message leads with the biggest guarantee; 'earliest' still leads with the first start.
    order by user_id,case when digest_frequency='earliest' then 0 else greatest(coalesce(guaranteed,0),0) end desc,
      starts_at,venue_id,tournament_id limit 100
  loop
    ref := gen_random_uuid();
    notice := public.pnm_follow_alert_send(
      r.user_id,'tournament-digest:'||ref,
      case when r.digest_frequency<>'earliest' and r.total>1 and r.guaranteed>0 then 'Biggest Of ' else '' end||
        r.total||' Nearby Tournament'||case when r.total=1 then '' else 's' end||' · '||upper(left(ref::text,6)),
      to_char(r.local_start,'Dy FMHH12:MI AM')||' local · '||left(r.venue_name,80)||' · '||
        coalesce('$'||r.buy_in::text||' ','')||coalesce(left(r.tournament_name,80),'Tournament')||
        case when r.guaranteed>0 then ' · $'||to_char(r.guaranteed,'FM999,999,999')||' GTD' else '' end,
      '/hub/venues/'||r.venue_id||'?pnm_digest='||ref,
      jsonb_build_object('digest_frequency',r.digest_frequency,'pnm_digest_id',ref,'venue_id',r.venue_id,'tournament_id',r.tournament_id,
                         'starts_at',r.starts_at,'total',r.total,'guaranteed',r.guaranteed)
    );
    if notice is not null then
      update public.pnm_follow_alert_deliveries
      set digest_horizon_hours=r.horizon_hours
      where user_id=r.user_id and alert_key='tournament-digest:'||ref and notification_id=notice;
      if not found then raise exception 'Digest delivery receipt missing'; end if;
    end if;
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
commit;
