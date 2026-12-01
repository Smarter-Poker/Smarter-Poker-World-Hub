-- Poker Near Me: follow a room or series and be told when its schedule posts
-- or a big tournament is added (discovery item 2).
--
-- Delivery is event-driven from the collectors' own write path: statement
-- triggers on venue_daily_tournaments, poker_series and poker_events read the
-- rows each INSERT actually added (transition sets; an upsert that only
-- updates adds nothing) and write one `notifications` row per follower, which
-- the existing notification -> push_outbox mirror carries to the device under
-- the normal dispatcher preference, quiet-hour and consent gates. There is no
-- poller, cron or watcher anywhere in this feature.
--
-- Never twice: every alert claims a key in pnm_follow_alert_deliveries
-- (primary key user_id + alert_key) before its notification is written, in the
-- same transaction. A re-run, a replayed batch or a second collector writing
-- the same tournament finds the key taken and sends nothing.
--   big:<venue>:<tournament name>:<date>   one per big tournament
--   schedule:<venue>:<ISO week>            one per room per schedule week
--   series-new:<series id>                 one per new series at a room
--   series-events:<series id>:<date>       one per followed series per day
--
-- Preferences: nobody is alerted without an explicit follow row here, a user
-- with Venue Alerts off (user_notification_preferences.venue_alerts) or with
-- everything muted (notification_preferences.mute_all) gets no notification,
-- and the push itself is gated again at send time (push-prefs.js maps
-- pnm_follow_update onto the Venue Alerts switch).

create table public.pnm_follow_alerts (
  user_id uuid not null references auth.users(id) on delete cascade,
  target_kind text not null check (target_kind in ('venue', 'series')),
  target_id bigint not null check (target_id > 0),
  created_at timestamptz not null default now(),
  primary key (user_id, target_kind, target_id)
);
create index pnm_follow_alerts_target on public.pnm_follow_alerts (target_kind, target_id);

create table public.pnm_follow_alert_deliveries (
  user_id uuid not null references auth.users(id) on delete cascade,
  alert_key text not null check (char_length(alert_key) between 1 and 300),
  notification_id uuid,
  delivered_at timestamptz not null default now(),
  primary key (user_id, alert_key)
);

alter table public.pnm_follow_alerts enable row level security;
alter table public.pnm_follow_alert_deliveries enable row level security;
revoke all on public.pnm_follow_alerts, public.pnm_follow_alert_deliveries from public, anon, authenticated, service_role;
grant select, insert, delete on public.pnm_follow_alerts to authenticated, service_role;
grant select on public.pnm_follow_alert_deliveries to service_role;
create policy pnm_follow_alerts_own_read on public.pnm_follow_alerts
  for select to authenticated using (user_id = (select auth.uid()));
create policy pnm_follow_alerts_own_insert on public.pnm_follow_alerts
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy pnm_follow_alerts_own_delete on public.pnm_follow_alerts
  for delete to authenticated using (user_id = (select auth.uid()));

-- A follow must name a real, listed room or a real, unsuppressed series.
create or replace function public.pnm_follow_alert_target_guard()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if new.target_kind = 'venue' and not exists (
    select 1 from public.poker_venues v
    where v.id = new.target_id and v.is_active is true
      and coalesce(v.is_suppressed, false) = false and v.canonical_venue_id is null
  ) then
    raise exception 'pnm_follow_alert_venue_not_listed' using errcode = '23503';
  end if;
  if new.target_kind = 'series' and not exists (
    select 1 from public.poker_series s
    where s.id = new.target_id and coalesce(s.is_suppressed, false) = false
  ) then
    raise exception 'pnm_follow_alert_series_not_found' using errcode = '23503';
  end if;
  return new;
end;
$$;
create trigger pnm_follow_alert_target_guard
  before insert on public.pnm_follow_alerts
  for each row execute function public.pnm_follow_alert_target_guard();

create or replace function public.pnm_follow_alert_allowed(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select not exists (select 1 from public.notification_preferences p where p.user_id = p_user and p.mute_all is true)
     and coalesce((select u.venue_alerts from public.user_notification_preferences u where u.user_id = p_user), true);
$$;

-- Claims the key, then writes the notification. Returns the notification id,
-- or null when the key was already claimed (nothing is sent).
create or replace function public.pnm_follow_alert_send(
  p_user uuid, p_key text, p_title text, p_message text, p_link text, p_data jsonb
) returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_id uuid;
begin
  insert into public.pnm_follow_alert_deliveries (user_id, alert_key)
  values (p_user, left(p_key, 300))
  on conflict do nothing;
  if not found then
    return null;
  end if;
  insert into public.notifications (user_id, type, title, message, data, link, action_url)
  values (p_user, 'pnm_follow_update', left(p_title, 120), left(p_message, 500),
          coalesce(p_data, '{}'::jsonb) || jsonb_build_object('alert_key', left(p_key, 300)), p_link, p_link)
  returning id into v_id;
  update public.pnm_follow_alert_deliveries set notification_id = v_id
  where user_id = p_user and alert_key = left(p_key, 300);
  return v_id;
end;
$$;

create or replace function public.pnm_follow_alert_money(p_value numeric)
returns text
language sql
immutable
set search_path = pg_catalog
as $$
  select case when p_value is null then '' else '$' || to_char(p_value, 'FM999,999,999') end;
$$;

-- Daily schedule rows: new schedule weeks and big events at followed rooms.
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
  -- An alert can never fail the collectors' write: any error here is raised
  -- as a WARNING and this statement's alert work (keys and notifications
  -- together) is rolled back as a unit, leaving the tournament rows intact.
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
    end loop;
  exception when others then
    raise warning 'pnm_follow_alerts_on_tournaments failed: % (%)', sqlerrm, sqlstate;
  end;
  return null;
end;
$$;

-- New series at a followed room (by venue id, or by the room's name and state
-- when the collector has not linked the id yet).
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
        '/hub/series/' || r.series_id,
        jsonb_build_object('kind', 'new_series', 'venue_id', r.venue_id, 'series_id', r.series_id));
    end loop;
  exception when others then
    raise warning 'pnm_follow_alerts_on_series failed: % (%)', sqlerrm, sqlstate;
  end;
  return null;
end;
$$;

-- New events posted for a followed series: one alert per series per day.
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
        '/hub/series/' || r.series_id,
        jsonb_build_object('kind', 'series_events', 'series_id', r.series_id, 'count', r.n));
    end loop;
  exception when others then
    raise warning 'pnm_follow_alerts_on_series_events failed: % (%)', sqlerrm, sqlstate;
  end;
  return null;
end;
$$;

create trigger pnm_follow_alerts_on_tournaments
  after insert on public.venue_daily_tournaments
  referencing new table as added
  for each statement execute function public.pnm_follow_alerts_on_tournaments();
create trigger pnm_follow_alerts_on_series
  after insert on public.poker_series
  referencing new table as added
  for each statement execute function public.pnm_follow_alerts_on_series();
create trigger pnm_follow_alerts_on_series_events
  after insert on public.poker_events
  referencing new table as added
  for each statement execute function public.pnm_follow_alerts_on_series_events();

revoke all on function public.pnm_follow_alert_target_guard() from public, anon, authenticated, service_role;
revoke all on function public.pnm_follow_alert_allowed(uuid) from public, anon, authenticated, service_role;
revoke all on function public.pnm_follow_alert_send(uuid, text, text, text, text, jsonb) from public, anon, authenticated, service_role;
revoke all on function public.pnm_follow_alert_money(numeric) from public, anon, authenticated, service_role;
revoke all on function public.pnm_follow_alerts_on_tournaments() from public, anon, authenticated, service_role;
revoke all on function public.pnm_follow_alerts_on_series() from public, anon, authenticated, service_role;
revoke all on function public.pnm_follow_alerts_on_series_events() from public, anon, authenticated, service_role;

comment on table public.pnm_follow_alerts is
  'Poker Near Me follows with alerts: a player asked to be told when this room or series posts a schedule or adds a big tournament.';
comment on table public.pnm_follow_alert_deliveries is
  'One row per alert ever sent (user_id + alert_key): the never-twice ledger for pnm_follow_alerts.';
