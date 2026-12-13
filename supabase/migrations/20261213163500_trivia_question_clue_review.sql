-- Tier 1 eligibility evidence only. Existing hands, entries, revision keys,
-- payouts and grade receipts are untouched. Release via normal curation
-- after a new checked revision, preserving the quarantine history.
-- The structural approval gate applies the same checks to future candidates.
DO $review$
DECLARE
    held integer;
BEGIN
    IF to_regclass('public.trivia_question_quarantine') IS NULL THEN
        RAISE EXCEPTION 'Trivia curation is required';
    END IF;
    WITH flagged AS (
        SELECT e.question_id,e.revision_id,
         CASE WHEN rv.question ~ '([2-9TJQKA][♥♦♣♠])([2-9TJQKA][♥♦♣♠])? on (a |the )?([2-9TJQKA][♥♦♣♠]){0,4}\1' THEN 'repeated_card_review'
         ELSE 'correct_option_parenthetical_leak' END AS issue
        FROM public.trivia_eligible_question_pool_v1 e
        JOIN public.trivia_question_revisions rv ON rv.id=e.revision_id
        WHERE rv.question ~ '([2-9TJQKA][♥♦♣♠])([2-9TJQKA][♥♦♣♠])? on (a |the )?([2-9TJQKA][♥♦♣♠]){0,4}\1'
         OR (rv.options ->> rv.correct_index ~ '\([^()]{8,}\)'
         AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements_text(rv.options) WITH ORDINALITY x(opt,n)
         WHERE x.n<>rv.correct_index+1 AND x.opt ~ '[()]'))
    )
    INSERT INTO public.trivia_question_quarantine
        (question_id, reason_code, source, detail, created_by)
    SELECT question_id, issue, 'structural', jsonb_build_object('revision_id', revision_id),
           'migration:trivia_question_clue_review'
      FROM flagged
    ON CONFLICT DO NOTHING;
    GET DIAGNOSTICS held = ROW_COUNT;
    IF held > 5 THEN
        RAISE EXCEPTION 'Unexpected Trivia review scope: %', held;
    END IF;
    IF EXISTS (
        SELECT 1 FROM public.trivia_question_quarantine q
        JOIN public.trivia_eligible_question_pool_v1 e ON e.question_id=q.question_id
        WHERE q.created_by='migration:trivia_question_clue_review' AND q.released_at IS NULL
    ) THEN
        RAISE EXCEPTION 'Quarantined Trivia prompt remains eligible';
    END IF;
END
$review$;
