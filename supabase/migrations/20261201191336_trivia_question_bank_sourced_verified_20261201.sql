-- ============================================================================
-- trivia_question_bank_sourced_verified_20261201
--
-- WHAT: 783 new sourced questions (348 famous_hands, 435 gto_theory), source
--   'sourced-verified/2', each recorded with a verified 'human/1' review so it is servable.
--
-- WHY: owner direction 2026-12-01: refill the thinnest fact categories with questions that
--   are verified true. Famous Hands held 364 servable questions and GTO Theory 392.
--
-- HOW: supabase/data/trivia-question-bank-2026-12-01/sourced.json at commit
--   f3303becf6b62318359e046d5906a60da346ca82 (SHA-256 below). Each question was written by
--   one reviewer from a page fetched that session (source_url and a verbatim quote kept),
--   then checked by a second, independent reviewer who answered it cold, re-fetched the
--   source and confirmed the key and every detail. Famous Hands: 368 written, 348 passed
--   (2 wrong answers, 7 give-aways, 8 wrong details, 3 other). GTO Theory: 458 written, 435
--   passed (8 product-specific, 9 duplicate or giveaway pairs, 2 missing assumptions, 2
--   unconfirmed, 1 two right answers, 1 disputed premise). A fingerprint collision with an
--   existing question is skipped.
-- ============================================================================
SET LOCAL statement_timeout = '900s';

DO $bank$
DECLARE
    c_url constant text := 'https://raw.githubusercontent.com/Smarter-Poker/Smarter-Poker-World-Hub/f3303becf6b62318359e046d5906a60da346ca82/supabase/data/trivia-question-bank-2026-12-01/sourced.json';
    r extensions.http_response;
    v_bank jsonb; x jsonb; v_id uuid; v_rev uuid; v_res jsonb;
    v_ins integer := 0; v_skip integer := 0; v_n integer;
BEGIN
    r := extensions.http_get(c_url);
    IF r.status <> 200 OR encode(extensions.digest(convert_to(r.content, 'UTF8'), 'sha256'), 'hex')
        <> 'c50f50a4888e6b47cd6b120919858097ab5329c0cb6f2ba97a4dfe1fa868bae8' THEN
        RAISE EXCEPTION 'sourced.json missing or altered (status %)', r.status;
    END IF;
    v_bank := r.content::jsonb;
    IF jsonb_array_length(v_bank) <> 783 THEN RAISE EXCEPTION 'pre-flight failed: bank size %', jsonb_array_length(v_bank); END IF;
    IF EXISTS (SELECT 1 FROM public.trivia_questions WHERE source = 'sourced-verified/2') THEN
        RAISE EXCEPTION 'pre-flight failed: sourced-verified/2 questions already exist';
    END IF;

    FOR x IN SELECT value FROM jsonb_array_elements(v_bank) LOOP
        BEGIN
            INSERT INTO public.trivia_questions (category, subcategory, difficulty, question, options, correct_index,
                explanation, source, quality_score, engine_metadata)
            VALUES (x ->> 'category', x ->> 'subcategory', x ->> 'difficulty', x ->> 'question', x -> 'options',
                (x ->> 'correct_index')::integer, NULLIF(x ->> 'explanation', ''), 'sourced-verified/2', 8,
                jsonb_build_object('bank', 'trivia-question-bank-2026-12-01', 'slice', x ->> 'slice',
                                   'source_url', x ->> 'source_url'))
            RETURNING id INTO v_id;
        EXCEPTION WHEN unique_violation THEN
            v_skip := v_skip + 1;
            CONTINUE;
        END;
        SELECT current_revision_id INTO v_rev FROM public.trivia_question_curation WHERE question_id = v_id;
        v_res := public.trivia_record_question_review_v1(NULL, v_id, v_rev, 'claude-opus-5-5 sourced writer + independent checker',
            'model', 'claude-opus-5-5', '2026-12-01', 'human/1',
            jsonb_build_object('verdict', 'verified', 'passes', 2, 'source_url', x ->> 'source_url',
                               'method', 'written from the fetched source, then answered cold and confirmed against the re-fetched source by a second reviewer'));
        IF v_res ->> 'effect' IS DISTINCT FROM 'verified' THEN
            RAISE EXCEPTION 'review not applied for %: %', x ->> 'question', v_res;
        END IF;
        v_ins := v_ins + 1;
    END LOOP;

    SELECT count(*) INTO v_n FROM public.trivia_eligible_question_pool_v1 p
      JOIN public.trivia_questions q ON q.id = p.question_id WHERE q.source = 'sourced-verified/2';
    IF v_ins < 760 OR v_n < 760 THEN
        RAISE EXCEPTION 'post-flight failed: inserted %, skipped %, eligible %', v_ins, v_skip, v_n;
    END IF;
    RAISE NOTICE 'sourced verified bank 2: inserted %, skipped %, eligible %', v_ins, v_skip, v_n;
END
$bank$;
