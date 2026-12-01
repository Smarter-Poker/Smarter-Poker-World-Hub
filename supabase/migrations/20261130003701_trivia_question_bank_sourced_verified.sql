-- ============================================================================
-- trivia_question_bank_sourced_verified
-- ============================================================================
-- TIER:        2 (data only: no DDL, no function or policy change)
-- AUTHOR:      Claude (owner direction 2026-11-29, Dan)
-- AFFECTS:     public.trivia_questions (+2,627 rows, source sourced-verified/1),
--              public.trivia_question_reviews (one verified review each)
-- IRREVERSIBLE: no (trivia_quarantine_question_v1 takes any of them out of play)
--
-- WHY:
--   Owner direction 2026-11-29: "YOU NEED TO REPLACE THE 4,520 FROM PLAY AND CREATE NEW
--   ONES." Together with the 2,674 calculated questions (trivia_question_bank_verified_math)
--   these replace the 4,654 questions the audit took out of play.
--
-- HOW:
--   supabase/data/trivia-question-bank-2026-11-29/sourced.json at commit
--   14ca5f7b61935794a14c16cf6e9dc6d49173f23b (SHA-256 below). Each question was written by
--   one reviewer from a page fetched that session (Wikipedia, the 2026 Poker TDA rules,
--   PokerNews; the URL is kept in engine_metadata.source_url), then checked by a second,
--   independent reviewer who answered it cold and confirmed it against the source. 2,701 of
--   2,830 passed; 74 cross-file duplicates were removed. Inserted at quality 8 and recorded as
--   a verified review, which makes each eligible. A fingerprint collision with an existing
--   servable question is skipped.
-- ============================================================================

BEGIN;
SET LOCAL statement_timeout = '900s';
SET LOCAL lock_timeout = '10s';

DO $bank$
DECLARE
    c_url constant text := 'https://raw.githubusercontent.com/Smarter-Poker/Smarter-Poker-World-Hub/14ca5f7b61935794a14c16cf6e9dc6d49173f23b/supabase/data/trivia-question-bank-2026-11-29/sourced.json';
    r extensions.http_response;
    v_bank jsonb; x jsonb; v_id uuid; v_rev uuid; v_res jsonb;
    v_ins integer := 0; v_skip integer := 0; v_n integer;
BEGIN
    r := extensions.http_get(c_url);
    IF r.status <> 200 OR encode(extensions.digest(convert_to(r.content, 'UTF8'), 'sha256'), 'hex')
        <> '5e0e8c2727affd7fa7979bc606415dc7d138bf363948668fd8676e4298afe8dd' THEN
        RAISE EXCEPTION 'sourced.json missing or altered (status %)', r.status;
    END IF;
    v_bank := r.content::jsonb;
    IF jsonb_array_length(v_bank) <> 2627 THEN RAISE EXCEPTION 'pre-flight failed: bank size'; END IF;
    IF EXISTS (SELECT 1 FROM public.trivia_questions WHERE source = 'sourced-verified/1') THEN
        RAISE EXCEPTION 'pre-flight failed: sourced-verified/1 questions already exist';
    END IF;

    FOR x IN SELECT value FROM jsonb_array_elements(v_bank) LOOP
        BEGIN
            INSERT INTO public.trivia_questions (category, subcategory, difficulty, question, options, correct_index,
                explanation, source, quality_score, engine_metadata)
            VALUES (x ->> 'category', x ->> 'subcategory', x ->> 'difficulty', x ->> 'question', x -> 'options',
                (x ->> 'correct_index')::integer, NULLIF(x ->> 'explanation', ''), 'sourced-verified/1', 8,
                jsonb_build_object('bank', 'trivia-question-bank-2026-11-29', 'slice', x ->> 'slice',
                                   'source_url', x ->> 'source_url'))
            RETURNING id INTO v_id;
        EXCEPTION WHEN unique_violation THEN
            v_skip := v_skip + 1;
            CONTINUE;
        END;
        SELECT current_revision_id INTO v_rev FROM public.trivia_question_curation WHERE question_id = v_id;
        v_res := public.trivia_record_question_review_v1(NULL, v_id, v_rev, 'claude-opus-5-5 sourced writer + independent checker',
            'model', 'claude-opus-5-5', '2026-11-29', 'human/1',
            jsonb_build_object('verdict', 'verified', 'passes', 2, 'source_url', x ->> 'source_url',
                               'method', 'written from the fetched source, then answered cold and confirmed against the source by a second reviewer'));
        IF v_res ->> 'effect' IS DISTINCT FROM 'verified' THEN
            RAISE EXCEPTION 'review not applied for %: %', x ->> 'question', v_res;
        END IF;
        v_ins := v_ins + 1;
    END LOOP;

    SELECT count(*) INTO v_n FROM public.trivia_eligible_question_pool_v1 p
      JOIN public.trivia_questions q ON q.id = p.question_id WHERE q.source = 'sourced-verified/1';
    IF v_ins < 2550 OR v_n < 2550 THEN
        RAISE EXCEPTION 'post-flight failed: inserted %, skipped %, eligible %', v_ins, v_skip, v_n;
    END IF;
    RAISE NOTICE 'sourced verified bank: inserted %, skipped %, eligible %', v_ins, v_skip, v_n;
END
$bank$;

COMMIT;
