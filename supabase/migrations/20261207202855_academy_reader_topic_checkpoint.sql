-- Track the furthest topic the learner earned within an Academy lesson.
-- Existing completed rows retain their earned credit and full review access.
ALTER TABLE public.academy_lesson_progress
    ADD COLUMN IF NOT EXISTS reader_page integer NOT NULL DEFAULT 1
    CHECK (reader_page >= 1);

COMMENT ON COLUMN public.academy_lesson_progress.reader_page IS
    'One-based furthest reachable topic. Only the Academy service advances unfinished lessons.';
