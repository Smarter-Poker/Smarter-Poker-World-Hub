-- Wave 9 hot-path Postgres index hardening (EXPLAIN ANALYZE verified)
-- 1. Eliminates Seq Scan + Sort on public.training_pvp_ratings leaderboard ordering
-- 2. Eliminates Sort on queued worker pickup in public.training_custom_solve_queue

CREATE INDEX IF NOT EXISTS idx_training_pvp_ratings_elo_desc
  ON public.training_pvp_ratings (elo_rating DESC, wins DESC);

CREATE INDEX IF NOT EXISTS idx_training_custom_solve_queue_status_created
  ON public.training_custom_solve_queue (status, created_at ASC)
  WHERE status = 'queued';
