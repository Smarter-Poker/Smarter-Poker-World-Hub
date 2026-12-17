-- Tier 2. On the first signed confirmation PostgreSQL cancelled the transaction
-- while writing session answers at the inherited eight-second statement limit.
-- Match the existing bounded Trivia worker budget for this one atomic RPC.
-- Keep lock waits short. No new grants, global settings, retries or partial holds.
BEGIN;
SET LOCAL lock_timeout = '3s';
DO $pre$
BEGIN
    IF md5(pg_get_functiondef('public.trivia_pvp_runback_v1(uuid,uuid,text,text,integer,text,boolean)'::regprocedure))
       IS DISTINCT FROM '232aa7ad9e4478063c2e901bf84b73e2' THEN
        RAISE EXCEPTION 'Unexpected runback RPC version';
    END IF;
END $pre$;
ALTER FUNCTION public.trivia_pvp_runback_v1(uuid,uuid,text,text,integer,text,boolean)
    SET statement_timeout = '18s'
    SET lock_timeout = '3s';
DO $verify$
BEGIN
    IF NOT EXISTS (
        SELECT FROM pg_proc WHERE oid='public.trivia_pvp_runback_v1(uuid,uuid,text,text,integer,text,boolean)'::regprocedure
        AND proconfig @> ARRAY['statement_timeout=18s','lock_timeout=3s','search_path=""']
        AND NOT has_function_privilege('authenticated',oid,'EXECUTE')
        AND NOT has_function_privilege('anon',oid,'EXECUTE')
        AND has_function_privilege('service_role',oid,'EXECUTE')
    ) THEN RAISE EXCEPTION 'Runback RPC configuration mismatch'; END IF;
END $verify$;
NOTIFY pgrst, 'reload schema';
COMMIT;
-- Rollback via a separately pinned ALTER FUNCTION ... RESET statement_timeout RESET lock_timeout.
