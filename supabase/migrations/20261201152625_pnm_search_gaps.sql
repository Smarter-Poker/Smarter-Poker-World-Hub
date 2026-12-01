-- Poker Near Me zero-result searches (discovery item 3).
--
-- A search that finds nothing is demand the directory does not yet cover.
-- One row per distinct (surface, query, filters, city, state) with a running
-- count, so coverage work can follow the searches players actually make.
--
-- Privacy: coarse place only. There is no user column, no coordinate column
-- and no free-form payload: pnm_record_search_gap() re-normalizes every field
-- (the API normalizes first with discoverySearch.normalizeSearchGap) and drops
-- decimal coordinates from the query text. Only the service role can write
-- (through the function) or read (the staff report at /hub/admin/pnm-search-gaps).
create table public.pnm_search_gaps (
  id bigint generated always as identity primary key,
  surface text not null check (surface in ('global-search', 'daily-schedule', 'trip-planner')),
  query_norm text not null default '' check (char_length(query_norm) <= 120),
  filters jsonb not null default '{}'::jsonb check (jsonb_typeof(filters) = 'object'),
  filters_key text generated always as (filters::text) stored,
  city text not null default '' check (char_length(city) <= 80),
  state text not null default '' check (state ~ '^([A-Z]{2})?$'),
  search_count integer not null default 1 check (search_count >= 1),
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  constraint pnm_search_gaps_one_row unique (surface, query_norm, filters_key, city, state)
);
create index pnm_search_gaps_recent on public.pnm_search_gaps (last_seen_at desc);

alter table public.pnm_search_gaps enable row level security;
revoke all on public.pnm_search_gaps from public, anon, authenticated, service_role;
grant select on public.pnm_search_gaps to service_role;

create or replace function public.pnm_record_search_gap(
  p_surface text, p_query text, p_filters jsonb, p_city text, p_state text
) returns integer
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_query text;
  v_filters jsonb := '{}'::jsonb;
  v_key text;
  v_value text;
  v_city text;
  v_state text;
  v_count integer;
begin
  if p_surface is null or p_surface not in ('global-search', 'daily-schedule', 'trip-planner') then
    raise exception 'pnm_search_gap_surface_invalid' using errcode = '22023';
  end if;
  v_query := left(btrim(regexp_replace(regexp_replace(lower(coalesce(p_query, '')),
    '[-+]?[0-9]{1,3}\.[0-9]{3,}', ' ', 'g'), '\s+', ' ', 'g')), 120);
  v_query := btrim(regexp_replace(v_query, '(^|\s)[,.;:]+(?=\s|$)', ' ', 'g'));
  v_query := regexp_replace(v_query, '\s+', ' ', 'g');
  if p_filters is not null and jsonb_typeof(p_filters) = 'object' then
    foreach v_key in array array['type', 'game', 'stakes', 'date', 'minBuyIn', 'maxBuyIn'] loop
      v_value := left(btrim(coalesce(p_filters ->> v_key, '')), 40);
      if v_value <> '' and v_value !~ '[[:cntrl:]]' then
        v_filters := v_filters || jsonb_build_object(v_key, v_value);
      end if;
    end loop;
  end if;
  if v_query = '' and v_filters = '{}'::jsonb then
    raise exception 'pnm_search_gap_empty' using errcode = '22023';
  end if;
  v_city := left(btrim(regexp_replace(regexp_replace(coalesce(p_city, ''), '[^A-Za-z .''-]', '', 'g'), '\s+', ' ', 'g')), 80);
  v_state := upper(btrim(coalesce(p_state, '')));
  if v_state !~ '^[A-Z]{2}$' then v_state := ''; end if;

  insert into public.pnm_search_gaps as g (surface, query_norm, filters, city, state)
  values (p_surface, v_query, v_filters, v_city, v_state)
  on conflict on constraint pnm_search_gaps_one_row do update
    set search_count = g.search_count + 1, last_seen_at = now()
  returning g.search_count into v_count;
  return v_count;
end;
$$;

revoke all on function public.pnm_record_search_gap(text, text, jsonb, text, text) from public, anon, authenticated, service_role;
grant execute on function public.pnm_record_search_gap(text, text, jsonb, text, text) to service_role;

comment on table public.pnm_search_gaps is
  'Poker Near Me searches that returned nothing: query, filters and coarse place (city/state) only, with a running count. Written only by pnm_record_search_gap.';
