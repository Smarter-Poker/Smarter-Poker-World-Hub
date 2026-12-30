-- TIER: 2. Private operator search accounting. No URLs, search text or player data.
-- Use a transaction lock so two serverless instances cannot spend the same slot.
-- ROLLBACK: revoke the reservation function, retain the usage ledger.
-- BEGIN;
-- REVOKE EXECUTE ON FUNCTION public.pnm_game_search_budget(uuid,uuid,text,text) FROM service_role;
-- COMMIT;
-- @live-proof: to_regprocedure('public.pnm_game_search_budget(uuid,uuid,text,text)') IS NOT NULL
BEGIN;
SET LOCAL lock_timeout='3s';
DO $pre$
BEGIN
 IF to_regclass('public.pnm_game_search_runs') IS NOT NULL OR
    EXISTS (SELECT 1 FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname='pnm_game_search_budget') THEN
   RAISE EXCEPTION 'Search ledger already exists';
 END IF;
END $pre$;
CREATE TABLE public.pnm_game_search_runs (
 id uuid PRIMARY KEY,
 actor uuid NOT NULL,
 metro text NOT NULL CHECK(metro ~ '^[a-z-]{3,40}$'),
 intent text NOT NULL CHECK(intent IN ('home','league','omaha','players')),
 started_at timestamptz NOT NULL,
 result_count smallint CHECK(result_count BETWEEN 0 AND 10),
 failed boolean NOT NULL DEFAULT false,
 CHECK(result_count IS NULL OR NOT failed)
);
CREATE INDEX pnm_game_search_time ON public.pnm_game_search_runs(started_at);
ALTER TABLE public.pnm_game_search_runs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.pnm_game_search_runs FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT,INSERT,UPDATE ON public.pnm_game_search_runs TO service_role;
CREATE POLICY pnm_search_service ON public.pnm_game_search_runs FOR ALL TO service_role USING (true) WITH CHECK (true); -- public-ok: private service role only, never a client

-- All-null arguments read the budget. A reservation survives an uncertain
-- upstream response. A timeout is not evidence that the call was free.
CREATE FUNCTION public.pnm_game_search_budget(p_request uuid,p_actor uuid,p_metro text,p_intent text)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
DECLARE
 stamp timestamptz;
 day_start timestamptz;
 month_start timestamptz;
 today integer;
 monthly integer;
 answer text := 'status';
 coverage jsonb;
BEGIN
 IF num_nonnulls(p_request,p_actor,p_metro,p_intent) NOT IN (0,4) THEN
   RAISE EXCEPTION 'Invalid search reservation';
 END IF;
 IF p_request IS NOT NULL THEN
   PERFORM pg_advisory_xact_lock(hashtextextended('pnm_game_search_budget',0));
 END IF;
 stamp := clock_timestamp();
 day_start := date_trunc('day',stamp,'UTC');
 month_start := date_trunc('month',stamp,'UTC');
 SELECT count(*) FILTER (WHERE started_at>=day_start),count(*) INTO today, monthly
   FROM public.pnm_game_search_runs WHERE started_at>=month_start;
 IF p_request IS NOT NULL THEN
   IF EXISTS (SELECT 1 FROM public.pnm_game_search_runs WHERE id=p_request) THEN
     answer := 'duplicate';
   ELSIF today>=25 OR monthly>=500 THEN
     answer := 'exhausted';
   ELSIF EXISTS (SELECT 1 FROM public.pnm_game_search_runs
      WHERE started_at>stamp-interval '5 minutes' AND metro=p_metro AND intent=p_intent) THEN
     answer := 'recent';
   ELSE
     INSERT INTO public.pnm_game_search_runs(id,actor,metro,intent,started_at)
      VALUES(p_request,p_actor,p_metro,p_intent,stamp);
     today := today+1;
     monthly := monthly+1;
     answer := 'reserved';
   END IF;
 END IF;
 SELECT coalesce(jsonb_object_agg(metro,last_success),'{}'::jsonb) INTO coverage
   FROM (SELECT metro,max(started_at) AS last_success FROM public.pnm_game_search_runs
     WHERE started_at>=month_start AND result_count IS NOT NULL GROUP BY metro) m;
 RETURN jsonb_build_object('status',answer,'today',today,'monthly',monthly,
   'dayLimit',25,'monthLimit',500,'coverage',coverage);
END $fn$;
REVOKE ALL ON FUNCTION public.pnm_game_search_budget(uuid,uuid,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.pnm_game_search_budget(uuid,uuid,text,text) TO service_role;
DO $post$
BEGIN
 IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid='public.pnm_game_search_runs'::regclass)
    OR has_table_privilege('anon','public.pnm_game_search_runs','SELECT')
    OR has_table_privilege('authenticated','public.pnm_game_search_runs','INSERT')
    OR has_function_privilege('anon','public.pnm_game_search_budget(uuid,uuid,text,text)','EXECUTE')
    OR has_function_privilege('authenticated','public.pnm_game_search_budget(uuid,uuid,text,text)','EXECUTE')
    OR NOT has_function_privilege('service_role','public.pnm_game_search_budget(uuid,uuid,text,text)','EXECUTE')
    OR public.pnm_game_search_budget(NULL,NULL,NULL,NULL)->>'status' IS DISTINCT FROM 'status' THEN
   RAISE EXCEPTION 'Invalid search ledger access';
 END IF;
END $post$;
COMMIT;
