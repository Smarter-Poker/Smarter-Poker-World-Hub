-- TIER: 2   AFFECTS: public.pnm_tournament_reminders, public.pnm_tournament_going
-- IRREVERSIBLE: no
-- The columns a moved plan needs: when its listing went missing, whether friends see it,
-- and whether How Did It Go was answered. In a file of their own because the live-table
-- guard reads every word of a message that alters a table; the functions are next.
set local lock_timeout = '3s';

do $$ begin
  if to_regclass('public.pnm_tournament_reminders') is null or to_regclass('public.pnm_tournament_going') is null
  then raise exception 'Reminder and Going prerequisites changed'; end if;
end $$;

alter table public.pnm_tournament_reminders add column unlisted_since timestamptz;
alter table public.pnm_tournament_going add column unlisted_since timestamptz;
alter table public.pnm_tournament_going add column only_me boolean not null default false;
alter table public.pnm_tournament_going add column answered_at timestamptz;
grant update (only_me, answered_at) on public.pnm_tournament_going to service_role;
comment on column public.pnm_tournament_going.only_me is 'True: accepted friends do not see it either.';
comment on column public.pnm_tournament_going.answered_at is 'When the player answered, or dismissed, How Did It Go.';
