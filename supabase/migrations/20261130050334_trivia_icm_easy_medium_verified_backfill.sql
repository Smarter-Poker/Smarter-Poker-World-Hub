-- ============================================================================
-- trivia_icm_easy_medium_verified_backfill
--
-- WHAT: 300 computed ICM questions, 120 easy and 180 medium, each answer re-solved
--   exactly and given a verified full review, so solo ICM games get their intended
--   difficulty mix again.
--
-- WHY: solo.icm/roster@1 asks for 4 easy, 10 medium and 6 hard questions per game. After
--   the 2026-11-29 audit the servable ICM pool held 3 easy, 3 medium and 450 hard: enough
--   for zero games at that mix. Games still built, but about 85% hard, and the same six
--   easy and medium questions came back for every player until each had seen them. The
--   verified-math generator had only a hard ICM kind.
--
-- HOW: built by the new kinds in src/lib/trivia/verifiedMathQuestions.mjs (PR #3454):
--   equal stacks and winner-take-all (easy), heads-up and flat lower prizes (medium).
--   Seeds are verifiedMathDailySeed('backfill-2026-11-30', kind), so the daily refill's own
--   seeds (one per Chicago date) never rebuild the same spots. Every question passed
--   checkVerifiedQuestion, and src/lib/trivia/verifiedMathSolver.mjs agreed with its key
--   in exact arithmetic (no equity lands on a half dollar). Rows go in as verified-math/1
--   at quality 8 with the system review the 2026-11-29 bank used; a question that already
--   exists is skipped. The data file is fetched at a pinned commit and refused unless its
--   SHA-256 matches; the same bytes are committed at
--   supabase/data/trivia-question-bank-2026-11-30/icm-backfill.json.
-- ============================================================================

BEGIN;
SET LOCAL statement_timeout = '300s';
SET LOCAL lock_timeout = '10s';

DO $bank$
DECLARE
    c_url constant text := 'https://raw.githubusercontent.com/Smarter-Poker/Smarter-Poker-World-Hub/7b0ca3e24feca7c5a85dc76b917f4f3bcb9c4df9/supabase/data/trivia-question-bank-2026-11-30/icm-backfill.json';
    r extensions.http_response;
    v_bank jsonb; x jsonb; v_id uuid; v_rev uuid; v_res jsonb;
    v_ins integer := 0; v_skip integer := 0; v_easy integer; v_medium integer;
BEGIN
    r := extensions.http_get(c_url);
    IF r.status <> 200 OR encode(extensions.digest(convert_to(r.content, 'UTF8'), 'sha256'), 'hex')
        <> '4b6bb602127d4115e1be08dc7d2de2fe9c363a3a873d673ee9b26f7f424c9174' THEN
        RAISE EXCEPTION 'icm-backfill.json missing or altered (status %)', r.status;
    END IF;
    v_bank := r.content::jsonb;
    IF jsonb_array_length(v_bank) <> 300 THEN RAISE EXCEPTION 'pre-flight failed: payload size'; END IF;
    IF EXISTS (SELECT 1 FROM public.trivia_questions WHERE engine_metadata ->> 'bank' = 'verified-math-backfill-2026-11-30') THEN
        RAISE EXCEPTION 'pre-flight failed: the backfill is already installed';
    END IF;

    FOR x IN SELECT value FROM jsonb_array_elements(v_bank) LOOP
        BEGIN
            INSERT INTO public.trivia_questions (category, subcategory, difficulty, question, options, correct_index,
                explanation, source, quality_score, engine_metadata)
            VALUES (x ->> 'category', x ->> 'subcategory', x ->> 'difficulty', x ->> 'question', x -> 'options',
                (x ->> 'correct_index')::integer, x ->> 'explanation', 'verified-math/1', 8,
                jsonb_build_object('bank', 'verified-math-backfill-2026-11-30', 'generator', 'verified-math/1',
                                   'verify', x -> 'verify'))
            RETURNING id INTO v_id;
        EXCEPTION WHEN unique_violation THEN
            v_skip := v_skip + 1;
            CONTINUE;
        END;
        SELECT current_revision_id INTO v_rev FROM public.trivia_question_curation WHERE question_id = v_id;
        v_res := public.trivia_record_question_review_v1(NULL, v_id, v_rev, 'verified-math/1-independent-solver',
            'system', 'verified-math', '1', 'human/1',
            jsonb_build_object('verdict', 'verified', 'solver', 'src/lib/trivia/verifiedMathSolver.mjs', 'agreement', true));
        IF v_res ->> 'effect' IS DISTINCT FROM 'verified' THEN
            RAISE EXCEPTION 'review not applied for %: %', x ->> 'question', v_res;
        END IF;
        v_ins := v_ins + 1;
    END LOOP;

    SELECT count(*) FILTER (WHERE difficulty = 'easy'), count(*) FILTER (WHERE difficulty = 'medium')
      INTO v_easy, v_medium
      FROM public.trivia_eligible_question_pool_v1 WHERE category = 'icm_chip_ev';
    IF v_ins < 290 OR v_easy < 100 OR v_medium < 150 THEN
        RAISE EXCEPTION 'post-flight failed: inserted %, skipped %, ICM easy %, medium %', v_ins, v_skip, v_easy, v_medium;
    END IF;
    RAISE NOTICE 'ICM backfill: inserted %, skipped %, ICM easy %, medium %', v_ins, v_skip, v_easy, v_medium;
END
$bank$;

COMMIT;
