-- TIER: 1   AFFECTS: grants on public.pnm_tournament_reminders
-- IRREVERSIBLE: no
-- The creation migration granted service_role what it needs but did not first
-- take back Supabase's default grants, so it also held update, truncate,
-- references and trigger. The server only reads, adds and removes reminders.
begin;
set local lock_timeout = '3s';
revoke all on public.pnm_tournament_reminders from public, anon, authenticated, service_role;
grant select, insert, delete on public.pnm_tournament_reminders to service_role;
do $$
begin
  if (select string_agg(privilege_type, ',' order by privilege_type) from information_schema.role_table_grants
      where table_schema = 'public' and table_name = 'pnm_tournament_reminders' and grantee = 'service_role') <> 'DELETE,INSERT,SELECT'
    or exists (select from information_schema.role_table_grants where table_schema = 'public'
      and table_name = 'pnm_tournament_reminders' and grantee in ('anon', 'authenticated', 'PUBLIC'))
  then raise exception 'reminder table access post-check failed'; end if;
end $$;
commit;
