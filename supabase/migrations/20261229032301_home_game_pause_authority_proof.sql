-- TIER: 2. AUTHOR: Home Games. AFFECTS: authenticated owner and invitation permissions.
-- Verify the installed function bodies, explicitly deny public access and
-- exercise the refusal path inside a subtransaction with synthetic IDs.
-- Recovery: roll forward with checked grants. Do not restore anonymous access.
BEGIN;
SET LOCAL lock_timeout='2s';
SET LOCAL statement_timeout='10s';

-- @live-proof: md5(pg_get_functiondef('public.hg_pause_home_discovery(uuid,text)'::regprocedure)) = '1935b79f15ffd14e8b23e749c04978a6'
DO $verify$
BEGIN
 IF md5(pg_get_functiondef('public.hg_pause_home_discovery(uuid,text)'::regprocedure)) IS DISTINCT FROM '1935b79f15ffd14e8b23e749c04978a6' THEN
   RAISE EXCEPTION 'pre-flight failed: hg_pause_home_discovery changed';
 END IF;
END $verify$;
REVOKE ALL ON FUNCTION public.hg_pause_home_discovery(uuid,text) FROM PUBLIC,anon;
-- @probe-for: public.hg_pause_home_discovery
DO $probe$
BEGIN
 IF has_function_privilege('anon','public.hg_pause_home_discovery(uuid,text)','EXECUTE')
    OR NOT has_function_privilege('authenticated','public.hg_pause_home_discovery(uuid,text)','EXECUTE') THEN
   RAISE EXCEPTION 'incorrect grants: hg_pause_home_discovery';
 END IF;
 PERFORM set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
 BEGIN
   PERFORM public.hg_pause_home_discovery(gen_random_uuid(),'unknown');
   RAISE EXCEPTION 'unexpected access: hg_pause_home_discovery';
 EXCEPTION WHEN raise_exception THEN
   IF SQLERRM <> 'OWNER_REQUIRED' THEN RAISE; END IF;
 END;
 RAISE EXCEPTION 'probe-unwind';
EXCEPTION WHEN raise_exception THEN
 IF SQLERRM <> 'probe-unwind' THEN RAISE; END IF;
END $probe$;
COMMIT;
