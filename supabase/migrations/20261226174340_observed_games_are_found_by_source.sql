-- 20261226164600_observed_games_are_found_by_source.sql
-- TIER: 2. AUTHOR: Claude. IRREVERSIBLE: no. AFFECTS: index on game_live_history.
-- WHY: /api/poker/game-predictions timed out (3 times on 2026-12-25/26). It asks
--   for observed rows of one venue in 28 days, but the only index is by time, so
--   it read about 1.1 million modelled rows to find none.
-- HOW: index by source, then time. ROLLBACK: DROP INDEX public.idx_glh_source_time;
-- @live-proof: SELECT to_regclass('public.idx_glh_source_time') IS NOT NULL
BEGIN;
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '90s';
CREATE INDEX idx_glh_source_time ON public.game_live_history (source, snapshot_time DESC);
COMMIT;
