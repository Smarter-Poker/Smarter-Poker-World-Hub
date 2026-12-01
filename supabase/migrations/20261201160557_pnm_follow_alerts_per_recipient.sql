-- Poker Near Me follow alerts: one recipient's failure (for example a
-- notification refused by a downstream guard) no longer rolls back every other
-- follower's alert in the same collector statement. Each recipient runs in its
-- own subtransaction: its ledger keys and notification commit or roll back
-- together, so a failed alert is offered again on the next write and is never
-- marked sent without being sent. Function bodies only; no table DDL.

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
      join public.pnm_follow_alerts f on f.target_kind = 'venue' and f.target_id = fr.venue_id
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

create or replace function public.pnm_follow_alerts_on_series()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  r record;
begin
  begin
    for r in
      select distinct f.user_id, v.id as venue_id, v.name as venue_name, s.id as series_id,
             s.series_name, s.start_date, s.end_date
      from added s
      join public.poker_venues v
        on (s.venue_id = v.id)
        or (s.venue_id is null and s.venue_name is not null
            and lower(btrim(s.venue_name)) = lower(btrim(v.name))
            and upper(coalesce(s.state, '')) = upper(coalesce(v.state, '')))
      join public.pnm_follow_alerts f on f.target_kind = 'venue' and f.target_id = v.id
      where coalesce(s.is_suppressed, false) = false
        and (s.end_date is null or s.end_date >= current_date)
        and public.pnm_follow_alert_allowed(f.user_id)
    loop
     begin
      perform public.pnm_follow_alert_send(
        r.user_id,
        'series-new:' || r.series_id,
        'New Series At ' || r.venue_name,
        coalesce(nullif(btrim(r.series_name), ''), 'Poker Series')
          || case when r.start_date is not null then ', ' || to_char(r.start_date, 'Mon FMDD')
               || case when r.end_date is not null and r.end_date <> r.start_date then ' To ' || to_char(r.end_date, 'Mon FMDD') else '' end
             else '' end,
        '/hub/series/' || r.series_id,
        jsonb_build_object('kind', 'new_series', 'venue_id', r.venue_id, 'series_id', r.series_id));
     exception when others then
      raise warning 'pnm follow alert for user % series % failed: % (%)', r.user_id, r.series_id, sqlerrm, sqlstate;
     end;
    end loop;
  exception when others then
    raise warning 'pnm_follow_alerts_on_series failed: % (%)', sqlerrm, sqlstate;
  end;
  return null;
end;
$$;

create or replace function public.pnm_follow_alerts_on_series_events()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  r record;
begin
  begin
    for r in
      select f.user_id, s.id as series_id, s.series_name, count(*) as n,
             max(coalesce(a.guarantee, 0)) as top_gtd
      from added a
      join public.poker_series s on s.series_uid = a.series_uid and coalesce(s.is_suppressed, false) = false
      join public.pnm_follow_alerts f on f.target_kind = 'series' and f.target_id = s.id
      where a.series_uid is not null and public.pnm_follow_alert_allowed(f.user_id)
      group by f.user_id, s.id, s.series_name
    loop
     begin
      perform public.pnm_follow_alert_send(
        r.user_id,
        'series-events:' || r.series_id || ':' || to_char(now() at time zone 'America/Chicago', 'YYYY-MM-DD'),
        'New Events For ' || coalesce(nullif(btrim(r.series_name), ''), 'Your Series'),
        r.n || case when r.n = 1 then ' Event Posted' else ' Events Posted' end
          || case when r.top_gtd > 0 then ', Up To ' || public.pnm_follow_alert_money(r.top_gtd) || ' GTD' else '' end,
        '/hub/series/' || r.series_id,
        jsonb_build_object('kind', 'series_events', 'series_id', r.series_id, 'count', r.n));
     exception when others then
      raise warning 'pnm follow alert for user % series % failed: % (%)', r.user_id, r.series_id, sqlerrm, sqlstate;
     end;
    end loop;
  exception when others then
    raise warning 'pnm_follow_alerts_on_series_events failed: % (%)', sqlerrm, sqlstate;
  end;
  return null;
end;
$$;
