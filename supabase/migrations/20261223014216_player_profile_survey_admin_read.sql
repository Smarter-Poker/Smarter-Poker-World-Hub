-- TIER: 2
-- AUTHOR: Grok
-- AFFECTS: admin read policies for player survey rows
-- IRREVERSIBLE: no
-- WHY: Admins review flagged survey responses.
-- HOW: Policies call fn_player_survey_admin and do not name a live relation.

BEGIN;

CREATE POLICY player_profile_survey_admin_read
  ON public.player_profile_survey FOR SELECT TO authenticated
  USING (public.fn_player_survey_admin());

CREATE POLICY player_profile_survey_attempts_admin_read
  ON public.player_profile_survey_attempts FOR SELECT TO authenticated
  USING (public.fn_player_survey_admin());

COMMIT;
