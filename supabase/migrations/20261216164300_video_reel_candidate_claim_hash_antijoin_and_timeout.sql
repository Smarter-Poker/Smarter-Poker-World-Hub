-- =============================================================================
-- 20261216164300_video_reel_candidate_claim_hash_antijoin_and_timeout.sql
-- =============================================================================
-- TIER:        2
-- AUTHOR:      Antigravity (OpenClawJobStale sibling: 3x /cron/video-reel-candidates
--              script_exit_nonzero at ~10.3-10.7s Dec 15 2026)
-- AFFECTS:     public.fn_claim_video_reel_candidate_sources(text, integer)
-- IRREVERSIBLE: no (replaceable PL/pgSQL function; zero data mutation)
--
-- WHY (EXPLAIN (ANALYZE, BUFFERS) on live production 2026-12-16):
--   fresh_sources ran a Nested Loop Anti Join over all 27,406 rows of
--   video_enrichment_records into video_reel_candidates_video_id_key with
--   16,468 heap fetches, reading 80,656 buffers (645 MB!) on every 10-minute
--   cron run just to return 0 rows, with no function-level statement_timeout
--   (inheriting PostgREST's 8 s limit).
--
-- WHAT CHANGES:
--   1. Materialize existing candidate video_ids once (single index-only scan)
--      and anti-join with LEFT JOIN ... WHERE ec.video_id IS NULL (hash anti-join
--      eliminating 71,271 per-row probe buffers and 16,468 heap fetches).
--   2. Set explicit `statement_timeout = '20s'`.
-- =============================================================================

BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

DO $preflight$
DECLARE
    v_md5 text := md5(pg_get_functiondef('public.fn_claim_video_reel_candidate_sources(text,integer)'::regprocedure));
BEGIN
    IF v_md5 IS DISTINCT FROM '04c0ec8616027dcd7e386380079bbe4d' THEN
        RAISE EXCEPTION 'pre-flight failed: fn_claim_video_reel_candidate_sources drifted (got %)', v_md5;
    END IF;
END $preflight$;

CREATE OR REPLACE FUNCTION public.fn_claim_video_reel_candidate_sources(
    p_worker text,
    p_limit integer DEFAULT 25
)
RETURNS SETOF video_reel_candidates
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'extensions'
SET statement_timeout TO '20s'
AS $function$
BEGIN
  IF coalesce(auth.role()::text,'')<>'service_role' THEN RAISE EXCEPTION 'service role required' USING ERRCODE='42501'; END IF;
  IF nullif(btrim(p_worker),'') IS NULL OR p_limit NOT BETWEEN 1 AND 50 THEN RAISE EXCEPTION 'invalid candidate claim'; END IF;
  RETURN QUERY
  WITH stale AS (
    SELECT id FROM public.video_reel_candidates
    WHERE status='generating' AND failure_count<5
      AND ((claimed_at IS NULL AND coalesce(next_attempt_at,'-infinity'::timestamptz)<=now())
        OR claimed_at<now()-interval '15 minutes')
    ORDER BY coalesce(next_attempt_at,claimed_at,'-infinity'::timestamptz),id
    FOR UPDATE SKIP LOCKED LIMIT p_limit
  ), reclaimed AS (
    UPDATE public.video_reel_candidates c SET claimed_by=p_worker,claimed_at=now(),updated_at=now()
    FROM stale WHERE c.id=stale.id RETURNING c.*
  ), existing_candidates AS MATERIALIZED (
    SELECT c.video_id FROM public.video_reel_candidates c
  ), eligible_enrichment AS MATERIALIZED (
    SELECT r.video_id, r.updated_at
    FROM public.video_enrichment_records r
    LEFT JOIN existing_candidates ec ON ec.video_id = r.video_id
    WHERE ec.video_id IS NULL
      AND r.workflow_state IN ('candidate','approved')
      AND cardinality(r.quarantine_reason_codes)=0
      AND r.quality_score IS NOT NULL
  ), fresh_sources AS (
    SELECT r.video_id
    FROM eligible_enrichment ee
    JOIN public.video_enrichment_records r ON r.video_id = ee.video_id
    JOIN public.video_library_videos v ON v.id=r.video_id
    LEFT JOIN public.content_sources s ON s.id::text=v.source_id
    WHERE public.fn_video_duration_seconds(v.duration)>0
      AND v.availability_status='verified'
      AND (v.embeddable=true OR s.rights_status IN ('owned','licensed'))
      AND (s.id IS NULL OR (s.lifecycle_status='active' AND s.is_active=true))
      AND (v.youtube_video_id ~ '^[A-Za-z0-9_-]{11}$' OR s.rights_status IN ('owned','licensed'))
      AND NOT EXISTS (SELECT 1 FROM public.video_reel_candidates c WHERE c.video_id=r.video_id)
    ORDER BY ee.updated_at, r.video_id FOR UPDATE OF r SKIP LOCKED
    LIMIT greatest(0,p_limit-(SELECT count(*) FROM reclaimed))
  ), inserted AS (
    INSERT INTO public.video_reel_candidates(video_id,claimed_by,claimed_at)
    SELECT video_id,p_worker,now() FROM fresh_sources ON CONFLICT(video_id) DO NOTHING RETURNING *
  ) SELECT * FROM reclaimed UNION ALL SELECT * FROM inserted;
END $function$;

REVOKE ALL ON FUNCTION public.fn_claim_video_reel_candidate_sources(text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_claim_video_reel_candidate_sources(text, integer) TO service_role;

DO $postflight$
DECLARE
    v_cfg text[];
BEGIN
    SELECT proconfig INTO v_cfg
      FROM pg_proc
     WHERE oid = 'public.fn_claim_video_reel_candidate_sources(text,integer)'::regprocedure;
    IF NOT (v_cfg @> ARRAY['statement_timeout=20s']) THEN
        RAISE EXCEPTION 'post-flight failed: fn_claim_video_reel_candidate_sources missing statement_timeout=20s';
    END IF;
    IF position('existing_candidates AS MATERIALIZED' IN pg_get_functiondef('public.fn_claim_video_reel_candidate_sources(text,integer)'::regprocedure)) = 0 THEN
        RAISE EXCEPTION 'post-flight failed: fn_claim_video_reel_candidate_sources missing materialized anti-join';
    END IF;
END $postflight$;

COMMIT;
