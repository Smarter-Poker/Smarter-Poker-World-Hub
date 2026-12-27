-- =======================================================================
-- 20261223171047_offerwall_ledger_is_readable_by_the_server_that_checks_it.sql
-- =======================================================================
-- TIER:        2
-- AUTHOR:      production alerts fleet (PRIMARY)
-- AFFECTS:     public.offerwall_ledger (SELECT grant only)
-- IRREVERSIBLE: no
-- NEEDS:       20261222180335_offerwall_ledger_explicit_access
--
-- WHY:
--   20261222180335 took every privilege on offerwall_ledger away from
--   service_role because no server code read the table then. World Hub #4675
--   (live 2026-12-23) added three server readers: the chargeback check in
--   /api/offerwall/launch, the completed list in /api/offerwall/feed and the
--   P&L in /api/admin/micro-task-health. Every read has been refused with
--   42501 since (14 refusals, 16:58 to 17:00 UTC), and each reader took the
--   refusal for "no rows".
--
-- HOW:
--   Grant service_role SELECT, the one operation those callers use. Writes
--   stay with fn_offerwall_settle. Nothing changes for players or anon.
--
-- ROLLBACK:
--   REVOKE SELECT ON public.offerwall_ledger FROM service_role;
-- =======================================================================

BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

DO $pre$
BEGIN
  IF to_regclass('public.offerwall_ledger') IS NULL THEN
    RAISE EXCEPTION 'pre-flight failed: public.offerwall_ledger is missing';
  END IF;
END
$pre$;

GRANT SELECT ON public.offerwall_ledger TO service_role;

DO $post$
BEGIN
  IF NOT has_table_privilege('service_role', 'public.offerwall_ledger', 'SELECT') THEN
    RAISE EXCEPTION 'post-apply failed: service_role cannot read offerwall_ledger';
  END IF;
  IF has_table_privilege('service_role', 'public.offerwall_ledger', 'INSERT')
     OR has_table_privilege('service_role', 'public.offerwall_ledger', 'UPDATE')
     OR has_table_privilege('service_role', 'public.offerwall_ledger', 'DELETE')
     OR has_table_privilege('anon', 'public.offerwall_ledger', 'SELECT')
     OR has_table_privilege('authenticated', 'public.offerwall_ledger', 'INSERT') THEN
    RAISE EXCEPTION 'post-apply failed: offerwall_ledger grants are wider than one server read';
  END IF;
END
$post$;

COMMIT;
