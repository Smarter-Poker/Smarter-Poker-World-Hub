-- Tier 2. Incorrect TDA citations in eight current revisions.
-- Sources https://alinenkarl.net/poker-tda-2024 and
-- https://www.pokertda.com/view-poker-tda-rules/
-- The structural audit checks the edition and topic on new approvals.
-- Apply only to still-eligible content hashes. Preserve historical play,
-- grades, receipts and the normal review process for corrected revisions.
DO $review$
DECLARE
    held integer;
BEGIN
    IF to_regclass('public.trivia_question_quarantine') IS NULL
       OR to_regclass('public.trivia_eligible_question_pool_v1') IS NULL THEN
        RAISE EXCEPTION 'Trivia curation is required';
    END IF;
    WITH flagged(digest, correction) AS (
        VALUES
            ('25cb3f8cbde7e2f70d28941834f47e66970e82ce45565c59fc14aabb4360d707', '2024 Rule 12 governs cards speak'),
            ('3b71687c7b6c3f9655767d22688e2d5b48eb09bb61cf9bb051666d331efe5ad6', '2026 Rule 44 governs methods of raising'),
            ('587b847cf31ca4546105c669bdbf8329e79c16341796d1623a04b436cf510e9c', '2026 Rule 45 governs raise amounts. Identify 2024 explicitly to cite Rule 43'),
            ('676e1fed81943024fce21a67c8d47f8f9adfbe58c2a85bfdd9694f8623d2aeac', '2024 Rule 50 governs binding action in turn'),
            ('4d5161809a4245692a8806323dde4480afd6effcd3b61b1936ca5d206be26c84', '2024 Rule 56 governs string bets'),
            ('8b7ec4fb88466ae0042d831b53b2b90c7718e63d9b6152b766ae3a60b4bb1dbe', '2024 Rule 32 governs the dead button'),
            ('d014f254750f0916eaba4b904df591f68d67bafe48adc72fa4aadfc118d3dd77', '2024 Rule 68 concerns exposure with action pending. It does not establish show one show all after the hand'),
            ('7c42477f7eda2be2ee8388cf3bd3dfc8fe4f8a64ba86a28fdcb9ab773d30bad6', '2024 Rule 24 governs the chip race')
    )
    INSERT INTO public.trivia_question_quarantine
        (question_id, reason_code, source, detail, created_by)
    SELECT e.question_id, 'incorrect_tda_citation', 'structural',
           jsonb_build_object('revision_id', e.revision_id, 'content_hash', r.content_hash,
                              'correction', f.correction),
           'migration:trivia_rule_citation_review'
    FROM public.trivia_eligible_question_pool_v1 e
    JOIN public.trivia_question_revisions r ON r.id = e.revision_id AND r.question_id = e.question_id
    JOIN flagged f ON f.digest = r.content_hash
    ON CONFLICT DO NOTHING;
    GET DIAGNOSTICS held = ROW_COUNT;
    IF held > 8 THEN
        RAISE EXCEPTION 'Unexpected Trivia review scope: %', held;
    END IF;
    IF EXISTS (
        SELECT 1 FROM public.trivia_question_quarantine q
        JOIN public.trivia_eligible_question_pool_v1 e ON e.question_id = q.question_id
        WHERE q.created_by = 'migration:trivia_rule_citation_review' AND q.released_at IS NULL
    ) THEN
        RAISE EXCEPTION 'Question pending rule review is still eligible';
    END IF;
END
$review$;
