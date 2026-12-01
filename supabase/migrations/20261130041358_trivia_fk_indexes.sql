-- ============================================================================
-- trivia_fk_indexes
--
-- WHAT: covering indexes for the four foreign keys the Supabase performance
--   advisor flagged on the busiest trivia tables:
--   trivia_session_answers.revision_id (40k rows), trivia_question_reviews.question_id,
--   trivia_roster_snapshot_items.question_id and .revision_id.
--
-- HOW: on 2026-11-30 at 04:13 UTC each index was first built with
--   CREATE INDEX CONCURRENTLY, one statement at a time, so no writer waited
--   (the live-table DDL guard admits a lone CONCURRENTLY build). This migration
--   records them; IF NOT EXISTS makes it a no-op wherever they already exist.
-- ============================================================================

CREATE INDEX IF NOT EXISTS trivia_session_answers_revision_id_idx ON public.trivia_session_answers (revision_id);
CREATE INDEX IF NOT EXISTS trivia_question_reviews_question_id_idx ON public.trivia_question_reviews (question_id);
CREATE INDEX IF NOT EXISTS trivia_roster_snapshot_items_question_id_idx ON public.trivia_roster_snapshot_items (question_id);
CREATE INDEX IF NOT EXISTS trivia_roster_snapshot_items_revision_id_idx ON public.trivia_roster_snapshot_items (revision_id);
