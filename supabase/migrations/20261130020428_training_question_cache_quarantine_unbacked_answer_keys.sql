-- Training question cache: retire cached questions whose answer key the
-- answer engine no longer stands behind (2026-11-30 training answer audit).
--
-- Three groups, all in public.training_question_cache, all moved from
-- quality_status 'active' to 'quarantined' (an existing status; every reader
-- selects only 'active' and 'active_fallback', so a quarantined row cannot be
-- dealt by any route: batch-preload, get-question, hand-of-the-day):
--
-- 1. Push/fold chart games (mtt-001, mtt-008, mtt-016, spins-004, spins-007)
--    still held CHART rows built from the old six-handed no-ante charts
--    ('chart|Cash|...' and 'chart|Tournament|...'). Those games are played
--    with a 1 BB big-blind ante and now deal only the computed
--    'Tournament_bba' and 'Tournament_<n>max_bba' charts. batch-preload
--    already refuses the old rows; the single-question route and the daily
--    hand did not have that filter.
-- 2. Concept rows that are really action drills graded by the horse brain
--    (scenario.isConceptQuestion and scenario.isActionDrill both true). The
--    eligibility gate refuses them (heuristic_answer_key); they only crowded
--    the bounded cache read.
-- 3. Rows classified HEURISTIC. No eligible branch accepts them.
--
-- Nothing is deleted and no attempt history is touched; the change is
-- reversible by setting quality_status back to 'active'. Counts read in a
-- rolled-back probe immediately before install: 766, 1446, 108. The players'
-- own activity can add rows of group 1 or 2 only from a release older than
-- the one live at install time, so the assertions allow growth but not a
-- collapse or an explosion.

DO $$
DECLARE a int; b int; c int;
BEGIN
  UPDATE public.training_question_cache SET quality_status = 'quarantined'
   WHERE quality_status = 'active' AND question_kind = 'CHART'
     AND game_id IN ('mtt-001', 'mtt-008', 'mtt-016', 'spins-004', 'spins-007')
     AND coalesce(question_data->'scenario'->>'chartScenarioHash', '') !~ '^chart\|Tournament_(\d+max_)?bba\|';
  GET DIAGNOSTICS a = ROW_COUNT;

  UPDATE public.training_question_cache SET quality_status = 'quarantined'
   WHERE quality_status = 'active'
     AND (question_data->'scenario'->>'isConceptQuestion') = 'true'
     AND (question_data->'scenario'->>'isActionDrill') = 'true';
  GET DIAGNOSTICS b = ROW_COUNT;

  UPDATE public.training_question_cache SET quality_status = 'quarantined'
   WHERE quality_status = 'active' AND source_classification = 'HEURISTIC';
  GET DIAGNOSTICS c = ROW_COUNT;

  IF a NOT BETWEEN 700 AND 900 OR b NOT BETWEEN 1400 AND 1600 OR c NOT BETWEEN 100 AND 120 THEN
    RAISE EXCEPTION 'cache quarantine: unexpected counts old_chart=% action_drill=% heuristic=%', a, b, c;
  END IF;
END $$;
