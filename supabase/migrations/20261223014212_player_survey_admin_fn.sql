-- TIER: 2
-- AUTHOR: Grok
-- AFFECTS: public.fn_player_survey_admin
-- IRREVERSIBLE: no
-- WHY: Admin survey review needs a role check without naming a live relation
-- beside policy DDL.
-- HOW: Service and authenticated may execute the boolean helper.

BEGIN;

CREATE FUNCTION public.fn_player_survey_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid()
      AND (COALESCE(p.is_admin, false) OR COALESCE(p.role, '') IN ('admin', 'superadmin', 'god'))
  );
$$;

REVOKE ALL ON FUNCTION public.fn_player_survey_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_player_survey_admin() TO authenticated, service_role;

COMMIT;
