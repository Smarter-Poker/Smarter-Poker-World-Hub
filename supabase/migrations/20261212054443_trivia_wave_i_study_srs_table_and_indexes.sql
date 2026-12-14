-- Trivia Wave I: Cross-device Spaced Repetition table + leaderboard composite indexes

CREATE TABLE IF NOT EXISTS public.trivia_user_study_srs (
    user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    question_id uuid NOT NULL REFERENCES public.trivia_questions(id) ON DELETE CASCADE,
    box smallint NOT NULL DEFAULT 1 CHECK (box BETWEEN 1 AND 5),
    due_at timestamptz NOT NULL DEFAULT NOW(),
    correct_streak integer NOT NULL DEFAULT 0 CHECK (correct_streak >= 0),
    total_reviews integer NOT NULL DEFAULT 0 CHECK (total_reviews >= 0),
    total_misses integer NOT NULL DEFAULT 0 CHECK (total_misses >= 0),
    bookmarked boolean NOT NULL DEFAULT false,
    last_reviewed_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT NOW(),
    updated_at timestamptz NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, question_id)
);

CREATE INDEX IF NOT EXISTS idx_trivia_user_study_srs_user_due
    ON public.trivia_user_study_srs (user_id, due_at ASC);

CREATE INDEX IF NOT EXISTS idx_trivia_scores_mode_created_user
    ON public.trivia_scores (mode, created_at DESC, user_id);

CREATE INDEX IF NOT EXISTS idx_trivia_scores_daily_play_date
    ON public.trivia_scores (play_date DESC, score DESC)
    WHERE mode = 'daily';

ALTER TABLE public.trivia_user_study_srs ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.trivia_user_study_srs FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.trivia_user_study_srs TO service_role;
