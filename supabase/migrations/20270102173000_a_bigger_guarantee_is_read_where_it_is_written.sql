-- TIER: 2   AFFECTS: alerts to players who saved or follow a room
-- IRREVERSIBLE: no
-- ROLLBACK: drop trigger pnm_bigger_guarantee on public.venue_daily_tournaments.
-- "Bigger Guarantee" could never be sent (found 2027-01-02, minutes after 20270102163527, by writing to
-- the real table in a transaction that was undone). That migration looked for a second row with the same
-- room, day, start and price; venue_daily_tournaments_upsert_key allows only one, so a changed guarantee
-- is written over the old. The change is now read where it is made, on the update of that row.
BEGIN;
SET LOCAL lock_timeout = '2s';
do $$
begin
  if md5(pg_get_functiondef('public.pnm_follow_alerts_on_tournaments()'::regprocedure))
       is distinct from '202250d95da4b24234e30cd535797a54' then
    raise exception 'Installed follow alert function changed';
  end if;
end $$;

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

create function public.pnm_bigger_guarantee()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  w record;
  room text;
begin
  select v.name into room from public.poker_venues v where v.id = new.venue_id;
  for w in select r.user_id from smarter_private.pnm_room_watchers(new.venue_id) r where public.pnm_follow_alert_allowed(r.user_id) loop
    begin
      perform public.pnm_follow_alert_send(w.user_id,
        'bigger:' || new.venue_id || ':' || new.event_date || ':' || coalesce(new.start_time, '') || ':' || new.guaranteed,
        'Bigger Guarantee At ' || room,
        public.pnm_follow_alert_money(new.guaranteed) || ', Up From ' || public.pnm_follow_alert_money(old.guaranteed)
          || '. ' || to_char(new.event_date, 'Dy, Mon FMDD') || coalesce(' At ' || new.start_time, '') || '.',
        '/hub/venues/' || new.venue_id, jsonb_build_object('kind', 'bigger_guarantee', 'venue_id', new.venue_id));
    exception when others then
      raise warning 'pnm guarantee alert for user % venue % failed: % (%)', w.user_id, new.venue_id, sqlerrm, sqlstate;
    end;
  end loop;
  return null;
exception when others then
  raise warning 'pnm_bigger_guarantee failed: % (%)', sqlerrm, sqlstate;
  return null;
end;
$$;
revoke all on function public.pnm_bigger_guarantee() from public, anon, authenticated;
create trigger pnm_bigger_guarantee
  after update on public.venue_daily_tournaments
  for each row when (old.guaranteed > 0 and new.guaranteed >= old.guaranteed * 1.25
    and new.is_active is true and coalesce(new.is_suppressed, false) = false and new.event_date >= current_date)
  execute function public.pnm_bigger_guarantee();
COMMIT;
