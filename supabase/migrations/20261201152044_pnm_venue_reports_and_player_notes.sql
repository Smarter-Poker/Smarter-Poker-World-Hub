-- Poker Near Me venue page: Report A Problem and Player Notes (2026-12-01).
--
-- pnm_venue_reports: a player says a listing is wrong (a tournament time, a
-- closed room, a bad phone, address or website, or something else). Each
-- report is delivered through the existing owner route: it inserts one
-- live_help_tickets row marked [BUG], and the zz_bug_report_reaches_owner
-- trigger on that table puts it in the owner's Messenger "Report A Bug"
-- inbox with a phone push (fn_route_bug_report_to_owner). There is no second
-- delivery path. The report row and its ticket are written in one call, so
-- a report never exists without its delivery ticket.
--
-- pnm_venue_player_notes: a short recent-visit note from a signed-in player
-- ("1/3 running 4 tables Friday"). Notes are read only through
-- /api/poker/venue-notes, which never returns a user id and names only the
-- caller and the caller's accepted friends (the check-in privacy rule).
--
-- Neither table is readable or writable by anon or authenticated: the API
-- routes are the only door, and they hold the service identity.

create table public.pnm_venue_reports (
  id uuid primary key default gen_random_uuid(),
  venue_id integer not null references public.poker_venues(id) on delete cascade,
  field text not null
    constraint pnm_venue_reports_field_known
    check (field in ('time', 'closed', 'phone', 'address', 'website', 'other')),
  tournament_ref text
    constraint pnm_venue_reports_tournament_ref_short
    check (tournament_ref is null or char_length(tournament_ref) <= 200),
  details text not null
    constraint pnm_venue_reports_details_bounded
    check (char_length(btrim(details)) between 3 and 1000),
  reporter_user_id uuid references auth.users(id) on delete set null,
  ticket_id uuid not null references public.live_help_tickets(id) on delete cascade,
  status text not null default 'open'
    constraint pnm_venue_reports_status_known
    check (status in ('open', 'resolved', 'dismissed')),
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);

create index pnm_venue_reports_venue_created_idx
  on public.pnm_venue_reports (venue_id, created_at desc);
create unique index pnm_venue_reports_one_per_ticket
  on public.pnm_venue_reports (ticket_id);

alter table public.pnm_venue_reports enable row level security;
revoke all on public.pnm_venue_reports from public, anon, authenticated, service_role;
grant select, insert, update on public.pnm_venue_reports to service_role;

create table public.pnm_venue_player_notes (
  id uuid primary key default gen_random_uuid(),
  venue_id integer not null references public.poker_venues(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  body text not null
    constraint pnm_venue_player_notes_body_bounded
    check (char_length(btrim(body)) between 3 and 280),
  status text not null default 'visible'
    constraint pnm_venue_player_notes_status_known
    check (status in ('visible', 'removed_by_author', 'hidden_by_staff')),
  created_at timestamptz not null default now(),
  removed_at timestamptz
);

create index pnm_venue_player_notes_visible_idx
  on public.pnm_venue_player_notes (venue_id, created_at desc)
  where status = 'visible';
create index pnm_venue_player_notes_author_idx
  on public.pnm_venue_player_notes (user_id, created_at desc);

alter table public.pnm_venue_player_notes enable row level security;
revoke all on public.pnm_venue_player_notes from public, anon, authenticated, service_role;
grant select, insert, update on public.pnm_venue_player_notes to service_role;

-- One call writes the delivery ticket and the report together. The ticket
-- insert fires zz_bug_report_reaches_owner, the same trigger every Report A
-- Bug submission reaches the owner through.
create or replace function public.pnm_submit_venue_report(
  p_venue_id integer,
  p_field text,
  p_details text,
  p_tournament_ref text,
  p_reporter_user_id uuid,
  p_subject text,
  p_description text
) returns jsonb
language plpgsql
security definer
set search_path to 'pg_catalog', 'public'
as $function$
declare
  v_ticket uuid;
  v_report uuid;
begin
  if not exists (select 1 from public.poker_venues v where v.id = p_venue_id) then
    raise exception 'pnm_venue_report_unknown_venue' using errcode = 'P0002';
  end if;

  insert into public.live_help_tickets (user_id, subject, description, priority, status)
  values (p_reporter_user_id, '[BUG] ' || left(btrim(p_subject), 200), left(p_description, 7000), 'medium', 'open')
  returning id into v_ticket;

  insert into public.pnm_venue_reports (venue_id, field, tournament_ref, details, reporter_user_id, ticket_id)
  values (p_venue_id, p_field, nullif(btrim(coalesce(p_tournament_ref, '')), ''), btrim(p_details), p_reporter_user_id, v_ticket)
  returning id into v_report;

  return jsonb_build_object(
    'report_id', v_report,
    'ticket_id', v_ticket,
    'reference', 'BUG-' || upper(left(v_ticket::text, 8)),
    'delivery_status', (select d.status from public.bug_report_deliveries d
                         where d.source_table = 'live_help_tickets' and d.source_id = v_ticket));
end
$function$;

revoke all on function public.pnm_submit_venue_report(integer, text, text, text, uuid, text, text) from public, anon, authenticated;
grant execute on function public.pnm_submit_venue_report(integer, text, text, text, uuid, text, text) to service_role;
