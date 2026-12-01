-- ============================================================================
-- trivia_question_bank_verified_math
-- ============================================================================
-- TIER:        2 (data only: no DDL, no function or policy change)
-- AUTHOR:      Claude (owner direction 2026-11-29, Dan)
-- AFFECTS:     public.trivia_questions (+2,674 rows, source verified-math/1),
--              public.trivia_question_reviews (one verified system review each)
-- IRREVERSIBLE: no (trivia_quarantine_question_v1 takes any of them out of play)
--
-- WHY:
--   Owner direction 2026-11-29: "YOU NEED TO REPLACE THE 4,520 FROM PLAY AND CREATE NEW
--   ONES." The audit (trivia_question_audit_apply) left the strategy modes below one game:
--   cash 13, ICM 6, MTT 11 questions for 20-question rosters.
--
-- HOW:
--   supabase/data/trivia-question-bank-2026-11-29/math.json at commit
--   6f970f9ff38ed6f37a01cfc8ce80924ef2008c02 (SHA-256 below) is built by
--   scripts/trivia/build-verified-math-bank.mjs from src/lib/trivia/verifiedMathQuestions.mjs.
--   Every answer is calculated (seven-card evaluator, full river enumeration, combo
--   counting, Malmuth-Harville ICM, tournament arithmetic), and
--   __tests__/trivia-verified-math-questions.test.mjs re-solves every question with an
--   independent implementation and proves the shipped file equals a fresh build.
--   Each question is inserted at quality 8 and recorded as a verified system review, which
--   makes it eligible. A question whose fingerprint collides with an existing servable
--   question is skipped.
-- ============================================================================

BEGIN;
SET LOCAL statement_timeout = '900s';
SET LOCAL lock_timeout = '10s';

DO $bank$
DECLARE
    c_url constant text := 'https://raw.githubusercontent.com/Smarter-Poker/Smarter-Poker-World-Hub/6f970f9ff38ed6f37a01cfc8ce80924ef2008c02/supabase/data/trivia-question-bank-2026-11-29/math.json';
    r extensions.http_response;
    v_bank jsonb; x jsonb; v_id uuid; v_rev uuid; v_res jsonb;
    v_ins integer := 0; v_skip integer := 0; v_n integer;
BEGIN
    r := extensions.http_get(c_url);
    IF r.status <> 200 OR encode(extensions.digest(convert_to(r.content, 'UTF8'), 'sha256'), 'hex')
        <> '52bdcc61e07cef4f06a5c35118bf42e1536bf728b79b0c5ca3c3a95b74b7791c' THEN
        RAISE EXCEPTION 'math.json missing or altered (status %)', r.status;
    END IF;
    v_bank := r.content::jsonb;
    IF jsonb_array_length(v_bank) <> 2674 THEN RAISE EXCEPTION 'pre-flight failed: bank size'; END IF;
    IF EXISTS (SELECT 1 FROM public.trivia_questions WHERE source = 'verified-math/1') THEN
        RAISE EXCEPTION 'pre-flight failed: verified-math/1 questions already exist';
    END IF;

    FOR x IN SELECT value FROM jsonb_array_elements(v_bank) LOOP
        BEGIN
            INSERT INTO public.trivia_questions (category, subcategory, difficulty, question, options, correct_index,
                explanation, source, quality_score, engine_metadata)
            VALUES (x ->> 'category', x ->> 'subcategory', x ->> 'difficulty', x ->> 'question', x -> 'options',
                (x ->> 'correct_index')::integer, x ->> 'explanation', 'verified-math/1', 8,
                jsonb_build_object('bank', 'trivia-question-bank-2026-11-29', 'generator', 'verified-math/1',
                                   'verify', x -> 'verify'))
            RETURNING id INTO v_id;
        EXCEPTION WHEN unique_violation THEN
            v_skip := v_skip + 1;
            CONTINUE;
        END;
        SELECT current_revision_id INTO v_rev FROM public.trivia_question_curation WHERE question_id = v_id;
        v_res := public.trivia_record_question_review_v1(NULL, v_id, v_rev, 'verified-math/1 independent solver',
            'system', 'verified-math', '1', 'human/1',
            jsonb_build_object('verdict', 'verified', 'method',
                'answer calculated by src/lib/trivia/verifiedMathQuestions.mjs and re-solved by __tests__/trivia-verified-math-questions.test.mjs'));
        IF v_res ->> 'effect' IS DISTINCT FROM 'verified' THEN
            RAISE EXCEPTION 'review not applied for %: %', x ->> 'question', v_res;
        END IF;
        v_ins := v_ins + 1;
    END LOOP;

    SELECT count(*) INTO v_n FROM public.trivia_eligible_question_pool_v1 p
      JOIN public.trivia_questions q ON q.id = p.question_id WHERE q.source = 'verified-math/1';
    IF v_ins < 2600 OR v_n < 2600 THEN
        RAISE EXCEPTION 'post-flight failed: inserted %, skipped %, eligible %', v_ins, v_skip, v_n;
    END IF;
    IF EXISTS (SELECT 1 FROM (SELECT category, count(*) c FROM public.trivia_eligible_question_pool_v1
                               WHERE category IN ('cash_game_situations','icm_chip_ev','mtt_situations','gto_theory')
                               GROUP BY 1) z WHERE c < 200) THEN
        RAISE EXCEPTION 'post-flight failed: a strategy category is still below 200';
    END IF;
    RAISE NOTICE 'verified math bank: inserted %, skipped %, eligible %', v_ins, v_skip, v_n;
END
$bank$;

COMMIT;
