-- TIER: 2   AFFECTS: Poker Near Me lobby and a shared plan page (three new tables)
-- IRREVERSIBLE: no
-- ROLLBACK: drop table public.pnm_plan_players, public.pnm_plans_to_play, public.pnm_pick_answers.
-- 1. "Was The Game Running?": one answer per signed-in player, room and day, after we sent them there.
--    Three different players saying no keeps a room out of "Where To Play" (pickAnswers.mjs).
-- 2. A plan to play: one player names a room and a day and sends the link; others say they are coming.
--    Only the players in a plan ever see who else is in it. Plans are removed a week after their day.
begin;
set local lock_timeout = '2s';
create table public.pnm_pick_answers (
  venue_id integer not null references public.poker_venues(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  answered_on date not null default (now() at time zone 'America/Chicago')::date,
  was_running boolean not null,
  created_at timestamptz not null default now(),
  primary key (venue_id, user_id, answered_on)
);
create index pnm_pick_answers_by_user on public.pnm_pick_answers (user_id);
create index pnm_pick_answers_recent on public.pnm_pick_answers (answered_on);
create table public.pnm_plans_to_play (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  venue_id integer not null references public.poker_venues(id) on delete cascade,
  game text check (game is null or char_length(game) between 1 and 60),
  play_on date not null,
  created_at timestamptz not null default now(),
  unique (user_id, venue_id, play_on)
);
create index pnm_plans_to_play_by_venue on public.pnm_plans_to_play (venue_id);
create index pnm_plans_to_play_by_day on public.pnm_plans_to_play (play_on);
create table public.pnm_plan_players (
  plan_id uuid not null references public.pnm_plans_to_play(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (plan_id, user_id)
);
create index pnm_plan_players_by_user on public.pnm_plan_players (user_id);
alter table public.pnm_pick_answers enable row level security;
alter table public.pnm_plans_to_play enable row level security;
alter table public.pnm_plan_players enable row level security;
create policy internal_only on public.pnm_pick_answers for all using (false) with check (false);
create policy internal_only on public.pnm_plans_to_play for all using (false) with check (false);
create policy internal_only on public.pnm_plan_players for all using (false) with check (false);
revoke all on public.pnm_pick_answers, public.pnm_plans_to_play, public.pnm_plan_players from public, anon, authenticated, service_role;
grant select, insert, update on public.pnm_pick_answers to service_role;
grant select, insert, update, delete on public.pnm_plans_to_play to service_role;
grant select, insert, delete on public.pnm_plan_players to service_role;
comment on table public.pnm_pick_answers is 'Was The Game Running? One answer per player, room and day. Written by /api/poker/pick-answer.';
comment on table public.pnm_plans_to_play is 'A plan to play at a room on a day, shared by link. Written by /api/poker/plan-to-play.';
comment on table public.pnm_plan_players is 'Who said they are coming to a plan. Written by /api/poker/plan-to-play.';
do $$ declare t text; r text; begin
  foreach t in array array['pnm_pick_answers','pnm_plans_to_play','pnm_plan_players'] loop
    foreach r in array array['anon','authenticated'] loop
      if has_table_privilege(r, 'public.' || t, 'select') then raise exception '% must stay private', t; end if;
    end loop;
  end loop;
end $$;
commit;
