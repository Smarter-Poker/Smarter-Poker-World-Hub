-- TIER: 2   AFFECTS: alerts to players who saved or follow a room; one check constraint on pnm_venue_reports
-- IRREVERSIBLE: no
-- ROLLBACK: drop trigger pnm_saved_room_hours_changed on public.poker_venues; run the function in
--   20261201160557_pnm_follow_alerts_per_recipient.sql again.
-- A room a player saved tells them when it changes (owner order 2027-01-02).
--
-- Until now only players who pressed Follow heard about a room, and only when new tournaments were
-- posted. Three changes, all on the write that makes the change, with no new timer:
--   1. Saving a room counts as asking, as it already did for "A Game Is On".
--   2. A start whose guarantee went up by a quarter or more says so. The collectors write a changed
--      tournament as a new row beside the old one, so the two are compared by room, day, start and price.
--   3. New hours say so, once a day at most, and never for the same hours written another way.
-- The Venue Alerts switch, mute, quiet hours and the never-twice key are the ones already in place.

BEGIN;
SET LOCAL lock_timeout = '2s';
do $$
begin
  if md5(pg_get_functiondef('public.pnm_follow_alerts_on_tournaments()'::regprocedure))
       is distinct from '62afbd98fdfe15db205a7daa3053d289' then
    raise exception 'Installed follow alert function changed';
  end if;
end $$;

create function smarter_private.pnm_room_watchers(p_venue bigint)
returns table(user_id uuid)
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select f.user_id from public.pnm_follow_alerts f where f.target_kind = 'venue' and f.target_id = p_venue
  union
  select s.user_id from public.poker_near_me_favorites s where s.venue_id = p_venue::text and s.user_id is not null;
$$;
revoke all on function smarter_private.pnm_room_watchers(bigint) from public, anon, authenticated;

create or replace function public.pnm_follow_alerts_on_tournaments()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  r record;
  b record;
  v_new_big integer;
  v_lead text;
  v_sent uuid;
begin
  -- An alert can never fail the collectors' write: an error is raised as a
  -- WARNING and only the failing recipient's alert work rolls back.
  begin
    for r in
      with fresh as (
        select a.venue_id, a.event_date
        from added a
        where a.is_active is true and coalesce(a.is_suppressed, false) = false
          and a.event_date is not null and a.event_date >= current_date - 1
      )
      select f.user_id, v.id as venue_id, v.name as venue_name,
             count(*) as n, max(fr.event_date) as last_date
      from fresh fr
      cross join lateral smarter_private.pnm_room_watchers(fr.venue_id) f
      join public.poker_venues v on v.id = fr.venue_id
      where public.pnm_follow_alert_allowed(f.user_id)
      group by f.user_id, v.id, v.name
    loop
     begin
      v_new_big := 0;
      v_lead := null;

      -- The same start at the same price, for more money.
      for b in
        select a.tournament_name, a.event_date, a.start_time, a.guaranteed, before.guaranteed as was
        from added a
        cross join lateral (
          select max(c.guaranteed) as guaranteed from public.venue_daily_tournaments c
          where c.venue_id = a.venue_id and c.event_date = a.event_date and c.start_time = a.start_time
            and c.buy_in is not distinct from a.buy_in and c.id <> a.id and c.created_at < a.created_at
        ) before
        where a.venue_id = r.venue_id and a.is_active is true and coalesce(a.is_suppressed, false) = false
          and a.event_date >= current_date and before.guaranteed > 0 and a.guaranteed >= before.guaranteed * 1.25
        order by a.guaranteed desc
        limit 1
      loop
        perform public.pnm_follow_alert_send(
          r.user_id, 'bigger:' || r.venue_id || ':' || b.event_date || ':' || coalesce(b.start_time, '') || ':' || b.guaranteed,
          'Bigger Guarantee At ' || r.venue_name,
          public.pnm_follow_alert_money(b.guaranteed) || ', Up From ' || public.pnm_follow_alert_money(b.was)
            || '. ' || to_char(b.event_date, 'Dy, Mon FMDD') || coalesce(' At ' || b.start_time, '') || '.',
          '/hub/venues/' || r.venue_id, jsonb_build_object('kind', 'bigger_guarantee', 'venue_id', r.venue_id));
      end loop;
      for b in
        select a.tournament_name, a.event_date, a.guaranteed, a.buy_in
        from added a
        where a.venue_id = r.venue_id and a.is_active is true and coalesce(a.is_suppressed, false) = false
          and a.event_date is not null and a.event_date >= current_date - 1
          and (coalesce(a.guaranteed, 0) >= 10000 or coalesce(a.buy_in, 0) >= 500)
        order by coalesce(a.guaranteed, 0) desc, coalesce(a.buy_in, 0) desc, a.event_date
      loop
        insert into public.pnm_follow_alert_deliveries (user_id, alert_key)
        values (r.user_id, left('big:' || r.venue_id || ':' || lower(btrim(coalesce(b.tournament_name, ''))) || ':' || b.event_date, 300))
        on conflict do nothing;
        if found then
          v_new_big := v_new_big + 1;
          if v_lead is null then
            v_lead := coalesce(nullif(btrim(b.tournament_name), ''), 'Tournament')
              || case when coalesce(b.guaranteed, 0) > 0 then ' (' || public.pnm_follow_alert_money(b.guaranteed) || ' GTD)'
                      when coalesce(b.buy_in, 0) > 0 then ' (' || public.pnm_follow_alert_money(b.buy_in) || ' Buy-In)'
                      else '' end
              || ' On ' || to_char(b.event_date, 'Mon FMDD');
          end if;
        end if;
      end loop;

      if v_new_big > 0 then
        -- The big-tournament alert also covers this week's schedule post.
        insert into public.pnm_follow_alert_deliveries (user_id, alert_key)
        values (r.user_id, 'schedule:' || r.venue_id || ':' || to_char(r.last_date, 'IYYY-IW'))
        on conflict do nothing;
        v_sent := public.pnm_follow_alert_send(
          r.user_id,
          'big-batch:' || r.venue_id || ':' || md5(v_lead || ':' || v_new_big || ':' || clock_timestamp()::text),
          'Big Tournament At ' || r.venue_name,
          v_lead || case when v_new_big > 1 then ' And ' || (v_new_big - 1) || ' More' else '' end,
          '/hub/venues/' || r.venue_id,
          jsonb_build_object('kind', 'big_tournament', 'venue_id', r.venue_id, 'count', v_new_big));
      else
        v_sent := public.pnm_follow_alert_send(
          r.user_id,
          'schedule:' || r.venue_id || ':' || to_char(r.last_date, 'IYYY-IW'),
          'New Schedule At ' || r.venue_name,
          r.n || case when r.n = 1 then ' New Event' else ' New Events' end
            || ' Posted Through ' || to_char(r.last_date, 'Mon FMDD'),
          '/hub/venues/' || r.venue_id,
          jsonb_build_object('kind', 'schedule', 'venue_id', r.venue_id, 'count', r.n));
      end if;
     exception when others then
      -- This recipient's keys and notification roll back together, so the
      -- alert is offered again on the next write; other recipients proceed.
      raise warning 'pnm follow alert for user % venue % failed: % (%)', r.user_id, r.venue_id, sqlerrm, sqlstate;
     end;
    end loop;
  exception when others then
    raise warning 'pnm_follow_alerts_on_tournaments failed: % (%)', sqlerrm, sqlstate;
  end;
  return null;
end;
$$;

create function public.pnm_saved_room_hours_changed()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  w record;
begin
  -- "24/7" and "Open 24 Hours", or a changed space, are the same hours.
  if coalesce(btrim(new.hours), '') = '' or coalesce(btrim(old.hours), '') = ''
    or new.is_active is not true or coalesce(new.is_suppressed, false)
    or regexp_replace(regexp_replace(lower(new.hours), 'open 24 hours|24 hours|24/7', '247', 'g'), '[^a-z0-9]', '', 'g')
     = regexp_replace(regexp_replace(lower(old.hours), 'open 24 hours|24 hours|24/7', '247', 'g'), '[^a-z0-9]', '', 'g') then
    return null;
  end if;
  for w in select r.user_id from smarter_private.pnm_room_watchers(new.id) r where public.pnm_follow_alert_allowed(r.user_id) loop
    begin
      perform public.pnm_follow_alert_send(w.user_id, 'hours:' || new.id || ':' || current_date,
        'New Hours At ' || new.name, 'Now Listed As ' || left(btrim(new.hours), 160) || '. Call Before A Long Drive.',
        '/hub/venues/' || new.id, jsonb_build_object('kind', 'hours', 'venue_id', new.id));
    exception when others then
      raise warning 'pnm hours alert for user % venue % failed: % (%)', w.user_id, new.id, sqlerrm, sqlstate;
    end;
  end loop;
  return null;
exception when others then
  raise warning 'pnm_saved_room_hours_changed failed: % (%)', sqlerrm, sqlstate;
  return null;
end;
$$;
revoke all on function public.pnm_saved_room_hours_changed() from public, anon, authenticated;
create trigger pnm_saved_room_hours_changed
  after update of hours on public.poker_venues
  for each row when (old.hours is distinct from new.hours)
  execute function public.pnm_saved_room_hours_changed();

-- The two things a room's own staff most often correct had no name of their own on the form.
alter table public.pnm_venue_reports
  drop constraint pnm_venue_reports_field_known,
  add constraint pnm_venue_reports_field_known
    check (field = any (array['time', 'hours', 'stakes', 'closed', 'phone', 'address', 'website', 'other']));
COMMIT;
