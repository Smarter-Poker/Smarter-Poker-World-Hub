-- =======================================================================
-- 20261223021200_offerwall_player_profile_explicit_access.sql
-- =======================================================================
-- TIER:        2
-- AUTHOR:      offer quality gate
-- AFFECTS:     public.offerwall_player_profile
-- IRREVERSIBLE: no
-- NEEDS:       20261223013500_offerwall_curated_activity_and_profile
--
-- WHY:
--   The installed profile migration granted ALL on offerwall_player_profile
--   to service_role. New public tables must revoke every API role, including
--   service_role, and then grant only the operations a caller uses.
--   /api/offerwall/profile reads and upserts with the service-role client.
--   Players read only their own rows through the existing owner policy.
--
-- HOW:
--   Revoke PUBLIC, anon, authenticated, and service_role, then grant
--   authenticated SELECT and service_role SELECT, INSERT, UPDATE.
--   The creation migration stays unchanged because it is already installed.
-- =======================================================================

BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

DO $pre$
BEGIN
  IF to_regclass('public.offerwall_player_profile') IS NULL THEN
    RAISE EXCEPTION 'pre-flight failed: public.offerwall_player_profile is missing';
  END IF;
  IF NOT has_table_privilege('authenticated', 'public.offerwall_player_profile', 'SELECT') THEN
    RAISE EXCEPTION 'pre-flight failed: authenticated cannot read offerwall_player_profile';
  END IF;
END
$pre$;

REVOKE ALL ON public.offerwall_player_profile FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.offerwall_player_profile TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.offerwall_player_profile TO service_role;

DO $post$
BEGIN
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.offerwall_player_profile'::regclass) THEN
    RAISE EXCEPTION 'post-apply failed: offerwall_player_profile row level security is off';
  END IF;
  IF NOT has_table_privilege('authenticated', 'public.offerwall_player_profile', 'SELECT')
     OR has_table_privilege('authenticated', 'public.offerwall_player_profile', 'INSERT')
     OR has_table_privilege('anon', 'public.offerwall_player_profile', 'SELECT')
     OR NOT has_table_privilege('service_role', 'public.offerwall_player_profile', 'SELECT')
     OR NOT has_table_privilege('service_role', 'public.offerwall_player_profile', 'INSERT')
     OR NOT has_table_privilege('service_role', 'public.offerwall_player_profile', 'UPDATE')
     OR has_table_privilege('service_role', 'public.offerwall_player_profile', 'DELETE')
     OR has_table_privilege('service_role', 'public.offerwall_player_profile', 'TRUNCATE') THEN
    RAISE EXCEPTION 'post-apply failed: offerwall_player_profile grants are not the declared boundary';
  END IF;
END
$post$;

COMMIT;
