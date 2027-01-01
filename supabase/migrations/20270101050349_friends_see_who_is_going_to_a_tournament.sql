-- TIER: 2   AFFECTS: Poker Near Me tournament pages and cards
-- IRREVERSIBLE: no
-- A player says they are going to one dated tournament. Accepted friends see the
-- name; nobody else does, and no total is given to anyone. Written and read only
-- by /api/poker/tournament-going, which takes identity from the sign-in.
set local lock_timeout = '3s';
create table public.pnm_tournament_going (
  user_id uuid not null references auth.users(id) on delete cascade,
  tournament_id uuid not null references public.venue_daily_tournaments(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, tournament_id)
);
create index pnm_tournament_going_by_event on public.pnm_tournament_going (tournament_id);
alter table public.pnm_tournament_going enable row level security;
create policy internal_only on public.pnm_tournament_going for all using (false) with check (false);
revoke all on public.pnm_tournament_going from public, anon, authenticated, service_role;
grant select, insert, delete on public.pnm_tournament_going to service_role;
comment on table public.pnm_tournament_going is
  'One row per player and dated tournament they said they are going to. Shown to accepted friends only, by /api/poker/tournament-going.';
do $$ begin
  if has_table_privilege('authenticated', 'public.pnm_tournament_going', 'select')
    or has_table_privilege('anon', 'public.pnm_tournament_going', 'select')
  then raise exception 'pnm_tournament_going must stay private'; end if;
end $$;
