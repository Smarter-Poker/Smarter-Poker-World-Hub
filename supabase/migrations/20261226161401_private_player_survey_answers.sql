-- TIER:        2
-- AUTHOR:      World Hub
-- AFFECTS:     RLS on public.player_profile_survey and public.player_profile_survey_attempts
-- IRREVERSIBLE: no
-- NEEDS:       20261224205311_player_survey_is_written_by_the_server_only
-- WHY: Removing the settings editor alone still exposes answers through PostgREST.
-- HOW: Remove both self-read paths. Preserve administrative review and the
-- service API which returns drafts only while the attempt is in progress.
BEGIN;
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '8s';

DO $pre$
BEGIN
  IF to_regclass('public.player_profile_survey') IS NULL
     OR to_regclass('public.player_profile_survey_attempts') IS NULL THEN
    RAISE EXCEPTION 'pre-flight failed: survey relations are missing';
  END IF;
END
$pre$;

DROP POLICY IF EXISTS player_profile_survey_owner_read ON public.player_profile_survey;
DROP POLICY IF EXISTS player_profile_survey_attempts_owner_read ON public.player_profile_survey_attempts;

DO $post$
DECLARE
  survey_table text;
  relation regclass;
BEGIN
  FOREACH survey_table IN ARRAY ARRAY['player_profile_survey', 'player_profile_survey_attempts'] LOOP
    relation := ('public.' || survey_table)::regclass;
    IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = relation)
       OR EXISTS (SELECT FROM pg_policy WHERE polrelid = relation
                  AND polname <> survey_table || '_admin_read')
       OR NOT EXISTS (SELECT FROM pg_policy WHERE polrelid = relation
                      AND polname = survey_table || '_admin_read' AND polcmd = 'r'
                      AND pg_get_expr(polqual, polrelid) IN ('fn_player_survey_admin()', 'public.fn_player_survey_admin()'))
       OR NOT has_table_privilege('service_role', relation, 'SELECT')
       OR NOT has_table_privilege('service_role', relation, 'INSERT')
       OR NOT has_table_privilege('service_role', relation, 'UPDATE') THEN
      RAISE EXCEPTION 'post-apply failed: unexpected survey access on %', relation;
    END IF;
  END LOOP;
END
$post$;
COMMIT;

-- ROLLBACK (new migration only)
-- BEGIN;
-- CREATE POLICY player_profile_survey_owner_read ON public.player_profile_survey
--   FOR SELECT TO authenticated USING (auth.uid() = user_id);
-- CREATE POLICY player_profile_survey_attempts_owner_read ON public.player_profile_survey_attempts
--   FOR SELECT TO authenticated USING (auth.uid() = user_id);
-- COMMIT;
