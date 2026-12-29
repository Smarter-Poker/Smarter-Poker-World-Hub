-- TIER: 2. AUTHOR: Home Games. AFFECTS: Home Games waitlist permissions.
-- Verify the installed function bodies, explicitly deny public access and
-- exercise the refusal path inside a subtransaction with synthetic IDs.
-- Recovery: roll forward with checked grants. Do not restore anonymous access.
BEGIN;
SET LOCAL lock_timeout='2s';
SET LOCAL statement_timeout='10s';

-- @live-proof: md5(pg_get_functiondef('public.hg_waitlist_offer(uuid,text,jsonb)'::regprocedure)) = '4b2944ede15f61eacfe17c3134fd25a7'
DO $verify$
BEGIN
 IF md5(pg_get_functiondef('public.hg_waitlist_offer(uuid,text,jsonb)'::regprocedure)) IS DISTINCT FROM '4b2944ede15f61eacfe17c3134fd25a7' THEN
   RAISE EXCEPTION 'pre-flight failed: hg_waitlist_offer changed';
 END IF;
END $verify$;
REVOKE ALL ON FUNCTION public.hg_waitlist_offer(uuid,text,jsonb) FROM PUBLIC,anon;
-- @probe-for: public.hg_waitlist_offer
DO $probe$
BEGIN
 IF has_function_privilege('service_role','public.hg_waitlist_offer(uuid,text,jsonb)','EXECUTE')
    OR has_function_privilege('anon','public.hg_waitlist_offer(uuid,text,jsonb)','EXECUTE')
    OR NOT has_function_privilege('authenticated','public.hg_waitlist_offer(uuid,text,jsonb)','EXECUTE') THEN
   RAISE EXCEPTION 'incorrect grants: hg_waitlist_offer';
 END IF;
 PERFORM set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
 BEGIN
   PERFORM public.hg_waitlist_offer(gen_random_uuid(),'read','{}'::jsonb);
   RAISE EXCEPTION 'unexpected access: hg_waitlist_offer';
 EXCEPTION WHEN raise_exception THEN
   IF SQLERRM <> 'GAME_UNAVAILABLE' THEN RAISE; END IF;
 END;
 RAISE EXCEPTION 'probe-unwind';
EXCEPTION WHEN raise_exception THEN
 IF SQLERRM <> 'probe-unwind' THEN RAISE; END IF;
END $probe$;
COMMIT;
