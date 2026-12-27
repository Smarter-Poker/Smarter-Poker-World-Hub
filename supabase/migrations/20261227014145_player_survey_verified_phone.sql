-- TIER: 2
-- AUTHOR: World Hub
-- AFFECTS: public.fn_player_survey_device and public.player_survey_devices
-- IRREVERSIBLE: no
-- WHY: Fresh browser storage must not create another survey reward identity.
-- HOW: Include a survey-specific digest of the server's permanent verified
-- number binding in the existing atomic reservation. Preserve paid history.
BEGIN;
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '8s';

DO $pre$
BEGIN
  IF md5(pg_get_functiondef('public.fn_player_survey_device(uuid,text,text,boolean)'::regprocedure))
      IS DISTINCT FROM '65dfac2e68de8654652a13063af5294a'
  THEN RAISE EXCEPTION 'Survey device guard changed'; END IF;
  IF NOT has_table_privilege('service_role','public.ca_signup_promo_verified_phones','SELECT')
    OR has_table_privilege('authenticated','public.ca_signup_promo_verified_phones','INSERT,UPDATE,DELETE')
  THEN RAISE EXCEPTION 'Verified phone permissions changed'; END IF;
END
$pre$;

-- Only a service-recorded binding is evidence. Never infer an identity from a
-- profile field alone. Do not modify answers, prior results or wallet receipts.
INSERT INTO public.player_survey_devices (device_hash, user_id)
SELECT DISTINCT ON (v.phone_hash)
  encode(sha256(convert_to('player_profile_survey:v1:phone:' || v.phone_hash, 'UTF8')), 'hex'),
  s.user_id
FROM public.player_profile_survey s
JOIN public.ca_signup_promo_verified_phones v ON v.user_id = s.user_id
WHERE (s.rewarded_at IS NOT NULL OR s.quality_passed IS TRUE)
  AND v.phone_hash ~ '^[a-f0-9]{64}$'
ORDER BY v.phone_hash, s.rewarded_at NULLS LAST, s.user_id
ON CONFLICT (device_hash) DO NOTHING;

CREATE OR REPLACE FUNCTION public.fn_player_survey_device(
  p_user_id uuid, p_signed_hash text, p_login_hash text, p_claim boolean
) RETURNS boolean
LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''
AS $body$
DECLARE
  phone_key text;
  current_binding text;
  original_binding text;
BEGIN
  IF p_user_id IS NULL OR p_claim IS NULL OR p_signed_hash IS NULL OR p_login_hash IS NULL
     OR p_signed_hash !~ '^[a-f0-9]{64}$' OR p_login_hash !~ '^[a-f0-9]{64}$'
  THEN RETURN false; END IF;

  SELECT v.phone_hash, CASE WHEN p.phone_verified IS TRUE AND p.phone ~ '^[+][1-9][0-9]{6,14}$'
    THEN encode(extensions.digest('signup-phone:' || substr(p.phone, 2), 'sha256'), 'hex') END
    INTO original_binding, current_binding
    FROM public.profiles p
    LEFT JOIN public.ca_signup_promo_verified_phones v ON v.user_id = p.id
    WHERE p.id = p_user_id;

  IF original_binding ~ '^[a-f0-9]{64}$' THEN
    phone_key := encode(sha256(convert_to('player_profile_survey:v1:phone:' || original_binding, 'UTF8')), 'hex');
  END IF;
  IF p_claim THEN
    IF phone_key IS NULL OR current_binding IS NULL THEN
      RAISE EXCEPTION USING ERRCODE = 'PS002', MESSAGE = 'Verified phone required';
    END IF;
    IF original_binding IS DISTINCT FROM current_binding THEN
      RAISE EXCEPTION USING ERRCODE = 'PS003', MESSAGE = 'Verified phone binding changed';
    END IF;
    -- A shared key waits for the first transaction. Always acquire in key order.
    INSERT INTO public.player_survey_devices (device_hash, user_id)
      SELECT DISTINCT key, p_user_id FROM unnest(ARRAY[p_signed_hash, p_login_hash, phone_key]) AS keys(key)
      ORDER BY key
      ON CONFLICT (device_hash) DO NOTHING;
  END IF;
  IF EXISTS (SELECT FROM public.player_survey_devices
             WHERE device_hash IN (p_signed_hash, p_login_hash, phone_key) AND user_id <> p_user_id)
  THEN
    -- Roll back the other key too. A refused request cannot reserve a fresh alias.
    RAISE EXCEPTION USING ERRCODE = 'PS001', MESSAGE = 'Survey device unavailable';
  END IF;
  RETURN true;
EXCEPTION WHEN SQLSTATE 'PS001' THEN
  RETURN false;
END
$body$;

DO $post$
DECLARE
  fn regprocedure := 'public.fn_player_survey_device(uuid,text,text,boolean)'::regprocedure;
BEGIN
  IF has_function_privilege('anon', fn, 'EXECUTE')
    OR has_function_privilege('authenticated', fn, 'EXECUTE')
    OR NOT has_function_privilege('service_role', fn, 'EXECUTE')
    OR (SELECT prosecdef FROM pg_proc WHERE oid = fn)
    OR EXISTS (
      SELECT FROM public.player_profile_survey s
      JOIN public.ca_signup_promo_verified_phones v ON v.user_id = s.user_id
      WHERE (s.rewarded_at IS NOT NULL OR s.quality_passed IS TRUE)
        AND v.phone_hash ~ '^[a-f0-9]{64}$'
        AND NOT EXISTS (SELECT FROM public.player_survey_devices d
          WHERE d.device_hash = encode(sha256(convert_to('player_profile_survey:v1:phone:' || v.phone_hash, 'UTF8')), 'hex'))
    )
  THEN RAISE EXCEPTION 'Survey identity verification failed'; END IF;
END
$post$;
COMMIT;
