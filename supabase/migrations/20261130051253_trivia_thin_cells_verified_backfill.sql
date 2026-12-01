-- ============================================================================
-- trivia_thin_cells_verified_backfill
--
-- WHAT: 433 computed questions for the three solo profiles the health check still
--   reports thin: 170 MTT hard, 168 ICM medium, 71 cash medium (and 24 cash hard that
--   come with the same kind). Each answer is re-solved by the independent solver and
--   given a verified full review.
--
-- WHY: solo ICM, MTT and cash games ask for 4 easy, 10 medium and 6 hard questions. At
--   05:05 UTC on 2026-11-30, by the games each difficulty could fill before a player
--   meets a repeat, ICM medium was at 18 (183 questions), cash medium at 25 (258) and
--   MTT hard at 8 (51), against the health check's 30. MTT hard had no verified kind at
--   all until shove_expected_stack and shove_break_even_call_rate (PR #3454).
--
-- HOW: built by src/lib/trivia/verifiedMathQuestions.mjs with seeds
--   verifiedMathDailySeed('backfill-2026-11-30b', kind), which no daily refill seed (one
--   per Chicago date) reproduces. Kinds: shove_expected_stack 85, shove_break_even_call_rate
--   85, icm_heads_up 83, icm_flat_tail 85, river_outs 95. Every question passed
--   checkVerifiedQuestion (the independent solver reaches the marked option and no other,
--   the inputs are stated, the options share one format, the answer is not in the
--   question) and none repeats the 2026-11-29 bank or the 05:03 ICM backfill. Rows go in as
--   verified-math/1 at quality 8 with the same system review; a fingerprint already
--   servable is skipped. The data file is fetched at a pinned commit and refused unless
--   its SHA-256 matches; the same bytes are committed at
--   supabase/data/trivia-question-bank-2026-11-30/thin-cells-backfill.json.
-- ============================================================================

BEGIN;
SET LOCAL statement_timeout = '300s';
SET LOCAL lock_timeout = '10s';

DO $bank$
DECLARE
    c_url constant text := 'https://raw.githubusercontent.com/Smarter-Poker/Smarter-Poker-World-Hub/87ae333255f9bba9e613784a06f1bb7a4fff1e11/supabase/data/trivia-question-bank-2026-11-30/thin-cells-backfill.json';
    r extensions.http_response;
    v_bank jsonb; x jsonb; v_id uuid; v_rev uuid; v_res jsonb;
    v_ins integer := 0; v_skip integer := 0;
    v_icm_medium integer; v_mtt_hard integer; v_cash_medium integer;
BEGIN
    r := extensions.http_get(c_url);
    IF r.status <> 200 OR encode(extensions.digest(convert_to(r.content, 'UTF8'), 'sha256'), 'hex')
        <> '5b651010b3783435d64491cef7c083d23bef152049df1b67b0121a2f75ffa382' THEN
        RAISE EXCEPTION 'thin-cells-backfill.json missing or altered (status %)', r.status;
    END IF;
    v_bank := r.content::jsonb;
    IF jsonb_array_length(v_bank) <> 433 THEN RAISE EXCEPTION 'pre-flight failed: payload size'; END IF;
    IF EXISTS (SELECT 1 FROM public.trivia_questions WHERE engine_metadata ->> 'bank' = 'verified-math-thin-cells-2026-11-30') THEN
        RAISE EXCEPTION 'pre-flight failed: the backfill is already installed';
    END IF;

    FOR x IN SELECT value FROM jsonb_array_elements(v_bank) LOOP
        BEGIN
            INSERT INTO public.trivia_questions (category, subcategory, difficulty, question, options, correct_index,
                explanation, source, quality_score, engine_metadata)
            VALUES (x ->> 'category', x ->> 'subcategory', x ->> 'difficulty', x ->> 'question', x -> 'options',
                (x ->> 'correct_index')::integer, x ->> 'explanation', 'verified-math/1', 8,
                jsonb_build_object('bank', 'verified-math-thin-cells-2026-11-30', 'generator', 'verified-math/1',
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

    SELECT count(*) FILTER (WHERE category = 'icm_chip_ev' AND difficulty = 'medium'),
           count(*) FILTER (WHERE category = 'mtt_situations' AND difficulty = 'hard'),
           count(*) FILTER (WHERE category = 'cash_game_situations' AND difficulty = 'medium')
      INTO v_icm_medium, v_mtt_hard, v_cash_medium
      FROM public.trivia_eligible_question_pool_v1;
    IF v_ins < 420 OR v_icm_medium < 340 OR v_mtt_hard < 210 OR v_cash_medium < 320 THEN
        RAISE EXCEPTION 'post-flight failed: inserted %, skipped %, ICM medium %, MTT hard %, cash medium %',
            v_ins, v_skip, v_icm_medium, v_mtt_hard, v_cash_medium;
    END IF;
    RAISE NOTICE 'thin-cells backfill: inserted %, skipped %, ICM medium %, MTT hard %, cash medium %',
        v_ins, v_skip, v_icm_medium, v_mtt_hard, v_cash_medium;
END
$bank$;

COMMIT;
