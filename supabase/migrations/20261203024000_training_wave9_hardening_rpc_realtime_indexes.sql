-- Wave 9/10 Forensic Hardening Migration (2026-12-03)
-- 1. Exact per-game active SOLVER_EXACT cache counts RPC for /api/training/health
--    (eliminates PostgREST 1,000-row cap truncation on training_question_cache).
-- 2. Add public.training_pvp_matches to supabase_realtime publication for live PvP Lobby sync.
-- 3. Drop duplicate index idx_training_answers_user_answered_at (exact duplicate of idx_training_answers_user_answered).
-- 4. Add hot-path indexes for PvP participant history and custom-solve user history.
-- 5. Wrap auth.uid() in (SELECT auth.uid()) inside Wave 7 RLS policies (RLS initplan compliance).

-- 1. Exact per-game active SOLVER_EXACT cache counts RPC
CREATE OR REPLACE FUNCTION public.training_solver_cache_game_counts_v1()
RETURNS TABLE(game_id text, active_count integer)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = pg_catalog
AS $$
  SELECT c.game_id, count(*)::integer AS active_count
  FROM public.training_question_cache c
  WHERE c.quality_status = 'active'
    AND c.engine_type = 'PIO'
    AND c.source_classification = 'SOLVER_EXACT'
  GROUP BY c.game_id
  ORDER BY c.game_id ASC;
$$;

REVOKE ALL ON FUNCTION public.training_solver_cache_game_counts_v1() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.training_solver_cache_game_counts_v1() TO service_role;

-- 2. Register public.training_pvp_matches in supabase_realtime publication
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime')
     AND NOT EXISTS (
       SELECT 1 FROM pg_publication_tables
       WHERE pubname = 'supabase_realtime'
         AND schemaname = 'public'
         AND tablename = 'training_pvp_matches'
     ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.training_pvp_matches;
  END IF;
END $$;

-- 3. Drop exact duplicate B-tree index on training_answers
DROP INDEX IF EXISTS public.idx_training_answers_user_answered_at;

-- 4. Hot-path indexes for PvP participant lookups and custom-solve user history
CREATE INDEX IF NOT EXISTS idx_training_pvp_matches_challenger_created
  ON public.training_pvp_matches (challenger_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_training_pvp_matches_opponent_created
  ON public.training_pvp_matches (opponent_id, created_at DESC)
  WHERE opponent_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_training_custom_solve_queue_user_created
  ON public.training_custom_solve_queue (user_id, created_at DESC);

-- 5. Fix Wave 7 RLS policies to use (SELECT auth.uid()) initplan wrapper
DROP POLICY IF EXISTS training_pvp_matches_auth_read ON public.training_pvp_matches;
CREATE POLICY training_pvp_matches_auth_read ON public.training_pvp_matches
  FOR SELECT TO authenticated
  USING (
    status = 'waiting'
    OR (SELECT auth.uid()) = challenger_id
    OR (SELECT auth.uid()) = opponent_id
  );

DROP POLICY IF EXISTS training_custom_solve_queue_own_read ON public.training_custom_solve_queue;
CREATE POLICY training_custom_solve_queue_own_read ON public.training_custom_solve_queue
  FOR SELECT TO authenticated
  USING ((SELECT auth.uid()) = user_id);
