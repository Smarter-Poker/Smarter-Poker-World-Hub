-- TIER: 2   AFFECTS: Poker Near Me room pages
-- IRREVERSIBLE: no
-- After a check-in a player is asked whether the listing was right. One answer per player,
-- room and day. The page shows only the date of the latest yes, never who said it.
set local lock_timeout = '3s';
create table public.pnm_room_confirmations (
  venue_id integer not null references public.poker_venues(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  answered_on date not null default (now() at time zone 'America/Chicago')::date,
  is_right boolean not null,
  created_at timestamptz not null default now(),
  primary key (venue_id, user_id, answered_on)
);
create index pnm_room_confirmations_by_user on public.pnm_room_confirmations (user_id);
create index pnm_room_confirmations_latest on public.pnm_room_confirmations (venue_id, created_at desc) where is_right;
alter table public.pnm_room_confirmations enable row level security;
create policy internal_only on public.pnm_room_confirmations for all using (false) with check (false);
revoke all on public.pnm_room_confirmations from public, anon, authenticated, service_role;
grant select, insert, update on public.pnm_room_confirmations to service_role;
comment on table public.pnm_room_confirmations is 'Was This Right? One answer per player, room and day. Written by /api/poker/room-confirmation.';
do $$ begin
  if has_table_privilege('authenticated', 'public.pnm_room_confirmations', 'select')
    or has_table_privilege('anon', 'public.pnm_room_confirmations', 'select')
  then raise exception 'pnm_room_confirmations must stay private'; end if;
end $$;
