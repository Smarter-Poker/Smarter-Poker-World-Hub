-- database_call_windows_only_the_watch_writes.sql
-- TIER: 1 (privileges only)   AFFECTS: public.database_call_windows
-- IRREVERSIBLE: no
--
-- 20261219002107 left the service role with the default table rights. Nothing
-- but scheduled_job_watch_v1 reads or writes this table, and that function runs
-- as its owner, so no API role needs any of them (ledger 198).
BEGIN;
SET LOCAL lock_timeout = '5s';
REVOKE ALL ON TABLE public.database_call_windows FROM PUBLIC, anon, authenticated, service_role;
COMMIT;
