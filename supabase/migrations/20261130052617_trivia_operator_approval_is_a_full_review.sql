-- ============================================================================
-- trivia_operator_approval_is_a_full_review
--
-- WHAT: an operator's "approve" in the admin curation workbench
--   (trivia_pool_batch_curate_v1, /admin/trivia-pool) now records the human full review
--   the eligibility view requires: a 'human/1' review with verdict 'verified' on each
--   question's current revision, by 'operator:<id>', kind 'human'.
--
-- WHY: 20261130040706 made a verified 'human/1' review a condition of play, so a model's
--   self-check can no longer admit a question. The workbench approval is the one place a
--   person reads a question, its options, its key and its explanation and says it is right,
--   but it only set audit_verified = true. After 040706 an approved question stayed out of
--   play with reject reason 'no_full_review', and model-written questions had no route
--   into play at all. No approval had been made yet (trivia_operator_events_v1 holds no
--   'approve' batch), so nothing needs backfilling.
--
-- HOW: md5 preflight of the live definition, four exact text replacements (the counter,
--   the review loop, and the count in the event row and the reply), postflight assertions.
--   Rehearsed first in an always-rolled-back block that installed the same definition and
--   recorded the review exactly as the new loop does for one queued question, then read
--   its eligibility: 'no_full_review' left its reject reasons (installed md5 018befdc...).
--   The ACL is untouched (CREATE OR REPLACE keeps it) and the authority checks are unchanged.
-- ============================================================================

BEGIN;
SET LOCAL statement_timeout = '60s';
SET LOCAL lock_timeout = '5s';

CREATE OR REPLACE FUNCTION pg_temp.replace_once(p_src text, p_old text, p_new text)
RETURNS text LANGUAGE plpgsql AS $$
BEGIN
    IF (length(p_src) - length(replace(p_src, p_old, ''))) / length(p_old) <> 1 THEN
        RAISE EXCEPTION 'replace_once: expected exactly one occurrence of %', left(p_old, 80);
    END IF;
    RETURN replace(p_src, p_old, p_new);
END $$;

DO $migration$
DECLARE
    v_def text;
    v_new text;
BEGIN
    SELECT pg_get_functiondef(p.oid) INTO v_def
      FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public' AND p.proname = 'trivia_pool_batch_curate_v1';
    IF md5(v_def) <> 'dfe50add99b48ec4078c5d1b17754339' THEN
        RAISE EXCEPTION 'preflight: trivia_pool_batch_curate_v1 changed (md5 %)', md5(v_def);
    END IF;

    v_new := pg_temp.replace_once(v_def,
        E'    v_quar_res jsonb;\n',
        E'    v_quar_res jsonb;\n    v_full_reviews integer := 0;\n');

    v_new := pg_temp.replace_once(v_new,
        E'        UPDATE public.trivia_question_curation\n           SET last_reviewed_at = v_now,\n               updated_at = v_now\n         WHERE question_id = ANY(v_valid_ids);\n',
        E'        UPDATE public.trivia_question_curation\n           SET last_reviewed_at = v_now,\n               updated_at = v_now\n         WHERE question_id = ANY(v_valid_ids);\n\n'
        || E'        -- The approval is the human full review play requires (20261130040706):\n'
        || E'        -- record it on each question''s current revision.\n'
        || E'        FOREACH v_qid IN ARRAY v_valid_ids\n        LOOP\n'
        || E'            v_quar_res := public.trivia_record_question_review_v1(\n'
        || E'                NULL, v_qid,\n'
        || E'                (SELECT c.current_revision_id FROM public.trivia_question_curation c WHERE c.question_id = v_qid),\n'
        || E'                v_actor, ''human'', NULL, NULL, ''human/1'',\n'
        || E'                jsonb_build_object(''verdict'', ''verified'', ''source'', ''trivia_pool_batch_curate_v1'',\n'
        || E'                                   ''reason'', v_reason, ''receipt_id'', v_receipt));\n'
        || E'            IF COALESCE(v_quar_res ->> ''effect'', '''') = ''verified'' THEN\n'
        || E'                v_full_reviews := v_full_reviews + 1;\n'
        || E'            END IF;\n'
        || E'        END LOOP;\n');

    v_new := pg_temp.replace_once(v_new,
        E'        ''released_quarantine_count'', v_released_count,\n        ''quarantined_count'', v_quarantined_count,\n        ''new_difficulty'', v_new_difficulty,\n        ''missing_ids'', to_jsonb(v_missing_ids),\n        ''question_ids'', to_jsonb(v_valid_ids)\n',
        E'        ''released_quarantine_count'', v_released_count,\n        ''quarantined_count'', v_quarantined_count,\n        ''full_reviews_recorded'', v_full_reviews,\n        ''new_difficulty'', v_new_difficulty,\n        ''missing_ids'', to_jsonb(v_missing_ids),\n        ''question_ids'', to_jsonb(v_valid_ids)\n');

    v_new := pg_temp.replace_once(v_new,
        E'        ''quarantined_count'', v_quarantined_count,\n        ''new_difficulty'', v_new_difficulty,\n        ''missing_ids'', to_jsonb(v_missing_ids)\n    );\n',
        E'        ''quarantined_count'', v_quarantined_count,\n        ''full_reviews_recorded'', v_full_reviews,\n        ''new_difficulty'', v_new_difficulty,\n        ''missing_ids'', to_jsonb(v_missing_ids)\n    );\n');

    EXECUTE v_new;

    SELECT pg_get_functiondef(p.oid) INTO v_def
      FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public' AND p.proname = 'trivia_pool_batch_curate_v1';
    IF position('''human/1''' IN v_def) = 0 OR position('full_reviews_recorded' IN v_def) = 0 THEN
        RAISE EXCEPTION 'postflight: the approval does not record a full review';
    END IF;
    IF has_function_privilege('anon', 'public.trivia_pool_batch_curate_v1(uuid,uuid[],text,text)', 'EXECUTE')
       OR has_function_privilege('authenticated', 'public.trivia_pool_batch_curate_v1(uuid,uuid[],text,text)', 'EXECUTE') THEN
        RAISE EXCEPTION 'postflight: the curation RPC is executable by a client role';
    END IF;
    IF md5(v_def) <> '018befdc215526b78a7417967887262b' THEN
        RAISE EXCEPTION 'postflight: unexpected definition (md5 %)', md5(v_def);
    END IF;
END
$migration$;

COMMIT;
