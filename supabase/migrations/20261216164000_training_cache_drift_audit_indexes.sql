-- =============================================================================
-- 20261216164000_training_cache_drift_audit_indexes.sql
-- =============================================================================
-- TIER:        2
-- AUTHOR:      Antigravity (OpenClawFleetLongSilence event 456741, Dec 13-16
--              2026: 7 consecutive 8s PostgREST statement timeouts on
--              /api/cron/training-cache-drift-audit -> 4,765+ min silence)
-- AFFECTS:     public.training_question_cache,
--              public.solved_spots_gold,
--              public.training_question_events
-- IRREVERSIBLE: no (additive CONCURRENTLY indexes; non-transactional)
--
-- WHY (EXPLAIN (ANALYZE, BUFFERS) on live production 2026-12-16):
--   1. dirty_candidates ran a Parallel Seq Scan over 85,481 rows (19,331
--      buffers = 155 MB, 448 ms warm) because training_question_cache_drift_due_idx
--      cannot satisfy `contract_audited_at IS NULL OR contract_stamped_at > contract_audited_at`.
--   2. solved_spots_gold checksum verification performed 1,098 random heap
--      fetches (1,020 ms warm) via idx_god_mode_hash (scenario_hash) without
--      covering source_artifact_checksum.
--   3. expected counter-drift aggregation scanned 27,701 buffers (220 MB,
--      2,476 ms warm) because training_question_events_question_time_idx did
--      not cover (event_type, is_correct, occurred_at).
-- =============================================================================

CREATE INDEX CONCURRENTLY IF NOT EXISTS training_question_cache_dirty_pending_idx
    ON public.training_question_cache (contract_audited_at NULLS FIRST, id)
    WHERE quality_status IN ('active', 'active_fallback')
      AND (
          contract_audited_at IS NULL
          OR contract_stamped_at > contract_audited_at
      );

CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_solved_spots_gold_hash_checksum_cover
    ON public.solved_spots_gold (scenario_hash)
    INCLUDE (source_artifact_checksum);

CREATE INDEX CONCURRENTLY IF NOT EXISTS training_question_events_question_counters_cover_idx
    ON public.training_question_events (question_id)
    INCLUDE (event_type, is_correct, occurred_at);
