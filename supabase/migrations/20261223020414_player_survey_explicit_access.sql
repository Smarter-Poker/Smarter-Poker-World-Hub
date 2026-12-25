-- =======================================================================
-- 20261223020414_player_survey_explicit_access.sql
-- =======================================================================
-- TIER:        2
-- AUTHOR:      Grok
-- AFFECTS:     public.player_profile_survey, public.player_profile_survey_attempts,
--              public.player_survey_referral_chip_awards
-- IRREVERSIBLE: no
-- NEEDS:       20261223014209_player_profile_survey
--
-- WHY:
--   The installed survey creation migration revoked PUBLIC, anon and
--   authenticated, then granted ALL on the three new relations to
--   service_role. New public relations must revoke every API role,
--   including service_role, and then grant only the operations a caller
--   uses. The survey APIs use the service role to read and write survey
--   rows, attempts, and referral chip receipts. Players keep the owner
--   grants already installed. The creation migration stays unchanged
--   because it is already installed.
--
-- HOW:
--   Revoke PUBLIC, anon, authenticated, and service_role on each
--   relation, then grant back the authenticated owner operations and
--   the service-role operations the APIs use.
-- =======================================================================

BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

DO $pre$
BEGIN
  IF to_regclass('public.player_profile_survey') IS NULL
     OR to_regclass('public.player_profile_survey_attempts') IS NULL
     OR to_regclass('public.player_survey_referral_chip_awards') IS NULL THEN
    RAISE EXCEPTION 'pre-flight failed: a player survey relation is missing';
  END IF;
  IF NOT has_table_privilege('authenticated', 'public.player_profile_survey', 'SELECT')
     OR NOT has_table_privilege('service_role', 'public.player_profile_survey', 'SELECT') THEN
    RAISE EXCEPTION 'pre-flight failed: survey grants are not the installed boundary';
  END IF;
END
$pre$;

REVOKE ALL ON public.player_profile_survey FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON public.player_profile_survey_attempts FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON public.player_survey_referral_chip_awards FROM PUBLIC, anon, authenticated, service_role;

GRANT SELECT, INSERT, UPDATE ON public.player_profile_survey TO authenticated;
GRANT SELECT ON public.player_profile_survey_attempts TO authenticated;
GRANT SELECT ON public.player_survey_referral_chip_awards TO authenticated;

GRANT SELECT, INSERT, UPDATE ON public.player_profile_survey TO service_role;
GRANT SELECT, INSERT, UPDATE ON public.player_profile_survey_attempts TO service_role;
GRANT SELECT, INSERT ON public.player_survey_referral_chip_awards TO service_role;

DO $post$
BEGIN
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.player_profile_survey'::regclass)
     OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.player_profile_survey_attempts'::regclass)
     OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.player_survey_referral_chip_awards'::regclass) THEN
    RAISE EXCEPTION 'post-apply failed: player survey row level security is off';
  END IF;
  IF NOT has_table_privilege('authenticated', 'public.player_profile_survey', 'SELECT')
     OR NOT has_table_privilege('authenticated', 'public.player_profile_survey', 'INSERT')
     OR NOT has_table_privilege('authenticated', 'public.player_profile_survey', 'UPDATE')
     OR has_table_privilege('authenticated', 'public.player_profile_survey', 'DELETE')
     OR has_table_privilege('anon', 'public.player_profile_survey', 'SELECT')
     OR NOT has_table_privilege('service_role', 'public.player_profile_survey', 'SELECT')
     OR NOT has_table_privilege('service_role', 'public.player_profile_survey', 'INSERT')
     OR NOT has_table_privilege('service_role', 'public.player_profile_survey', 'UPDATE')
     OR has_table_privilege('service_role', 'public.player_profile_survey', 'DELETE')
     OR has_table_privilege('service_role', 'public.player_profile_survey', 'TRUNCATE') THEN
    RAISE EXCEPTION 'post-apply failed: player_profile_survey grants are not the declared boundary';
  END IF;
  IF NOT has_table_privilege('authenticated', 'public.player_profile_survey_attempts', 'SELECT')
     OR has_table_privilege('authenticated', 'public.player_profile_survey_attempts', 'INSERT')
     OR has_table_privilege('anon', 'public.player_profile_survey_attempts', 'SELECT')
     OR NOT has_table_privilege('service_role', 'public.player_profile_survey_attempts', 'SELECT')
     OR NOT has_table_privilege('service_role', 'public.player_profile_survey_attempts', 'INSERT')
     OR NOT has_table_privilege('service_role', 'public.player_profile_survey_attempts', 'UPDATE')
     OR has_table_privilege('service_role', 'public.player_profile_survey_attempts', 'DELETE')
     OR has_table_privilege('service_role', 'public.player_profile_survey_attempts', 'TRUNCATE') THEN
    RAISE EXCEPTION 'post-apply failed: player_profile_survey_attempts grants are not the declared boundary';
  END IF;
  IF NOT has_table_privilege('authenticated', 'public.player_survey_referral_chip_awards', 'SELECT')
     OR has_table_privilege('authenticated', 'public.player_survey_referral_chip_awards', 'INSERT')
     OR has_table_privilege('anon', 'public.player_survey_referral_chip_awards', 'SELECT')
     OR NOT has_table_privilege('service_role', 'public.player_survey_referral_chip_awards', 'SELECT')
     OR NOT has_table_privilege('service_role', 'public.player_survey_referral_chip_awards', 'INSERT')
     OR has_table_privilege('service_role', 'public.player_survey_referral_chip_awards', 'UPDATE')
     OR has_table_privilege('service_role', 'public.player_survey_referral_chip_awards', 'DELETE')
     OR has_table_privilege('service_role', 'public.player_survey_referral_chip_awards', 'TRUNCATE') THEN
    RAISE EXCEPTION 'post-apply failed: player_survey_referral_chip_awards grants are not the declared boundary';
  END IF;
END
$post$;

COMMIT;
