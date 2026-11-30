-- ============================================================================
-- trivia_question_audit_apply
-- ============================================================================
-- TIER:        2 (data only: no DDL, no function or policy change)
-- AUTHOR:      Claude (owner direction 2026-11-29, Dan)
-- AFFECTS:     public.trivia_question_quarantine (4,637 rows, reversible),
--              public.trivia_questions (1,155 corrected in place; prior text kept in
--              public.trivia_question_revisions by trg_trivia_capture_question_revision_v1),
--              public.trivia_question_reviews (2,036 verified reviews),
--              public.trivia_question_reports (one stale probe report closed)
-- IRREVERSIBLE: no (trivia_release_question_quarantine_v1 releases a quarantine row; a
--              corrected question can be restored from its previous revision)
--
-- WHY:
--   Owner direction 2026-11-29: "CHECKING ANY AND ALL TRIVIA QUESTIONS AND ANSWERS TO MAKE
--   SURE THEY ARE ALL VERIFIED, TRUE, ACCURATE AND CORRECT. AND THAT THEY ACTUALLY MAKE
--   SENSE AND THAT THEY NEVER HINT TO THE ANSWER WITH THE QUESTION."
--   Every live question (6,673, all of trivia_eligible_questions_serving_v1 at 22:41 UTC)
--   was reviewed by a first-pass reviewer, and every question that pass would keep or
--   correct (2,153) was re-checked by an independent second-pass reviewer who answered it
--   cold. Most of the bank was machine-generated: invented hands and rulings, wrong
--   winners and years, fabricated TDA rule numbers, many near-duplicates.
--
-- HOW:
--   The decisions live in supabase/data/trivia-question-audit-2026-11-29/ at commit
--   67748c78340dc624e2dba7178e3e17cf7e025b58 and are fetched here with extensions.http_get.
--   Each file must match its SHA-256 below or nothing is applied.
--   1. retire.json: trivia_quarantine_question_v1(id, 'audit_20261129_<code>', 'review', ...),
--      then quality 4 (prior score kept in engine_metadata), as earlier cleanups did, so a
--      retired row's fingerprint does not block a corrected question with the same wording.
--   2. fix.json: UPDATE question/options/correct_index/explanation; then a verified review
--      is recorded on the new current revision. A correction whose wording duplicates a
--      question that stays live is retired as a duplicate instead.
--   3. keep.json: a verified review is recorded on the current revision.
--   4. The one open report, a probe on a question already out of play, is closed.
--
-- PROOF: the identical body ran first inside a transaction that raised and rolled back
--   (2026-11-29 23:15 UTC): eligible pool 6,673 -> 2,012, 17 corrections were duplicates,
--   0 open reports, no retired question left eligible.
-- ============================================================================

BEGIN;
SET LOCAL statement_timeout = '900s';
SET LOCAL lock_timeout = '10s';

DO $audit$
DECLARE
    c_base constant text := 'https://raw.githubusercontent.com/Smarter-Poker/Smarter-Poker-World-Hub/67748c78340dc624e2dba7178e3e17cf7e025b58/supabase/data/trivia-question-audit-2026-11-29/';
    c_actor constant text := 'claude-opus-5-5 question audit 2026-11-29';
    r extensions.http_response;
    v_retire jsonb; v_fix jsonb; v_keep jsonb;
    x jsonb; v_rev uuid; v_res jsonb; v_n integer;
    v_live_before integer; v_dup integer := 0;
BEGIN
    r := extensions.http_get(c_base || 'retire.json');
    IF r.status <> 200 OR encode(extensions.digest(convert_to(r.content, 'UTF8'), 'sha256'), 'hex')
        <> '407fc9a96b70a78bb42fcf6885978f15ab032a20ec8aeb87f8c713dbfd814e79' THEN
        RAISE EXCEPTION 'retire.json missing or altered (status %)', r.status;
    END IF;
    v_retire := r.content::jsonb;
    r := extensions.http_get(c_base || 'fix.json');
    IF r.status <> 200 OR encode(extensions.digest(convert_to(r.content, 'UTF8'), 'sha256'), 'hex')
        <> '6dee31020bb7f5937017b06e3aca9e95a4550e05d5130ba2ee9235a9e802069a' THEN
        RAISE EXCEPTION 'fix.json missing or altered (status %)', r.status;
    END IF;
    v_fix := r.content::jsonb;
    r := extensions.http_get(c_base || 'keep.json');
    IF r.status <> 200 OR encode(extensions.digest(convert_to(r.content, 'UTF8'), 'sha256'), 'hex')
        <> 'b99e4d7109af0247c94982bc28ccdefa6a7fbb04d9b60e018f71dcd144c8e989' THEN
        RAISE EXCEPTION 'keep.json missing or altered (status %)', r.status;
    END IF;
    v_keep := r.content::jsonb;

    IF jsonb_array_length(v_retire) <> 4637 OR jsonb_array_length(v_fix) <> 1155 OR jsonb_array_length(v_keep) <> 881 THEN
        RAISE EXCEPTION 'pre-flight failed: payload sizes';
    END IF;
    -- The three files together are exactly the audited set.
    IF (SELECT md5(string_agg(i, ',' ORDER BY i)) FROM (
            SELECT e ->> 'id' AS i FROM jsonb_array_elements(v_retire) e
            UNION ALL SELECT e ->> 'id' FROM jsonb_array_elements(v_fix) e
            UNION ALL SELECT e ->> 'id' FROM jsonb_array_elements(v_keep) e) z)
        <> '41d2a2d238803a1ae4a4b49e969e61ad' THEN
        RAISE EXCEPTION 'pre-flight failed: payload ids are not the audited set';
    END IF;
    SELECT count(*) INTO v_live_before FROM public.trivia_eligible_questions_serving_v1;

    -- 1. Retire.
    FOR x IN SELECT value FROM jsonb_array_elements(v_retire) LOOP
        v_res := public.trivia_quarantine_question_v1((x ->> 'id')::uuid, 'audit_20261129_' || (x ->> 'code'),
            'review', c_actor,
            jsonb_build_object('audit', 'trivia-question-audit-2026-11-29', 'code', x ->> 'code',
                               'why', left(coalesce(x ->> 'why', ''), 600)));
        IF COALESCE((v_res ->> 'success')::boolean, false) IS NOT TRUE THEN
            RAISE EXCEPTION 'quarantine failed for %: %', x ->> 'id', v_res;
        END IF;
    END LOOP;
    -- A retired question also leaves the servable set (quality 4, as earlier cleanups did),
    -- so its fingerprint no longer blocks a corrected question with the same wording.
    UPDATE public.trivia_questions q
       SET quality_score = LEAST(COALESCE(q.quality_score, 4), 4), daily_date = NULL, updated_at = now(),
           engine_metadata = COALESCE(q.engine_metadata, '{}'::jsonb) || jsonb_build_object(
               'demoted_reason', 'audit_20261129_' || (e ->> 'code'), 'demoted_at', now(),
               'demoted_prior_quality_score', q.quality_score)
      FROM jsonb_array_elements(v_retire) e
     WHERE q.id = (e ->> 'id')::uuid AND COALESCE(q.quality_score, 0) > 4;

    -- 2. Correct, then record the verified review on the new revision.
    FOR x IN SELECT value FROM jsonb_array_elements(v_fix) LOOP
        BEGIN
            UPDATE public.trivia_questions
               SET question = x ->> 'question',
                   options = x -> 'options',
                   correct_index = (x ->> 'correct_index')::integer,
                   explanation = NULLIF(x ->> 'explanation', ''),
                   updated_at = now()
             WHERE id = (x ->> 'id')::uuid;
            GET DIAGNOSTICS v_n = ROW_COUNT;
        EXCEPTION WHEN unique_violation THEN
            -- The corrected wording is the same question as one that stays live: a duplicate.
            v_res := public.trivia_quarantine_question_v1((x ->> 'id')::uuid, 'audit_20261129_duplicate', 'review', c_actor,
                jsonb_build_object('audit', 'trivia-question-audit-2026-11-29', 'code', 'duplicate',
                                   'why', 'corrected wording duplicates a question that stays live'));
            UPDATE public.trivia_questions q
               SET quality_score = LEAST(COALESCE(q.quality_score, 4), 4), daily_date = NULL, updated_at = now(),
                   engine_metadata = COALESCE(q.engine_metadata, '{}'::jsonb) || jsonb_build_object(
                       'demoted_reason', 'audit_20261129_duplicate', 'demoted_at', now(),
                       'demoted_prior_quality_score', q.quality_score)
             WHERE q.id = (x ->> 'id')::uuid;
            v_dup := v_dup + 1;
            CONTINUE;
        END;
        IF v_n <> 1 THEN RAISE EXCEPTION 'fix target missing: %', x ->> 'id'; END IF;
        SELECT current_revision_id INTO v_rev FROM public.trivia_question_curation WHERE question_id = (x ->> 'id')::uuid;
        IF NOT EXISTS (SELECT 1 FROM public.trivia_question_revisions rv
                        WHERE rv.id = v_rev AND rv.question = x ->> 'question' AND rv.correct_index = (x ->> 'correct_index')::integer) THEN
            RAISE EXCEPTION 'fix revision not captured for %', x ->> 'id';
        END IF;
        v_res := public.trivia_record_question_review_v1(NULL, (x ->> 'id')::uuid, v_rev, c_actor, 'model',
            'claude-opus-5-5', '2026-11-29', 'human/1',
            jsonb_build_object('verdict', 'verified', 'audit', 'trivia-question-audit-2026-11-29',
                               'passes', 2, 'corrected', true, 'code', x ->> 'code', 'why', left(coalesce(x ->> 'why', ''), 600)));
        IF v_res ->> 'effect' IS DISTINCT FROM 'verified' THEN
            RAISE EXCEPTION 'review not applied for fixed %: %', x ->> 'id', v_res;
        END IF;
    END LOOP;

    -- 3. Confirm unchanged.
    FOR x IN SELECT value FROM jsonb_array_elements(v_keep) LOOP
        SELECT current_revision_id INTO v_rev FROM public.trivia_question_curation WHERE question_id = (x ->> 'id')::uuid;
        v_res := public.trivia_record_question_review_v1(NULL, (x ->> 'id')::uuid, v_rev, c_actor, 'model',
            'claude-opus-5-5', '2026-11-29', 'human/1',
            jsonb_build_object('verdict', 'verified', 'audit', 'trivia-question-audit-2026-11-29', 'passes', 2, 'corrected', false));
        IF v_res ->> 'effect' IS DISTINCT FROM 'verified' THEN
            RAISE EXCEPTION 'review not applied for kept %: %', x ->> 'id', v_res;
        END IF;
    END LOOP;

    -- 4. The probe report on a question already out of play.
    PERFORM public.trivia_triage_question_report_v1(rp.id, 'dismissed', c_actor,
                'Phase C2 verification probe on a question already out of play (quality 4)')
       FROM public.trivia_question_reports rp
      WHERE rp.resolved_at IS NULL AND rp.note = 'Phase C2 live verification probe (canary1)';

    -- Post-flight.
    IF EXISTS (SELECT 1 FROM public.trivia_eligible_question_pool_v1 p
                JOIN jsonb_array_elements(v_retire) e ON (e ->> 'id')::uuid = p.question_id) THEN
        RAISE EXCEPTION 'post-flight failed: a retired question is still eligible';
    END IF;
    SELECT count(*) INTO v_n FROM public.trivia_eligible_question_pool_v1;
    IF v_n < 1850 OR v_n > 2036 THEN
        RAISE EXCEPTION 'post-flight failed: eligible pool is % (before %, duplicates %)', v_n, v_live_before, v_dup;
    END IF;
    RAISE NOTICE 'trivia question audit applied: pool % (before %), corrected-to-duplicate %', v_n, v_live_before, v_dup;
    IF (SELECT count(*) FROM public.trivia_eligible_question_pool_v1 p
         WHERE 'tournaments' = ANY (p.modes)) < 400 THEN
        RAISE EXCEPTION 'post-flight failed: tournament supply';
    END IF;
END
$audit$;

COMMIT;
