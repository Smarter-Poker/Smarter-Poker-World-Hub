-- =============================================================================
-- Smarter.Poker Trivia — Wave K Tables, O(1) Rollup, Coach Decks & RUM SLO
-- 100% additive tables/indexes (zero references to live Club Arena tables).
-- =============================================================================

-- 1. O(1) Incremental Question Stats Rollup Table
CREATE TABLE IF NOT EXISTS public.trivia_question_stats_rollup (
    question_id uuid PRIMARY KEY REFERENCES public.trivia_questions(id) ON DELETE CASCADE,
    total_answers integer NOT NULL DEFAULT 0,
    correct_answers integer NOT NULL DEFAULT 0,
    human_answers integer NOT NULL DEFAULT 0,
    human_correct_answers integer NOT NULL DEFAULT 0,
    c0 integer NOT NULL DEFAULT 0,
    c1 integer NOT NULL DEFAULT 0,
    c2 integer NOT NULL DEFAULT 0,
    c3 integer NOT NULL DEFAULT 0,
    updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.trivia_question_stats_rollup ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.trivia_question_stats_rollup FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.trivia_question_stats_rollup TO service_role;

-- Backfill O(1) rollup from existing trivia_question_result_events
INSERT INTO public.trivia_question_stats_rollup (
    question_id, total_answers, correct_answers, human_answers, human_correct_answers,
    c0, c1, c2, c3, updated_at
)
SELECT
    e.question_id,
    COUNT(*)::integer AS total_answers,
    COUNT(*) FILTER (WHERE e.was_correct IS TRUE)::integer AS correct_answers,
    COUNT(*) FILTER (WHERE COALESCE(e.actor_type, 'human') = 'human')::integer AS human_answers,
    COUNT(*) FILTER (WHERE COALESCE(e.actor_type, 'human') = 'human' AND e.was_correct IS TRUE)::integer AS human_correct_answers,
    COUNT(*) FILTER (WHERE e.original_index = 0)::integer AS c0,
    COUNT(*) FILTER (WHERE e.original_index = 1)::integer AS c1,
    COUNT(*) FILTER (WHERE e.original_index = 2)::integer AS c2,
    COUNT(*) FILTER (WHERE e.original_index = 3)::integer AS c3,
    now()
FROM public.trivia_question_result_events e
JOIN public.trivia_questions q ON q.id = e.question_id
WHERE COALESCE(e.was_skipped, false) = false
  AND e.original_index BETWEEN 0 AND 3
GROUP BY e.question_id
ON CONFLICT (question_id) DO UPDATE SET
    total_answers = EXCLUDED.total_answers,
    correct_answers = EXCLUDED.correct_answers,
    human_answers = EXCLUDED.human_answers,
    human_correct_answers = EXCLUDED.human_correct_answers,
    c0 = EXCLUDED.c0,
    c1 = EXCLUDED.c1,
    c2 = EXCLUDED.c2,
    c3 = EXCLUDED.c3,
    updated_at = now();

-- Incremental O(1) trigger function on trivia_question_result_events inserts
CREATE FUNCTION public.fn_trivia_question_stats_rollup_inc_v1()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, extensions, pg_temp
AS $$
BEGIN
    IF COALESCE(NEW.was_skipped, false) = true OR NEW.original_index IS NULL OR NEW.original_index < 0 OR NEW.original_index > 3 THEN
        RETURN NEW;
    END IF;

    INSERT INTO public.trivia_question_stats_rollup (
        question_id, total_answers, correct_answers, human_answers, human_correct_answers,
        c0, c1, c2, c3, updated_at
    )
    VALUES (
        NEW.question_id,
        1,
        CASE WHEN NEW.was_correct IS TRUE THEN 1 ELSE 0 END,
        CASE WHEN COALESCE(NEW.actor_type, 'human') = 'human' THEN 1 ELSE 0 END,
        CASE WHEN COALESCE(NEW.actor_type, 'human') = 'human' AND NEW.was_correct IS TRUE THEN 1 ELSE 0 END,
        CASE WHEN NEW.original_index = 0 THEN 1 ELSE 0 END,
        CASE WHEN NEW.original_index = 1 THEN 1 ELSE 0 END,
        CASE WHEN NEW.original_index = 2 THEN 1 ELSE 0 END,
        CASE WHEN NEW.original_index = 3 THEN 1 ELSE 0 END,
        now()
    )
    ON CONFLICT (question_id) DO UPDATE SET
        total_answers = public.trivia_question_stats_rollup.total_answers + 1,
        correct_answers = public.trivia_question_stats_rollup.correct_answers + CASE WHEN NEW.was_correct IS TRUE THEN 1 ELSE 0 END,
        human_answers = public.trivia_question_stats_rollup.human_answers + CASE WHEN COALESCE(NEW.actor_type, 'human') = 'human' THEN 1 ELSE 0 END,
        human_correct_answers = public.trivia_question_stats_rollup.human_correct_answers + CASE WHEN COALESCE(NEW.actor_type, 'human') = 'human' AND NEW.was_correct IS TRUE THEN 1 ELSE 0 END,
        c0 = public.trivia_question_stats_rollup.c0 + CASE WHEN NEW.original_index = 0 THEN 1 ELSE 0 END,
        c1 = public.trivia_question_stats_rollup.c1 + CASE WHEN NEW.original_index = 1 THEN 1 ELSE 0 END,
        c2 = public.trivia_question_stats_rollup.c2 + CASE WHEN NEW.original_index = 2 THEN 1 ELSE 0 END,
        c3 = public.trivia_question_stats_rollup.c3 + CASE WHEN NEW.original_index = 3 THEN 1 ELSE 0 END,
        updated_at = now();

    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.fn_trivia_question_stats_rollup_inc_v1() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_trivia_question_stats_rollup_inc_v1 ON public.trivia_question_result_events;
CREATE TRIGGER trg_trivia_question_stats_rollup_inc_v1
AFTER INSERT ON public.trivia_question_result_events
FOR EACH ROW
EXECUTE FUNCTION public.fn_trivia_question_stats_rollup_inc_v1();

-- 2. Persistent Shareable Coach & Study-Group Decks
CREATE TABLE IF NOT EXISTS public.trivia_coach_decks (
    id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
    slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9-]{4,64}$'),
    creator_id uuid NOT NULL,
    creator_name text NOT NULL DEFAULT 'Coach',
    title text NOT NULL CHECK (length(btrim(title)) BETWEEN 3 AND 100),
    description text NOT NULL DEFAULT '',
    category text,
    difficulty text,
    question_ids uuid[] NOT NULL CHECK (coalesce(array_length(question_ids, 1), 0) BETWEEN 3 AND 25),
    is_public boolean NOT NULL DEFAULT true,
    plays_count integer NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_trivia_coach_decks_creator
    ON public.trivia_coach_decks (creator_id, created_at DESC);

ALTER TABLE public.trivia_coach_decks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.trivia_coach_decks FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.trivia_coach_decks TO service_role;

CREATE TABLE IF NOT EXISTS public.trivia_coach_deck_attempts (
    id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
    deck_id uuid NOT NULL REFERENCES public.trivia_coach_decks(id) ON DELETE CASCADE,
    user_id uuid,
    display_name text NOT NULL DEFAULT 'Player',
    correct_count integer NOT NULL CHECK (correct_count >= 0),
    total_questions integer NOT NULL CHECK (total_questions > 0),
    elapsed_ms integer CHECK (elapsed_ms IS NULL OR elapsed_ms >= 0),
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_trivia_coach_deck_attempts_board
    ON public.trivia_coach_deck_attempts (deck_id, correct_count DESC, elapsed_ms ASC, created_at ASC);

ALTER TABLE public.trivia_coach_deck_attempts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.trivia_coach_deck_attempts FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.trivia_coach_deck_attempts TO service_role;

-- 3. First-Party RUM Samples Table (Bounded 30-Day Retention for Admin SLO Dashboard)
CREATE TABLE IF NOT EXISTS public.trivia_rum_samples (
    id bigserial PRIMARY KEY,
    surface text NOT NULL CHECK (surface ~ '^[a-z0-9_-]{1,40}$'),
    lcp_ms integer CHECK (lcp_ms IS NULL OR (lcp_ms >= 0 AND lcp_ms <= 120000)),
    inp_ms integer CHECK (inp_ms IS NULL OR (inp_ms >= 0 AND inp_ms <= 60000)),
    cls numeric(8,4) CHECK (cls IS NULL OR (cls >= 0 AND cls <= 50)),
    api_p95_ms integer CHECK (api_p95_ms IS NULL OR (api_p95_ms >= 0 AND api_p95_ms <= 120000)),
    api_error_count integer NOT NULL DEFAULT 0 CHECK (api_error_count >= 0),
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_trivia_rum_samples_surface_created
    ON public.trivia_rum_samples (surface, created_at DESC);

ALTER TABLE public.trivia_rum_samples ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.trivia_rum_samples FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.trivia_rum_samples TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.trivia_rum_samples_id_seq TO service_role;
