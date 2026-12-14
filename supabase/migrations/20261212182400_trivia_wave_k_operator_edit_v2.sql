-- Wave K additive follow-up: trivia_operator_edit_question_v2
-- Delegates revision & curation capture to trg_trivia_capture_question_revision_v1,
-- never writes to generated column trivia_questions.question_fingerprint,
-- records human/1 review on the trigger-captured revision, and writes an immutable receipt.

CREATE FUNCTION public.trivia_operator_edit_question_v2(
    p_operator_id uuid,
    p_question_id uuid,
    p_question text,
    p_options jsonb,
    p_correct_index integer,
    p_explanation text,
    p_difficulty text,
    p_reason text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, extensions, pg_temp
AS $$
DECLARE
    v_context jsonb;
    v_is_admin boolean := false;
    v_has_authority boolean := false;
    v_existing public.trivia_questions%ROWTYPE;
    v_question text := btrim(COALESCE(p_question, ''));
    v_explanation text := btrim(COALESCE(p_explanation, ''));
    v_difficulty text := lower(btrim(COALESCE(p_difficulty, 'medium')));
    v_reason text := btrim(COALESCE(p_reason, ''));
    v_opt_len integer := 0;
    v_now timestamptz := now();
    v_receipt uuid := extensions.gen_random_uuid();
    v_actor text;
    v_new_rev_id uuid;
    v_new_rev_no integer := 1;
    v_content_hash text;
    v_review_res jsonb;
    v_request_key text;
    v_request_hash text;
BEGIN
    IF (SELECT auth.role()) IS DISTINCT FROM 'service_role' THEN
        RAISE EXCEPTION 'service_role required' USING ERRCODE = '42501';
    END IF;

    IF p_operator_id IS NULL THEN
        RETURN jsonb_build_object('success', false, 'error', 'operator_required');
    END IF;

    v_context := public.trivia_operator_context_core_v1(p_operator_id);
    SELECT COALESCE(p.is_admin, false) OR COALESCE(p.role, '') IN ('admin', 'superadmin', 'god')
      INTO v_is_admin
      FROM public.profiles p
     WHERE p.id = p_operator_id;

    v_has_authority := COALESCE(v_is_admin, false)
        OR (
            COALESCE((v_context->>'allowed')::boolean, false)
            AND (
                (v_context->'roles') ?| ARRAY['supervisor', 'question_curator']
                OR (v_context->'capabilities') ?| ARRAY['question_release', 'question_quarantine']
            )
        );

    IF NOT v_has_authority THEN
        RETURN jsonb_build_object('success', false, 'error', 'operator_capability_required');
    END IF;

    IF length(v_reason) < 8 OR length(v_reason) > 500 THEN
        RETURN jsonb_build_object('success', false, 'error', 'reason_required');
    END IF;

    IF length(v_question) < 12 OR length(v_question) > 600 THEN
        RETURN jsonb_build_object('success', false, 'error', 'invalid_question_text');
    END IF;

    IF length(v_explanation) < 12 OR length(v_explanation) > 1200 THEN
        RETURN jsonb_build_object('success', false, 'error', 'invalid_explanation_text');
    END IF;

    IF v_difficulty NOT IN ('easy', 'medium', 'hard') THEN
        RETURN jsonb_build_object('success', false, 'error', 'invalid_difficulty');
    END IF;

    IF p_options IS NULL OR jsonb_typeof(p_options) <> 'array' THEN
        RETURN jsonb_build_object('success', false, 'error', 'invalid_options');
    END IF;

    v_opt_len := jsonb_array_length(p_options);
    IF v_opt_len < 2 OR v_opt_len > 4 THEN
        RETURN jsonb_build_object('success', false, 'error', 'invalid_options_count');
    END IF;

    IF p_correct_index IS NULL OR p_correct_index < 0 OR p_correct_index >= v_opt_len THEN
        RETURN jsonb_build_object('success', false, 'error', 'invalid_correct_index');
    END IF;

    SELECT * INTO v_existing FROM public.trivia_questions WHERE id = p_question_id;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'error', 'question_not_found');
    END IF;

    -- Do NOT assign generated column question_fingerprint; let Postgres compute it
    -- and let trg_trivia_capture_question_revision_v1 capture the canonical revision & curation row.
    UPDATE public.trivia_questions
       SET question = v_question,
           options = p_options,
           correct_index = p_correct_index,
           explanation = v_explanation,
           difficulty = v_difficulty,
           retagged_difficulty = v_difficulty,
           audit_verified = true,
           last_audited_at = v_now,
           updated_at = v_now
     WHERE id = p_question_id;

    SELECT c.current_revision_id, r.revision_no, r.content_hash
      INTO v_new_rev_id, v_new_rev_no, v_content_hash
      FROM public.trivia_question_curation c
      JOIN public.trivia_question_revisions r ON r.id = c.current_revision_id
     WHERE c.question_id = p_question_id;

    IF v_new_rev_id IS NULL THEN
        SELECT r.id, r.revision_no, r.content_hash
          INTO v_new_rev_id, v_new_rev_no, v_content_hash
          FROM public.trivia_question_revisions r
         WHERE r.question_id = p_question_id
         ORDER BY r.revision_no DESC
         LIMIT 1;
    END IF;

    IF v_new_rev_id IS NULL THEN
        RETURN jsonb_build_object('success', false, 'error', 'revision_capture_missing');
    END IF;

    UPDATE public.trivia_question_curation
       SET last_reviewed_at = v_now,
           updated_at = v_now
     WHERE question_id = p_question_id;

    v_actor := 'operator:' || p_operator_id::text;
    v_review_res := public.trivia_record_question_review_v1(
        NULL,
        p_question_id,
        v_new_rev_id,
        v_actor,
        'human',
        NULL,
        NULL,
        'human/1',
        jsonb_build_object(
            'verdict', 'verified',
            'source', 'trivia_operator_edit_question_v2',
            'reason', v_reason,
            'receipt_id', v_receipt
        )
    );

    v_request_key := 'question-edit:' || replace(v_receipt::text, '-', '');
    v_request_hash := encode(extensions.digest(convert_to(
        jsonb_build_object(
            'operatorId', p_operator_id,
            'questionId', p_question_id,
            'revisionId', v_new_rev_id,
            'contentHash', COALESCE(v_content_hash, ''),
            'reason', v_reason
        )::text, 'UTF8'), 'sha256'), 'hex');

    INSERT INTO public.trivia_operator_events_v1 (
        receipt_id, operator_id, request_key, request_hash, action, reason,
        target_kind, target_id, outcome, result
    )
    VALUES (
        v_receipt,
        p_operator_id,
        v_request_key,
        v_request_hash,
        'incident_note',
        v_reason,
        'question',
        p_question_id,
        'succeeded',
        jsonb_build_object(
            'operation', 'operator_inline_edit',
            'question_id', p_question_id,
            'revision_id', v_new_rev_id,
            'revision_no', v_new_rev_no,
            'difficulty', v_difficulty,
            'review_effect', v_review_res->>'effect'
        )
    );

    RETURN jsonb_build_object(
        'success', true,
        'receipt_id', v_receipt,
        'question_id', p_question_id,
        'revision_id', v_new_rev_id,
        'revision_no', v_new_rev_no,
        'difficulty', v_difficulty,
        'review_effect', v_review_res->>'effect'
    );
END;
$$;

REVOKE ALL ON FUNCTION public.trivia_operator_edit_question_v2(uuid, uuid, text, jsonb, integer, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.trivia_operator_edit_question_v2(uuid, uuid, text, jsonb, integer, text, text, text) TO service_role;
