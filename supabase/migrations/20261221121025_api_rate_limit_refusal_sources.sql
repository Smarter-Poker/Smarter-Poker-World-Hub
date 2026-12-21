-- Where each refused request came from: the page that sent it and whether the
-- caller was signed in.
--
-- WHY (2026-12-21): api_rate_limit_refusals says which route refused and how
-- often. It does not say which page sent the request, so a refusal on a shared
-- route (the messenger send route is called by six pages) still has to be
-- traced by hand. This table adds the page and the signed-in state.
--
-- WHAT IS STORED: a UTC day, the route and the page with every id removed
-- (the API strips them and this function strips them again), the cap, 'in' or
-- 'out', and a count. No account, address, token or request body. Rows older
-- than 90 days are removed by the same function. Only the service role can
-- write (through the function) or read.
--
-- The first function, fn_record_rate_limit_refusals(jsonb), is left exactly as
-- installed; servers still running the previous release keep calling it.
--
-- ROLLBACK: drop function public.fn_record_rate_limit_refusal_sources(jsonb);
--           drop table public.api_rate_limit_refusal_sources;
BEGIN;

create table public.api_rate_limit_refusal_sources (
  day date not null,
  route text not null check (char_length(route) between 1 and 120),
  cap text not null check (char_length(cap) between 1 and 40),
  page text not null check (char_length(page) between 1 and 120),
  caller text not null check (caller in ('in', 'out')),
  refusals bigint not null default 0 check (refusals >= 0),
  last_refused_at timestamptz not null default now(),
  primary key (day, route, cap, page, caller)
);

alter table public.api_rate_limit_refusal_sources enable row level security;
revoke all on public.api_rate_limit_refusal_sources from public, anon, authenticated, service_role;
grant select on public.api_rate_limit_refusal_sources to service_role;

-- New function, not a replacement: abort rather than overwrite a body someone
-- else installed under this name (Club Arena migrates this database too).
do $$ begin
  if to_regprocedure('public.fn_record_rate_limit_refusal_sources(jsonb)') is not null then
    raise exception 'fn_record_rate_limit_refusal_sources(jsonb) already exists; read the installed body before replacing it';
  end if;
end $$;

create or replace function public.fn_record_rate_limit_refusal_sources(p_rows jsonb)
returns integer
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_day date := (now() at time zone 'utc')::date;
  v_row jsonb;
  v_route text;
  v_page text;
  v_cap text;
  v_caller text;
  v_n bigint;
  v_written integer := 0;
begin
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then
    raise exception 'rate_limit_refusal_sources_rows_invalid' using errcode = '22023';
  end if;
  for v_row in select value from jsonb_array_elements(p_rows) limit 60 loop
    if jsonb_typeof(v_row) <> 'object' then continue; end if;
    -- Ids never reach the table: UUIDs, long hex or token-like runs and bare
    -- numbers become ":id" here even if a caller forgot to remove them.
    v_route := coalesce(v_row ->> 'route', '');
    v_route := regexp_replace(v_route, '[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}', ':id', 'g');
    v_route := regexp_replace(v_route, '[A-Za-z0-9_-]{20,}', ':id', 'g');
    v_route := regexp_replace(v_route, '(^|[/:])[0-9]+(?=$|[/:])', '\1:id', 'g');
    v_route := left(btrim(regexp_replace(v_route, '[^A-Za-z0-9/:._\[\]-]', '', 'g')), 120);
    v_page := coalesce(v_row ->> 'page', '');
    v_page := regexp_replace(v_page, '[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}', ':id', 'g');
    v_page := regexp_replace(v_page, '[A-Za-z0-9_-]{20,}', ':id', 'g');
    v_page := regexp_replace(v_page, '(^|[/:])[0-9]+(?=$|[/:])', '\1:id', 'g');
    v_page := left(btrim(regexp_replace(v_page, '[^A-Za-z0-9/:._\[\]-]', '', 'g')), 120);
    if v_page = '' then v_page := 'unknown'; end if;
    v_cap := left(btrim(regexp_replace(coalesce(v_row ->> 'cap', ''), '[^A-Za-z0-9/:._-]', '', 'g')), 40);
    v_caller := case when v_row ->> 'caller' = 'in' then 'in' else 'out' end;
    if v_route = '' or v_cap = '' then continue; end if;
    begin
      v_n := (v_row ->> 'n')::bigint;
    exception when others then
      continue;
    end;
    if v_n is null or v_n < 1 then continue; end if;
    v_n := least(v_n, 100000);
    insert into public.api_rate_limit_refusal_sources as r (day, route, cap, page, caller, refusals, last_refused_at)
    values (v_day, v_route, v_cap, v_page, v_caller, v_n, now())
    on conflict (day, route, cap, page, caller) do update
      set refusals = r.refusals + excluded.refusals, last_refused_at = excluded.last_refused_at;
    v_written := v_written + 1;
  end loop;
  delete from public.api_rate_limit_refusal_sources where day < v_day - 90;
  return v_written;
end;
$$;

revoke all on function public.fn_record_rate_limit_refusal_sources(jsonb) from public, anon, authenticated, service_role;
grant execute on function public.fn_record_rate_limit_refusal_sources(jsonb) to service_role;

COMMIT;
