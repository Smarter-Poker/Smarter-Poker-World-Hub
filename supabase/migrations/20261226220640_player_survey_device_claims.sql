-- TIER: 2
-- AUTHOR: World Hub
-- AFFECTS: public.player_survey_devices, public.fn_player_survey_device
-- IRREVERSIBLE: no
-- WHY: One lifetime survey per device across accounts, including simultaneous starts.
-- HOW: Reserve both survey-scoped digests together. No raw identifier, IP or answers.
BEGIN;
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '8s';

DO $pre$
BEGIN
  IF to_regclass('public.player_survey_devices') IS NOT NULL OR
     EXISTS (SELECT FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND proname = 'fn_player_survey_device')
  THEN RAISE EXCEPTION 'Survey device guard already exists'; END IF;
END
$pre$;

CREATE TABLE public.player_survey_devices (
  device_hash text PRIMARY KEY CHECK (device_hash ~ '^[a-f0-9]{64}$'),
  user_id uuid NOT NULL,
  claimed_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.player_survey_devices ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.player_survey_devices FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT ON TABLE public.player_survey_devices TO service_role;
CREATE POLICY player_survey_device_read ON public.player_survey_devices
  FOR SELECT TO service_role USING (true);
CREATE POLICY player_survey_device_insert ON public.player_survey_devices
  FOR INSERT TO service_role WITH CHECK (true);

CREATE FUNCTION public.fn_player_survey_device(
  p_user_id uuid, p_signed_hash text, p_login_hash text, p_claim boolean
) RETURNS boolean
LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''
AS $body$
BEGIN
  IF p_user_id IS NULL OR p_claim IS NULL OR p_signed_hash IS NULL OR p_login_hash IS NULL
     OR p_signed_hash !~ '^[a-f0-9]{64}$' OR p_login_hash !~ '^[a-f0-9]{64}$'
  THEN RETURN false; END IF;

  IF p_claim THEN
    -- A shared key waits for the first transaction. Always acquire in key order.
    INSERT INTO public.player_survey_devices (device_hash, user_id)
      SELECT DISTINCT key, p_user_id FROM unnest(ARRAY[p_signed_hash, p_login_hash]) AS keys(key)
      ORDER BY key
      ON CONFLICT (device_hash) DO NOTHING;
  END IF;
  IF EXISTS (SELECT FROM public.player_survey_devices
             WHERE device_hash IN (p_signed_hash, p_login_hash) AND user_id <> p_user_id)
  THEN
    -- Roll back the other key too. A refused request cannot reserve a fresh alias.
    RAISE EXCEPTION USING ERRCODE = 'PS001', MESSAGE = 'Survey device unavailable';
  END IF;
  RETURN true;
EXCEPTION WHEN SQLSTATE 'PS001' THEN
  RETURN false;
END
$body$;

REVOKE ALL ON FUNCTION public.fn_player_survey_device(uuid,text,text,boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_player_survey_device(uuid,text,text,boolean) TO service_role;

DO $post$
DECLARE
  fn regprocedure := 'public.fn_player_survey_device(uuid,text,text,boolean)'::regprocedure;
  rel regclass := 'public.player_survey_devices'::regclass;
BEGIN
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = rel)
     OR has_function_privilege('anon', fn, 'EXECUTE') OR has_function_privilege('authenticated', fn, 'EXECUTE')
     OR has_table_privilege('anon', rel, 'SELECT,INSERT,UPDATE,DELETE')
     OR has_table_privilege('authenticated', rel, 'SELECT,INSERT,UPDATE,DELETE')
     OR NOT has_function_privilege('service_role', fn, 'EXECUTE')
     OR NOT has_table_privilege('service_role', rel, 'SELECT')
     OR NOT has_table_privilege('service_role', rel, 'INSERT')
     OR NOT (SELECT rolbypassrls FROM pg_roles WHERE rolname = 'service_role')
  THEN RAISE EXCEPTION 'Survey device privileges incorrect'; END IF;
END
$post$;
COMMIT;
-- Rollback after withdrawing dependent routes: revoke EXECUTE on function
-- public.fn_player_survey_device(uuid,text,text,boolean) from service_role;
-- Retain the private claims to prevent duplicate awards on recovery.
