-- 20261222013403_rate_limit_refusals_name_the_player.sql
--
-- Refused requests of a signed-in player, and counters that came close to
-- their cap.
--
-- WHY (2026-12-21): api_rate_limit_refusals and api_rate_limit_refusal_sources
-- say which route refused and from which page, never WHO. The hourly alert
-- (src/lib/rateLimitRefusalAlert.mjs) fires on volume: 100 refusals on one
-- server in one batch. One real player refused ten times in an hour on the
-- messenger never reaches that, and support could not answer "why did it say
-- Too Many Requests to me" for one account. Nor could anyone see a route that
-- was one busy evening away from refusing people.
--
-- WHAT IS STORED
--   api_rate_limit_account_refusals: the account id of a signed-in caller whose
--     sign-in token was PROVEN by its signature (verifiedAccountId in
--     src/lib/apiRateLimit.js; an unproven token is never recorded), the UTC
--     hour, the route with every id removed, the cap, and a count. No address,
--     token, page, user agent or request body. Rows older than 14 days are
--     removed by the recording function on every call (no scheduled job).
--     Sampled telemetry (a cap ending ':sampled') is never recorded here.
--   api_rate_limit_near_misses: a UTC day, a route with every id removed, the
--     cap, and how many counters reached 80% of that cap in one window. No
--     account, address or token. Rows older than 90 days are removed by the
--     recording function, the same retention as api_rate_limit_refusals.
-- WHO CAN READ: the service role only (the admin routes
--   pages/api/admin/refusal-trail.js and pages/api/admin/rate-limit-health.js,
--   behind the platform-admin session check). anon and authenticated have no
--   grant on either table or function.
--
-- New tables and functions only. The two existing recording functions are not
-- touched; servers on the previous release keep calling them unchanged.
--
-- ROLLBACK: drop function public.fn_record_rate_limit_account_refusals(jsonb);
--           drop function public.fn_record_rate_limit_near_misses(jsonb);
--           drop table public.api_rate_limit_account_refusals;
--           drop table public.api_rate_limit_near_misses;
BEGIN;

-- New functions, not replacements: abort rather than overwrite a body someone
-- else installed under these names (Club Arena migrates this database too).
do $$ begin
  if to_regprocedure('public.fn_record_rate_limit_account_refusals(jsonb)') is not null then
    raise exception 'fn_record_rate_limit_account_refusals(jsonb) already exists; read the installed body before replacing it';
  end if;
  if to_regprocedure('public.fn_record_rate_limit_near_misses(jsonb)') is not null then
    raise exception 'fn_record_rate_limit_near_misses(jsonb) already exists; read the installed body before replacing it';
  end if;
end $$;

-- No foreign key to auth.users: adding one locks that table, and an orphan
-- row here is harmless and gone within 14 days.
create table public.api_rate_limit_account_refusals (
  account_id uuid not null,
  hour timestamptz not null,
  route text not null check (char_length(route) between 1 and 120),
  cap text not null check (char_length(cap) between 1 and 40),
  refusals integer not null default 0 check (refusals >= 0),
  last_refused_at timestamptz not null default now(),
  primary key (account_id, hour, route, cap)
);
create index api_rate_limit_account_refusals_hour_idx on public.api_rate_limit_account_refusals (hour);

alter table public.api_rate_limit_account_refusals enable row level security;
revoke all on public.api_rate_limit_account_refusals from public, anon, authenticated, service_role;
grant select on public.api_rate_limit_account_refusals to service_role;

create table public.api_rate_limit_near_misses (
  day date not null,
  route text not null check (char_length(route) between 1 and 120),
  cap text not null check (char_length(cap) between 1 and 40),
  near_misses bigint not null default 0 check (near_misses >= 0),
  last_near_miss_at timestamptz not null default now(),
  primary key (day, route, cap)
);

alter table public.api_rate_limit_near_misses enable row level security;
revoke all on public.api_rate_limit_near_misses from public, anon, authenticated, service_role;
grant select on public.api_rate_limit_near_misses to service_role;

-- Records one batch of refusals of proven accounts and answers, for every
-- account in the batch, its refusals this UTC hour across all routes and the
-- route that refused it most, so the server can alert on one player.
create or replace function public.fn_record_rate_limit_account_refusals(p_rows jsonb)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_hour timestamptz := date_trunc('hour', now());
  v_row jsonb;
  v_account uuid;
  v_route text;
  v_cap text;
  v_n integer;
  v_accounts uuid[] := '{}';
  v_answer jsonb;
begin
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then
    raise exception 'rate_limit_account_refusals_rows_invalid' using errcode = '22023';
  end if;
  for v_row in select value from jsonb_array_elements(p_rows) limit 60 loop
    if jsonb_typeof(v_row) <> 'object' then continue; end if;
    if coalesce(v_row ->> 'account', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then continue; end if;
    v_account := (v_row ->> 'account')::uuid;
    -- Same id removal as fn_record_rate_limit_refusals (20261221194202).
    v_route := coalesce(v_row ->> 'route', '');
    v_route := regexp_replace(v_route, '[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}', ':id', 'g');
    v_route := regexp_replace(v_route, '(?=[A-Za-z_-]*[0-9])[A-Za-z0-9_-]{20,}', ':id', 'g');
    v_route := regexp_replace(v_route, '(^|[/:])[0-9]+(?=$|[/:])', '\1:id', 'g');
    v_route := left(btrim(regexp_replace(v_route, '[^A-Za-z0-9/:._\[\]-]', '', 'g')), 120);
    v_cap := left(btrim(regexp_replace(coalesce(v_row ->> 'cap', ''), '[^A-Za-z0-9/:._-]', '', 'g')), 40);
    if v_route = '' or v_cap = '' or v_cap like '%:sampled' then continue; end if;
    begin
      v_n := (v_row ->> 'n')::integer;
    exception when others then
      continue;
    end;
    if v_n is null or v_n < 1 then continue; end if;
    v_n := least(v_n, 100000);
    insert into public.api_rate_limit_account_refusals as r (account_id, hour, route, cap, refusals, last_refused_at)
    values (v_account, v_hour, v_route, v_cap, v_n, now())
    on conflict (account_id, hour, route, cap) do update
      set refusals = least(r.refusals + excluded.refusals, 1000000000), last_refused_at = excluded.last_refused_at;
    if not v_account = any(v_accounts) then v_accounts := v_accounts || v_account; end if;
  end loop;
  delete from public.api_rate_limit_account_refusals where hour < v_hour - interval '14 days';
  select coalesce(jsonb_agg(jsonb_build_object('account', a.account_id, 'hour_refusals', a.total, 'top_route', a.top_route)), '[]'::jsonb)
    into v_answer
    from (
      select r.account_id,
             sum(r.refusals)::bigint as total,
             (array_agg(r.route order by r.refusals desc, r.route))[1] as top_route
        from public.api_rate_limit_account_refusals r
       where r.hour = v_hour and r.account_id = any(v_accounts)
       group by r.account_id
    ) a;
  return v_answer;
end;
$$;

create or replace function public.fn_record_rate_limit_near_misses(p_rows jsonb)
returns integer
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_day date := (now() at time zone 'utc')::date;
  v_row jsonb;
  v_route text;
  v_cap text;
  v_n bigint;
  v_written integer := 0;
begin
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then
    raise exception 'rate_limit_near_misses_rows_invalid' using errcode = '22023';
  end if;
  for v_row in select value from jsonb_array_elements(p_rows) limit 60 loop
    if jsonb_typeof(v_row) <> 'object' then continue; end if;
    v_route := coalesce(v_row ->> 'route', '');
    v_route := regexp_replace(v_route, '[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}', ':id', 'g');
    v_route := regexp_replace(v_route, '(?=[A-Za-z_-]*[0-9])[A-Za-z0-9_-]{20,}', ':id', 'g');
    v_route := regexp_replace(v_route, '(^|[/:])[0-9]+(?=$|[/:])', '\1:id', 'g');
    v_route := left(btrim(regexp_replace(v_route, '[^A-Za-z0-9/:._\[\]-]', '', 'g')), 120);
    v_cap := left(btrim(regexp_replace(coalesce(v_row ->> 'cap', ''), '[^A-Za-z0-9/:._-]', '', 'g')), 40);
    if v_route = '' or v_cap = '' then continue; end if;
    begin
      v_n := (v_row ->> 'n')::bigint;
    exception when others then
      continue;
    end;
    if v_n is null or v_n < 1 then continue; end if;
    v_n := least(v_n, 100000);
    insert into public.api_rate_limit_near_misses as r (day, route, cap, near_misses, last_near_miss_at)
    values (v_day, v_route, v_cap, v_n, now())
    on conflict (day, route, cap) do update
      set near_misses = r.near_misses + excluded.near_misses, last_near_miss_at = excluded.last_near_miss_at;
    v_written := v_written + 1;
  end loop;
  delete from public.api_rate_limit_near_misses where day < v_day - 90;
  return v_written;
end;
$$;

revoke all on function public.fn_record_rate_limit_account_refusals(jsonb) from public, anon, authenticated, service_role;
grant execute on function public.fn_record_rate_limit_account_refusals(jsonb) to service_role;
revoke all on function public.fn_record_rate_limit_near_misses(jsonb) from public, anon, authenticated, service_role;
grant execute on function public.fn_record_rate_limit_near_misses(jsonb) to service_role;

COMMIT;
