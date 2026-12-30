-- TIER: 2. Record factual changes and moderation transitions without retaining ads or request notes.
-- Rollback: revoke the metrics RPC and drop only pnm_game_audit on pnm_game_imports.
-- @live-proof: to_regprocedure('public.pnm_game_metrics()') IS NOT NULL
BEGIN;
SET LOCAL lock_timeout='3s';
DO $pre$
BEGIN
 IF to_regclass('public.pnm_game_imports') IS NULL THEN RAISE EXCEPTION 'Missing discovery registry'; END IF;
END $pre$;
-- Remove default service privileges before granting only the operations used by each route.
REVOKE ALL ON public.pnm_game_imports,public.pnm_game_requests,public.pnm_game_sources FROM service_role;
GRANT SELECT,INSERT,UPDATE ON public.pnm_game_sources,public.pnm_game_imports,public.pnm_game_requests TO service_role;
CREATE TABLE public.pnm_game_history(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), listing_id uuid NOT NULL, source_id uuid NOT NULL,
 changed_at timestamptz NOT NULL DEFAULT clock_timestamp(), actor uuid, facts jsonb NOT NULL
);
CREATE INDEX pnm_game_history_listing ON public.pnm_game_history(listing_id,changed_at DESC);
ALTER TABLE public.pnm_game_history ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.pnm_game_history FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT ON public.pnm_game_history TO service_role;
CREATE POLICY pnm_game_history_service ON public.pnm_game_history FOR ALL TO service_role USING (true) WITH CHECK(true); -- public-ok: service only, clients have no grants
CREATE FUNCTION public.pnm_game_history_write() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $fn$
BEGIN
 IF TG_OP='UPDATE' AND (to_jsonb(NEW)-'last_seen_at')=(to_jsonb(OLD)-'last_seen_at') THEN RETURN NEW; END IF;
 INSERT INTO public.pnm_game_history(listing_id,source_id,actor,facts)
 VALUES(NEW.id,NEW.source_id,CASE WHEN TG_OP='UPDATE' AND NEW.reviewed_at IS DISTINCT FROM OLD.reviewed_at THEN NEW.reviewed_by END,
 jsonb_build_object('status',NEW.status,'game_type',NEW.game_type,'frequency',NEW.frequency,'stakes',NEW.stakes,'starts_at',NEW.starts_at,'expires_at',NEW.expires_at));
 RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION public.pnm_game_history_write() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER pnm_game_audit AFTER INSERT OR UPDATE ON public.pnm_game_imports
 FOR EACH ROW EXECUTE FUNCTION public.pnm_game_history_write();
INSERT INTO public.pnm_game_history(listing_id,source_id,facts)
 SELECT id,source_id,jsonb_build_object('status',status,'game_type',game_type,'frequency',frequency,'stakes',stakes,'starts_at',starts_at,'expires_at',expires_at)
 FROM public.pnm_game_imports;
CREATE FUNCTION public.pnm_game_metrics() RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $fn$
 WITH rows AS (
 SELECT i.*, s.enabled AND i.status='published' AND i.expires_at>now() AS visible
 FROM public.pnm_game_imports i JOIN public.pnm_game_sources s ON s.id=i.source_id
 ), totals AS (
 SELECT count(*) AS discovered,count(*) FILTER(WHERE visible) AS published,
 count(*) FILTER(WHERE first_seen_at>now()-interval '24 hours') AS new_day,
 count(*) FILTER(WHERE status='claimed') AS claimed,
 count(*) FILTER(WHERE status='suppressed') AS suppressed,
 count(*) FILTER(WHERE status='review' AND expires_at>now()) AS pending,
 count(*) FILTER(WHERE status IN ('published','review') AND expires_at<=now()) AS expired,
 count(*) FILTER(WHERE visible AND last_seen_at<now()-interval '7 days') AS stale
 FROM rows
 ), areas AS (
 SELECT country,state,city,count(*) AS found,count(*) FILTER(WHERE visible) AS visible
 FROM rows GROUP BY country,state,city ORDER BY found DESC,country,state,city LIMIT 30
 ), variants AS (
 SELECT game_type,stakes,count(*) AS games FROM rows WHERE visible
 GROUP BY game_type,stakes ORDER BY games DESC,game_type,stakes LIMIT 30
 )
 SELECT jsonb_build_object('totals',to_jsonb(totals),
 'sources',(SELECT count(*) FROM public.pnm_game_sources WHERE enabled),
 'failed',(SELECT count(*) FROM public.pnm_game_sources WHERE enabled AND failed),
 'open_claims',(SELECT count(*) FROM public.pnm_game_requests WHERE action='claim' AND resolved_at IS NULL),
 'open_reports',(SELECT count(*) FROM public.pnm_game_requests WHERE action='report' AND resolved_at IS NULL),
 'areas',COALESCE((SELECT jsonb_agg(to_jsonb(areas)) FROM areas),'[]'::jsonb),
 'variants',COALESCE((SELECT jsonb_agg(to_jsonb(variants)) FROM variants),'[]'::jsonb))
 FROM totals
$fn$;
REVOKE ALL ON FUNCTION public.pnm_game_metrics() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.pnm_game_metrics() TO service_role;
DO $post$
BEGIN
 IF has_table_privilege('service_role','public.pnm_game_sources','DELETE') OR
    has_table_privilege('service_role','public.pnm_game_imports','DELETE') OR
    has_table_privilege('service_role','public.pnm_game_requests','DELETE') OR
    public.pnm_game_metrics()->'totals' IS NULL OR has_function_privilege('authenticated','public.pnm_game_metrics()','EXECUTE') OR has_table_privilege('anon','public.pnm_game_history','SELECT') THEN RAISE EXCEPTION 'Discovery metrics verification failed'; END IF;
END $post$;
COMMIT;
