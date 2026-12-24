-- =======================================================================
-- 20261224205311_player_survey_is_written_by_the_server_only.sql
-- =======================================================================
-- TIER:        2
-- AUTHOR:      Earn Diamonds
-- AFFECTS:     public.player_profile_survey (grants and two policies)
-- IRREVERSIBLE: no
-- NEEDS:       20261223020414_player_survey_explicit_access
--
-- WHY:
--   A signed-in browser could INSERT and UPDATE its own survey row, every
--   column included. completed_at and rewarded_at are what the 10-chip survey
--   referral reward and the feed read as "this player finished and was paid",
--   so a player could write both without answering. Every real write goes
--   through /api/player-survey/*, which uses the service role. No page writes
--   the table.
--
-- HOW:
--   Take INSERT and UPDATE from authenticated and drop the two owner write
--   policies. Players still read their own row, admins still read all, and
--   the service role is unchanged. No row changes.
-- =======================================================================

BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

DO $pre$
BEGIN
  IF to_regclass('public.player_profile_survey') IS NULL THEN
    RAISE EXCEPTION 'pre-flight failed: player_profile_survey is missing';
  END IF;
  IF NOT has_table_privilege('service_role', 'public.player_profile_survey', 'INSERT')
     OR NOT has_table_privilege('service_role', 'public.player_profile_survey', 'UPDATE') THEN
    RAISE EXCEPTION 'pre-flight failed: the survey API could not write without the browser grant';
  END IF;
END
$pre$;

REVOKE INSERT, UPDATE ON public.player_profile_survey FROM authenticated;
DROP POLICY IF EXISTS player_profile_survey_owner_insert ON public.player_profile_survey;
DROP POLICY IF EXISTS player_profile_survey_owner_update ON public.player_profile_survey;

DO $post$
BEGIN
  IF has_any_column_privilege('authenticated', 'public.player_profile_survey', 'INSERT')
     OR has_any_column_privilege('authenticated', 'public.player_profile_survey', 'UPDATE')
     OR has_table_privilege('authenticated', 'public.player_profile_survey', 'DELETE')
     OR has_any_column_privilege('anon', 'public.player_profile_survey', 'INSERT, UPDATE') THEN
    RAISE EXCEPTION 'post-apply failed: a browser can still write a survey row';
  END IF;
  IF NOT has_table_privilege('authenticated', 'public.player_profile_survey', 'SELECT')
     OR NOT has_table_privilege('service_role', 'public.player_profile_survey', 'SELECT')
     OR NOT has_table_privilege('service_role', 'public.player_profile_survey', 'INSERT')
     OR NOT has_table_privilege('service_role', 'public.player_profile_survey', 'UPDATE') THEN
    RAISE EXCEPTION 'post-apply failed: a read or a server write was lost';
  END IF;
END
$post$;

COMMIT;

-- =======================================================================
-- ROLLBACK (paste into a new _revert_ migration file to undo)
-- =======================================================================
-- BEGIN;
-- GRANT INSERT, UPDATE ON public.player_profile_survey TO authenticated;
-- CREATE POLICY player_profile_survey_owner_insert ON public.player_profile_survey
--   FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
-- CREATE POLICY player_profile_survey_owner_update ON public.player_profile_survey
--   FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
-- COMMIT;
