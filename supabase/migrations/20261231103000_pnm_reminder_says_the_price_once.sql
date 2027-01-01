-- TIER: 2   AFFECTS: smarter_private.pnm_queue_tournament_reminders (message wording only)
-- IRREVERSIBLE: no
-- The first rolled-back send on production read "$50 $50 Friday Freezeout": many
-- rooms put the price in the tournament's name. It is added only when the name
-- has none. The installed body is pinned; nothing else in it changes.
begin;
set local lock_timeout = '3s';
do $$
declare
  body text := pg_get_functiondef('smarter_private.pnm_queue_tournament_reminders(timestamptz)'::regprocedure);
begin
  if md5(body) <> '9795e693ba0b797e3b01dcf75951e692' then raise exception 'reminder sender changed since it was read'; end if;
  execute replace(body, 'case when r.buy_in > 0 then',
    'case when r.buy_in > 0 and strpos(coalesce(r.tournament_name, ''''), ''$'') = 0 then');
  if md5(pg_get_functiondef('smarter_private.pnm_queue_tournament_reminders(timestamptz)'::regprocedure)) <> 'fbad46085f9db06668ed507ca2d1babc'
    or has_function_privilege('authenticated', 'smarter_private.pnm_queue_tournament_reminders(timestamptz)', 'execute')
  then raise exception 'reminder wording post-check failed'; end if;
end $$;
commit;
