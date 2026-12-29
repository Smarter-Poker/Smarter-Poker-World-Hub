-- TIER: 2. AUTHOR: Home Games. AFFECTS: authenticated owner and invitation permissions.
-- Verify the installed function bodies, explicitly deny public access and
-- exercise the refusal path inside a subtransaction with synthetic IDs.
-- Recovery: roll forward with checked grants. Do not restore anonymous access.
BEGIN;
SET LOCAL lock_timeout='2s';
SET LOCAL statement_timeout='10s';

-- @live-proof: md5(pg_get_functiondef('public.hg_bind_home_invitation(uuid,uuid)'::regprocedure)) = '4575da1f4500405ec4023395cec45f4a'
DO $verify$
BEGIN
 IF md5(pg_get_functiondef('public.hg_bind_home_invitation(uuid,uuid)'::regprocedure)) IS DISTINCT FROM '4575da1f4500405ec4023395cec45f4a' THEN
   RAISE EXCEPTION 'pre-flight failed: hg_bind_home_invitation changed';
 END IF;
END $verify$;
REVOKE ALL ON FUNCTION public.hg_bind_home_invitation(uuid,uuid) FROM PUBLIC,anon;
-- @probe-for: public.hg_bind_home_invitation
DO $probe$
BEGIN
 IF has_function_privilege('anon','public.hg_bind_home_invitation(uuid,uuid)','EXECUTE')
    OR NOT has_function_privilege('authenticated','public.hg_bind_home_invitation(uuid,uuid)','EXECUTE') THEN
   RAISE EXCEPTION 'incorrect grants: hg_bind_home_invitation';
 END IF;
 PERFORM set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
 BEGIN
   PERFORM public.hg_bind_home_invitation(gen_random_uuid(),gen_random_uuid());
   RAISE EXCEPTION 'unexpected access: hg_bind_home_invitation';
 EXCEPTION WHEN raise_exception THEN
   IF SQLERRM <> 'LINK_UNAVAILABLE' THEN RAISE; END IF;
 END;
 RAISE EXCEPTION 'probe-unwind';
EXCEPTION WHEN raise_exception THEN
 IF SQLERRM <> 'probe-unwind' THEN RAISE; END IF;
END $probe$;

-- @live-proof: md5(pg_get_functiondef('public.hg_plan_join(uuid)'::regprocedure)) = '373e54259c5965199dd0284d10e0301d'
DO $verify$
BEGIN
 IF md5(pg_get_functiondef('public.hg_plan_join(uuid)'::regprocedure)) IS DISTINCT FROM '373e54259c5965199dd0284d10e0301d' THEN
   RAISE EXCEPTION 'pre-flight failed: hg_plan_join changed';
 END IF;
END $verify$;
REVOKE ALL ON FUNCTION public.hg_plan_join(uuid) FROM PUBLIC,anon;
-- @probe-for: public.hg_plan_join
DO $probe$
BEGIN
 IF has_function_privilege('anon','public.hg_plan_join(uuid)','EXECUTE')
    OR NOT has_function_privilege('authenticated','public.hg_plan_join(uuid)','EXECUTE') THEN
   RAISE EXCEPTION 'incorrect grants: hg_plan_join';
 END IF;
 PERFORM set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
 BEGIN
   PERFORM public.hg_plan_join(gen_random_uuid());
   RAISE EXCEPTION 'unexpected access: hg_plan_join';
 EXCEPTION WHEN raise_exception THEN
   IF SQLERRM <> 'LINK_UNAVAILABLE' THEN RAISE; END IF;
 END;
 RAISE EXCEPTION 'probe-unwind';
EXCEPTION WHEN raise_exception THEN
 IF SQLERRM <> 'probe-unwind' THEN RAISE; END IF;
END $probe$;
COMMIT;
