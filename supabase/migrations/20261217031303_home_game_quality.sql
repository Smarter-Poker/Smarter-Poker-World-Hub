-- Tier 2. AUTHOR: Home Games. AFFECTS: server-only aggregate counts. No DDL on identity or game tables.
BEGIN;
SET LOCAL lock_timeout='3s';
DO $pre$
BEGIN
 IF to_regclass('public.hg_claim_failures') IS NULL OR EXISTS(SELECT 1 FROM pg_proc WHERE pronamespace='public'::regnamespace
  AND proname IN ('hg_claim_failure','hg_read_quality')) THEN RAISE EXCEPTION 'quality dependencies'; END IF;
END $pre$;
CREATE FUNCTION public.hg_claim_failure(p_category text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
BEGIN
 IF p_category IS NULL OR p_category NOT IN ('conflict','internal','rejected') THEN RAISE EXCEPTION 'INVALID_CATEGORY'; END IF;
 INSERT INTO public.hg_claim_failures(day,category) VALUES(current_date,p_category)
 ON CONFLICT(day,category) DO UPDATE SET attempts=public.hg_claim_failures.attempts+1;
END $$;
CREATE FUNCTION public.hg_read_quality() RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 SELECT jsonb_build_object(
  'verifiedPhones',(SELECT count(DISTINCT g.owner_id) FROM public.commander_home_groups g JOIN public.profiles p ON p.id=g.owner_id WHERE g.is_active AND p.phone_verified),
  'claimFailures',coalesce(sum(attempts),0),'claimConflicts',coalesce(sum(attempts) FILTER(WHERE category='conflict'),0),
  'claimErrors',coalesce(sum(attempts) FILTER(WHERE category='internal'),0))
 FROM public.hg_claim_failures WHERE day BETWEEN current_date-6 AND current_date
$$;
REVOKE ALL ON FUNCTION public.hg_claim_failure(text),public.hg_read_quality() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.hg_claim_failure(text),public.hg_read_quality() TO service_role;
DO $verify$
BEGIN
 IF has_function_privilege('authenticated','public.hg_read_quality()','EXECUTE') OR
    has_function_privilege('anon','public.hg_claim_failure(text)','EXECUTE') OR
    NOT has_function_privilege('service_role','public.hg_read_quality()','EXECUTE') THEN RAISE EXCEPTION 'quality boundary'; END IF;
END $verify$;
COMMIT;
-- BEGIN;
-- DROP FUNCTION public.hg_claim_failure(text),public.hg_read_quality();
-- COMMIT;
