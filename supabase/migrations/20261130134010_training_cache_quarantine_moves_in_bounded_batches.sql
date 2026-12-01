-- ═══════════════════════════════════════════════════════════════════════
-- 20261130134010_training_cache_quarantine_moves_in_bounded_batches.sql
-- ═══════════════════════════════════════════════════════════════════════
-- TIER:        2
-- AUTHOR:      Claude (reliability incident 997045a4, scope training-cache-drift-audit)
-- AFFECTS:     fn_training_cache_quarantine_invalid
-- IRREVERSIBLE: no
--
-- WHY:
--   Migration 20261130020428 (training_question_cache_quarantine_unbacked_answer_keys)
--   held 2,320 cache rows as quarantined. fn_training_cache_run_drift_audit
--   calls fn_training_cache_quarantine_invalid twice, and that function moved
--   EVERY held row (large JSON) into the quarantine table in one statement:
--   about 10 s, past PostgREST's 8 s service-role budget. The 02:10 and 02:25
--   Chicago audits on 2026-11-30 failed "canceling statement due to statement
--   timeout" (8.3 s), rolled back, and left all 2,320 rows for the next run,
--   so the audit could never succeed again (20260907066000 set the same 8 s
--   budget for the audit itself).
--
-- HOW:
--   * Each call moves at most 200 held rows (about 1 s). Held rows are already
--     out of serving; the remainder moves on the following calls.
--   * Applied 2026-11-30 13:40 UTC through the MCP (version above); the
--     backlog of 2,320 rows was then moved by 13 calls of the function itself
--     and today's audit recorded healthy in 0.98 s.
-- ═══════════════════════════════════════════════════════════════════════

BEGIN;
SET LOCAL lock_timeout = '3s';

DO $pre$
BEGIN
  IF md5(pg_get_functiondef('public.fn_training_cache_quarantine_invalid()'::regprocedure)) IS DISTINCT FROM '44728acb3425edb796cfcaade25a8dbb' THEN
    RAISE EXCEPTION 'pre-flight failed: fn_training_cache_quarantine_invalid changed since it was read';
  END IF;
END $pre$;

CREATE OR REPLACE FUNCTION public.fn_training_cache_quarantine_invalid()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE
    v_count integer;
BEGIN
    -- A BULK QUARANTINE NEVER STALLS THE DRIFT AUDIT (2026-11-30, incident
    -- 997045a4 scope training-cache-drift-audit). Each call moves at most 200
    -- held rows (about 1 s), so the audit always fits PostgREST's 8 s budget.
    -- Held rows are already excluded from serving; the rest move on the next
    -- calls. Unbounded, 2,320 rows held by one migration made every audit
    -- time out, roll back and leave them for the next one, for good.
    WITH batch AS MATERIALIZED (
        SELECT c.id
        FROM public.training_question_cache c
        WHERE c.quality_status IN ('quarantined', 'drifted')
        ORDER BY c.id
        LIMIT 200
    ), moved AS (
        INSERT INTO public.training_question_cache_quarantine (
            original_id, question_id, game_id, source_classification,
            quarantine_reason, original_row, quarantined_at
        )
        SELECT
            c.id,
            c.question_id,
            c.game_id,
            c.source_classification,
            CASE WHEN c.quality_status = 'drifted' THEN 'source_or_cache_drift'
                ELSE public.fn_training_cache_quarantine_reason(
                    c.source_classification, c.question_data, c.canonical_policy
                ) END,
            to_jsonb(c),
            now()
        FROM public.training_question_cache c
        JOIN batch b ON b.id = c.id
        ON CONFLICT (original_id) DO UPDATE
        SET quarantine_reason = EXCLUDED.quarantine_reason,
            original_row = EXCLUDED.original_row,
            quarantined_at = EXCLUDED.quarantined_at
        RETURNING original_id
    ), deleted AS (
        DELETE FROM public.training_question_cache c
        USING moved m
        WHERE c.id = m.original_id
        RETURNING c.id
    )
    SELECT count(*)::integer INTO v_count FROM deleted;
    RETURN coalesce(v_count, 0);
END;
$function$;

DO $post$
BEGIN
  IF position('LIMIT 200' IN pg_get_functiondef('public.fn_training_cache_quarantine_invalid()'::regprocedure)) = 0 THEN
    RAISE EXCEPTION 'post-apply verify failed: quarantine batch bound missing';
  END IF;
END $post$;

COMMIT;
