-- =======================================================================
-- 20261222180335_offerwall_ledger_explicit_access.sql
-- =======================================================================
-- TIER:        2
-- AUTHOR:      offerwall earn diamonds
-- AFFECTS:     public.offerwall_ledger
-- IRREVERSIBLE: no
-- NEEDS:       20261222174932_offerwall_diamond_ledger_schema
--
-- WHY:
--   The installed ledger migration granted ALL on offerwall_ledger to
--   service_role. New public tables must revoke every API role, including
--   service_role, and then grant only the operations a caller uses.
--   Credits go through fn_offerwall_settle, which is SECURITY DEFINER and
--   owned by postgres, so service_role needs no direct table privilege.
--   Players read only their own rows through the existing owner policy.
--
-- HOW:
--   Revoke PUBLIC, anon, authenticated, and service_role, then grant
--   authenticated SELECT again. The creation migration stays unchanged
--   because it is already installed.
-- =======================================================================

BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

DO $pre$
BEGIN
  IF to_regclass('public.offerwall_ledger') IS NULL THEN
    RAISE EXCEPTION 'pre-flight failed: public.offerwall_ledger is missing';
  END IF;
  IF NOT has_table_privilege('authenticated', 'public.offerwall_ledger', 'SELECT') THEN
    RAISE EXCEPTION 'pre-flight failed: authenticated cannot read offerwall_ledger';
  END IF;
END
$pre$;

REVOKE ALL ON public.offerwall_ledger FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.offerwall_ledger TO authenticated;

DO $post$
BEGIN
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.offerwall_ledger'::regclass) THEN
    RAISE EXCEPTION 'post-apply failed: offerwall_ledger row level security is off';
  END IF;
  IF NOT has_table_privilege('authenticated', 'public.offerwall_ledger', 'SELECT')
     OR has_table_privilege('authenticated', 'public.offerwall_ledger', 'INSERT')
     OR has_table_privilege('anon', 'public.offerwall_ledger', 'SELECT')
     OR has_table_privilege('service_role', 'public.offerwall_ledger', 'SELECT')
     OR has_table_privilege('service_role', 'public.offerwall_ledger', 'INSERT') THEN
    RAISE EXCEPTION 'post-apply failed: offerwall_ledger grants are not the declared boundary';
  END IF;
  IF NOT has_function_privilege('service_role', 'public.fn_offerwall_settle(text,text,text,uuid,text,integer,numeric,integer,jsonb,jsonb)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.fn_offerwall_settle(text,text,text,uuid,text,integer,numeric,integer,jsonb,jsonb)', 'EXECUTE') THEN
    RAISE EXCEPTION 'post-apply failed: fn_offerwall_settle execute grants changed';
  END IF;
END
$post$;

COMMIT;
