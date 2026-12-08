-- Emit offset public route IDs (/hub/series/<5000000 + series_id>) for poker_series follow alerts
-- so notification action URLs open the exact poker_series detail page rather than colliding with venue IDs.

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
      perform public.pnm_follow_alert_send(
        r.user_id,
        'series-new:' || r.series_id,
        'New Series At ' || r.venue_name,
        coalesce(nullif(btrim(r.series_name), ''), 'Poker Series')
          || case when r.start_date is not null then ', ' || to_char(r.start_date, 'Mon FMDD')
               || case when r.end_date is not null and r.end_date <> r.start_date then ' To ' || to_char(r.end_date, 'Mon FMDD') else '' end
             else '' end,
        '/hub/series/' || (5000000 + r.series_id),
        jsonb_build_object('kind', 'new_series', 'venue_id', r.venue_id, 'series_id', r.series_id));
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
      perform public.pnm_follow_alert_send(
        r.user_id,
        'series-events:' || r.series_id || ':' || to_char(now() at time zone 'America/Chicago', 'YYYY-MM-DD'),
        'New Events For ' || coalesce(nullif(btrim(r.series_name), ''), 'Your Series'),
        r.n || case when r.n = 1 then ' Event Posted' else ' Events Posted' end
          || case when r.top_gtd > 0 then ', Up To ' || public.pnm_follow_alert_money(r.top_gtd) || ' GTD' else '' end,
        '/hub/series/' || (5000000 + r.series_id),
        jsonb_build_object('kind', 'series_events', 'series_id', r.series_id, 'count', r.n));
    end loop;
  exception when others then
    raise warning 'pnm_follow_alerts_on_series_events failed: % (%)', sqlerrm, sqlstate;
  end;
  return null;
end;
$$;

revoke all on function public.pnm_follow_alerts_on_series() from public, anon, authenticated, service_role;
revoke all on function public.pnm_follow_alerts_on_series_events() from public, anon, authenticated, service_role;
