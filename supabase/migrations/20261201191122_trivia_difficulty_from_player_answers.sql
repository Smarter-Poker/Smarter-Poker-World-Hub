-- ============================================================================
-- trivia_difficulty_from_player_answers
--
-- WHAT: a question's difficulty follows how real players answer it. Every answered,
--   non-voided human answer updates public.trivia_question_answer_stats in the same
--   statement that records it. Once a question has 30 human answers, the eligibility view
--   serves it at the difficulty those answers show: 80% or more correct is easy, 50% to
--   80% medium, under 50% hard (four options, so chance is 25%). Below 30 the written
--   label stands.
--
-- WHY: owner direction 2026-12-01: set difficulty from answer rates so Survival's level
--   ramp stays honest. Difficulty lives in the immutable question revision, and a new
--   revision needs a new full review, so the calibrated value is never written back into
--   the question; it is read beside it. Horses' answers are excluded: their accuracy is
--   generated from the written label, so counting them would only echo it back.
--
-- HOW: a stats table; an AFTER INSERT OR UPDATE trigger on trivia_session_answers that
--   counts a human answer once when it becomes answered (and uncounts it if the server
--   voids it); a backfill from existing human answers; and the eligibility view rebuilt
--   from its installed text (md5 preflight) with exactly two edits: difficulty is read
--   through the calibration and the stats join is added. The postflight asserts the
--   serving rules ('no_full_review', prompt_version = 'human/1', 'answer_in_question')
--   survive the rebuild.
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.trivia_question_answer_stats (
    question_id   uuid PRIMARY KEY REFERENCES public.trivia_questions(id) ON DELETE CASCADE,
    human_answers integer NOT NULL DEFAULT 0 CHECK (human_answers >= 0),
    human_correct integer NOT NULL DEFAULT 0 CHECK (human_correct >= 0 AND human_correct <= human_answers),
    updated_at    timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.trivia_question_answer_stats ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.trivia_question_answer_stats FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.trivia_question_answer_stats TO service_role;

CREATE OR REPLACE FUNCTION public.trivia_calibrated_difficulty_v1(p_answers integer, p_correct integer)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path TO '' AS $$
    SELECT CASE
        WHEN COALESCE(p_answers, 0) < 30 THEN NULL
        WHEN p_correct::numeric / p_answers >= 0.80 THEN 'easy'
        WHEN p_correct::numeric / p_answers >= 0.50 THEN 'medium'
        ELSE 'hard'
    END
$$;

CREATE OR REPLACE FUNCTION public.trivia_answer_stats_track_v1()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE
    v_was boolean := false;
    v_now boolean;
BEGIN
    IF NEW.actor_type IS DISTINCT FROM 'human' THEN
        RETURN NULL;
    END IF;
    v_now := NEW.answered_at IS NOT NULL AND NEW.server_voided_at IS NULL AND NEW.is_correct IS NOT NULL;
    IF TG_OP = 'UPDATE' THEN
        v_was := OLD.answered_at IS NOT NULL AND OLD.server_voided_at IS NULL AND OLD.is_correct IS NOT NULL;
    END IF;
    IF v_now = v_was THEN
        RETURN NULL;
    END IF;
    INSERT INTO public.trivia_question_answer_stats AS s (question_id, human_answers, human_correct, updated_at)
    VALUES (NEW.question_id,
            CASE WHEN v_now THEN 1 ELSE 0 END,
            CASE WHEN v_now AND NEW.is_correct THEN 1 ELSE 0 END,
            now())
    ON CONFLICT (question_id) DO UPDATE SET
        human_answers = s.human_answers + CASE WHEN v_now THEN 1 ELSE -1 END,
        human_correct = s.human_correct
            + CASE WHEN v_now AND NEW.is_correct THEN 1
                   WHEN NOT v_now AND OLD.is_correct THEN -1
                   ELSE 0 END,
        updated_at = now();
    RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.trivia_answer_stats_track_v1() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_trivia_answer_stats_track_v1 ON public.trivia_session_answers;
CREATE TRIGGER trg_trivia_answer_stats_track_v1
    AFTER INSERT OR UPDATE OF answered_at, server_voided_at, is_correct ON public.trivia_session_answers
    FOR EACH ROW EXECUTE FUNCTION public.trivia_answer_stats_track_v1();

INSERT INTO public.trivia_question_answer_stats (question_id, human_answers, human_correct)
SELECT a.question_id, count(*)::int, count(*) FILTER (WHERE a.is_correct)::int
  FROM public.trivia_session_answers a
 WHERE a.actor_type = 'human' AND a.answered_at IS NOT NULL AND a.server_voided_at IS NULL
   AND a.is_correct IS NOT NULL
 GROUP BY a.question_id
ON CONFLICT (question_id) DO UPDATE SET
    human_answers = EXCLUDED.human_answers, human_correct = EXCLUDED.human_correct, updated_at = now();

DO $pre$
BEGIN
    IF md5(pg_get_viewdef('public.trivia_question_eligibility_v1'::regclass)) <> 'e743ed30c383fe7f3e250654eda56093' THEN
        RAISE EXCEPTION 'preflight: trivia_question_eligibility_v1 changed since this migration was written';
    END IF;
END $pre$;

-- The view is rebuilt from its installed text with exactly two edits, so nothing else in
-- it can drift: difficulty is read through the calibration, and the stats join is added.
CREATE OR REPLACE FUNCTION pg_temp.replace_once(p_src text, p_old text, p_new text)
RETURNS text LANGUAGE plpgsql AS $$
BEGIN
    IF (length(p_src) - length(replace(p_src, p_old, ''))) / length(p_old) <> 1 THEN
        RAISE EXCEPTION 'replace_once: expected exactly one occurrence of %', left(p_old, 80);
    END IF;
    RETURN replace(p_src, p_old, p_new);
END $$;

DO $view$
DECLARE
    v_def text := pg_get_viewdef('public.trivia_question_eligibility_v1'::regclass);
BEGIN
    v_def := pg_temp.replace_once(v_def, E'    q.difficulty,\n',
        E'    COALESCE(public.trivia_calibrated_difficulty_v1(st.human_answers, st.human_correct), q.difficulty) AS difficulty,\n');
    v_def := pg_temp.replace_once(v_def,
        'LEFT JOIN full_review fr ON ((fr.revision_id = c.current_revision_id)));',
        'LEFT JOIN full_review fr ON ((fr.revision_id = c.current_revision_id)))'
        || ' LEFT JOIN public.trivia_question_answer_stats st ON ((st.question_id = q.id));');
    v_def := rtrim(v_def, ';');
    EXECUTE 'CREATE OR REPLACE VIEW public.trivia_question_eligibility_v1 AS ' || v_def;
END
$view$;

DO $postflight$
DECLARE
    v_def text := pg_get_viewdef('public.trivia_question_eligibility_v1'::regclass);
    v_pool bigint;
BEGIN
    -- The serving rules this view carries must survive the rebuild.
    IF strpos(v_def, '''no_full_review''') = 0
       OR strpos(v_def, 'prompt_version = ''human/1''') = 0
       OR strpos(v_def, '''answer_in_question''') = 0
       OR strpos(v_def, 'trivia_calibrated_difficulty_v1') = 0 THEN
        RAISE EXCEPTION 'postflight: the rebuilt eligibility view lost a serving rule or the calibration';
    END IF;
    SELECT count(*) INTO v_pool FROM public.trivia_eligible_question_pool_v1;
    IF v_pool < 8000 THEN
        RAISE EXCEPTION 'postflight: servable pool fell to %', v_pool;
    END IF;
    IF public.trivia_calibrated_difficulty_v1(29, 29) IS NOT NULL
       OR public.trivia_calibrated_difficulty_v1(30, 24) <> 'easy'
       OR public.trivia_calibrated_difficulty_v1(30, 15) <> 'medium'
       OR public.trivia_calibrated_difficulty_v1(30, 14) <> 'hard' THEN
        RAISE EXCEPTION 'postflight: calibration thresholds are wrong';
    END IF;
END
$postflight$;
