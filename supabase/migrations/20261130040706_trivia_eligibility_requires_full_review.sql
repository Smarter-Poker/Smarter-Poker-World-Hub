-- ============================================================================
-- trivia_eligibility_requires_full_review
--
-- WHAT: trivia_question_eligibility_v1 gains two reject reasons.
--   1. no_full_review     - the question's CURRENT revision has no verified
--                           full review (prompt_version 'human/1': the rubric
--                           review used by the 2026-11-29 audit, the verified
--                           math solver and the sourced bank).
--   2. answer_in_question - the correct option's text (12+ characters, so a
--                           name like 'Player A' used in the story does not
--                           count) appears in the question and no other
--                           option does.
--   Two live questions that give their answer away are quarantined.
--
-- WHY: Owner direction 2026-11-29: every trivia question and answer must be
--   true, accurate and sensible, and never hint at its answer. The automatic
--   writer (pages/api/cron/generate-trivia.js, grok-3-mini) admitted its own
--   questions through a cold-answer self-check ('cold-answer/1') run by the
--   SAME model: a 'verified' verdict set audit_verified = true and the row was
--   servable at once. Of the 278 questions that check passed, the 2026-11-29
--   full audit quarantined 179 (35 wrong answers, 37 unverifiable, 56
--   duplicates, 21 ambiguous, 18 nonsensical ...). A model agreeing with
--   itself is not verification. The check still runs as a screen (a failed
--   cold answer demotes the row), but it can no longer make a row servable.
--
--   Every one of the 7,425 questions in play today already has a verified
--   full review on its current revision, so this removes nothing that passed
--   the audit. Only the two give-away questions leave play.
--
-- PROOF: applied first inside a transaction ending ROLLBACK against production;
--   the post-flight assertions below are the same checks.
-- ============================================================================

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '120s';

DO $preflight$
BEGIN
    IF md5(pg_catalog.pg_get_viewdef('public.trivia_question_eligibility_v1'::regclass)) <> 'f6de76634c0efec7daba27d0ed745e90' THEN
        RAISE EXCEPTION 'trivia_question_eligibility_v1 changed since this migration was written';
    END IF;
END
$preflight$;

CREATE TEMP TABLE pre_pool ON COMMIT DROP AS
SELECT question_id FROM public.trivia_eligible_question_pool_v1;

CREATE OR REPLACE VIEW public.trivia_question_eligibility_v1 AS
WITH pol AS (
    SELECT trivia_eligibility_policies.policy_version,
           trivia_eligibility_policies.quality_threshold,
           trivia_eligibility_policies.supported_content_versions,
           trivia_eligibility_policies.unsupported_sources,
           trivia_eligibility_policies.max_review_age_days,
           trivia_eligibility_policies.report_quarantine_threshold,
           trivia_eligibility_policies.provisional,
           trivia_eligibility_policies.decided_by,
           trivia_eligibility_policies.decided_at,
           trivia_eligibility_policies.note
      FROM public.trivia_eligibility_policies
     ORDER BY trivia_eligibility_policies.policy_version DESC
     LIMIT 1
), rep AS (
    SELECT c_1.canonical_question_id,
           (count(DISTINCT r.user_id))::integer AS n
      FROM public.trivia_question_reports r
      JOIN public.trivia_question_curation c_1 ON c_1.question_id = r.question_id
     WHERE r.state = ANY (ARRAY['open'::text, 'triaged'::text]) AND r.valid
     GROUP BY c_1.canonical_question_id
), quar AS (
    SELECT DISTINCT trivia_question_quarantine.question_id
      FROM public.trivia_question_quarantine
     WHERE trivia_question_quarantine.released_at IS NULL
), full_review AS (
    -- A verified full review of the exact revision being served.
    SELECT DISTINCT rw.revision_id
      FROM public.trivia_question_reviews rw
     WHERE rw.verdict = 'verified' AND rw.prompt_version = 'human/1'
)
SELECT q.id AS question_id,
       c.current_revision_id AS revision_id,
       c.canonical_question_id,
       c.fingerprint,
       q.category,
       q.difficulty,
       q.quality_score,
       q.audit_verified,
       COALESCE(rv.structurally_valid, false) AS structurally_valid,
       rv.content_version,
       rv.min_timer_seconds,
       COALESCE(c.modes, '{}'::text[]) AS modes,
       ((c.question_id IS NOT NULL) AND (q.id = c.canonical_question_id)) AS is_canonical,
       (quar.question_id IS NOT NULL) AS quarantined,
       COALESCE(rep.n, 0) AS open_valid_reports,
       c.last_reviewed_at,
       CASE
           WHEN c.last_reviewed_at IS NULL THEN NULL::integer
           ELSE (floor((EXTRACT(epoch FROM (now() - c.last_reviewed_at)) / (86400)::numeric)))::integer
       END AS review_age_days,
       q.source,
       pol.policy_version,
       array_remove(ARRAY[
           CASE WHEN (c.question_id IS NULL) OR (rv.id IS NULL) THEN 'no_revision'::text ELSE NULL::text END,
           CASE WHEN (rv.id IS NOT NULL) AND (NOT rv.structurally_valid) THEN 'invalid_structure'::text ELSE NULL::text END,
           CASE WHEN q.audit_verified IS NULL THEN 'audit_unset'::text ELSE NULL::text END,
           CASE WHEN q.audit_verified IS FALSE THEN 'audit_failed'::text ELSE NULL::text END,
           CASE WHEN COALESCE(q.quality_score, '-1'::integer) < pol.quality_threshold THEN 'low_quality'::text ELSE NULL::text END,
           CASE WHEN (rv.id IS NOT NULL) AND (NOT (rv.content_version = ANY (pol.supported_content_versions))) THEN 'unsupported_rules_version'::text ELSE NULL::text END,
           CASE WHEN (q.source IS NOT NULL) AND (q.source = ANY (pol.unsupported_sources)) THEN 'unsupported_source'::text ELSE NULL::text END,
           CASE WHEN (c.question_id IS NOT NULL) AND (q.id <> c.canonical_question_id) THEN 'duplicate_alias'::text ELSE NULL::text END,
           CASE WHEN quar.question_id IS NOT NULL THEN 'quarantined'::text ELSE NULL::text END,
           CASE WHEN COALESCE(rep.n, 0) > 0 THEN 'open_report'::text ELSE NULL::text END,
           CASE WHEN (c.question_id IS NOT NULL) AND (cardinality(c.modes) = 0) THEN 'no_mode'::text ELSE NULL::text END,
           CASE WHEN (pol.max_review_age_days IS NOT NULL)
                     AND ((c.last_reviewed_at IS NULL) OR (c.last_reviewed_at < (now() - make_interval(days => pol.max_review_age_days))))
                THEN 'review_stale'::text ELSE NULL::text END,
           -- Owner direction 2026-11-29: a question is servable only after a verified
           -- full review of the revision being served. A model's cold-answer self-check
           -- is a screen, not a verification.
           CASE WHEN (rv.id IS NOT NULL) AND (fr.revision_id IS NULL) THEN 'no_full_review'::text ELSE NULL::text END,
           -- Owner direction 2026-11-29: a question never hints at its answer. The
           -- correct option's text (12+ characters) is in the question and no other option is.
           CASE WHEN (rv.id IS NOT NULL)
                     AND length(btrim(rv.options ->> rv.correct_index)) >= 12
                     AND strpos(lower(rv.question), lower(btrim(rv.options ->> rv.correct_index))) > 0
                     AND NOT EXISTS (
                         SELECT 1 FROM jsonb_array_elements_text(rv.options) WITH ORDINALITY o(t, n)
                          WHERE (o.n - 1) <> rv.correct_index
                            AND length(btrim(o.t)) >= 3
                            AND strpos(lower(rv.question), lower(btrim(o.t))) > 0)
                THEN 'answer_in_question'::text ELSE NULL::text END
       ], NULL::text) AS reject_reasons
  FROM public.trivia_questions q
 CROSS JOIN pol
  LEFT JOIN public.trivia_question_curation c ON c.question_id = q.id
  LEFT JOIN public.trivia_question_revisions rv ON rv.id = c.current_revision_id
  LEFT JOIN rep ON rep.canonical_question_id = c.canonical_question_id
  LEFT JOIN quar ON quar.question_id = q.id
  LEFT JOIN full_review fr ON fr.revision_id = c.current_revision_id;

-- The two questions that list the answer in the question itself.
SELECT public.trivia_quarantine_question_v1(x.id, 'audit_20261130_answer_in_question', 'review',
       'migration trivia_eligibility_requires_full_review',
       jsonb_build_object('note', 'the question lists the hands in the same order as the correct option'))
  FROM (VALUES ('3fbbd4e1-331b-4451-bf4c-e2963bfd6472'::uuid), ('d00da694-963b-488d-83c8-1283a95d30c0'::uuid)) AS x(id);

DO $postflight$
DECLARE
    v_removed uuid[];
    v_cold_only integer;
BEGIN
    SELECT coalesce(array_agg(p.question_id ORDER BY p.question_id), '{}') INTO v_removed
      FROM pg_temp.pre_pool p
     WHERE NOT EXISTS (SELECT 1 FROM public.trivia_eligible_question_pool_v1 e WHERE e.question_id = p.question_id);
    IF v_removed <> ARRAY['3fbbd4e1-331b-4451-bf4c-e2963bfd6472'::uuid, 'd00da694-963b-488d-83c8-1283a95d30c0'::uuid] THEN
        RAISE EXCEPTION 'expected exactly the two give-away questions to leave play, got %', v_removed;
    END IF;
    -- A row whose only verification is a model cold answer is never servable.
    SELECT count(*) INTO v_cold_only
      FROM public.trivia_eligible_question_pool_v1 e
     WHERE NOT EXISTS (SELECT 1 FROM public.trivia_question_reviews r
                        WHERE r.revision_id = e.revision_id AND r.verdict = 'verified' AND r.prompt_version = 'human/1');
    IF v_cold_only <> 0 THEN
        RAISE EXCEPTION '% servable questions lack a verified full review', v_cold_only;
    END IF;
END
$postflight$;

COMMIT;
