-- Trivia: quarantine the chart-keyed push/fold questions whose hand the
-- folded-cards guard (20261130040718) took out of the asked set
-- (2026-11-30 training answer audit).
--
-- The 184 questions of source 'chart-nash-pushfold-v2' are graded from a cell
-- of public.memory_charts_gold. The guard measured, by real-card simulation,
-- how much a marginal jam or call loses when the players who folded in front
-- hold the cards they would fold, and re-marked every jam or call inside that
-- margin as never asked (stored 0.89). A trivia question on such a hand no
-- longer has a pure chart answer, so it goes through the bank's own
-- quarantine function. Nothing is deleted; releasing the quarantine restores
-- it. Installed 2026-11-30: 56 questions quarantined; the mtt_situations
-- pool read 627 in the rolled-back probe immediately before.

DO $$
DECLARE r record; v jsonb; n int := 0;
BEGIN
  FOR r IN
    SELECT t.id
      FROM public.trivia_questions t
      JOIN public.memory_charts_gold c ON c.chart_id = (t.engine_metadata ->> 'chart_id')::uuid
     WHERE t.source = 'chart-nash-pushfold-v2'
       AND coalesce(c.hand_matrix -> (t.engine_metadata ->> 'hand') ->> 'push',
                    c.hand_matrix -> (t.engine_metadata ->> 'hand') ->> 'call')::numeric NOT IN (0, 1)
       AND NOT EXISTS (SELECT 1 FROM public.trivia_question_quarantine x
                        WHERE x.question_id = t.id AND x.released_at IS NULL)
  LOOP
    v := public.trivia_quarantine_question_v1(r.id, 'chart_answer_inside_folded_cards_margin', 'review',
      'migration:20261130_folded_cards_guard',
      jsonb_build_object('migration', 'trivia_quarantine_chart_questions_inside_folded_cards_margin',
        'rule', 'a chart question is asked only on a hand whose chart answer is pure after the folded-cards guard'));
    IF (v ->> 'success')::boolean IS NOT TRUE THEN
      RAISE EXCEPTION 'quarantine refused for %: %', r.id, v;
    END IF;
    n := n + 1;
  END LOOP;
  -- 56 at install; a second run finds none and is a no-op.
  IF n NOT IN (0) AND n NOT BETWEEN 50 AND 60 THEN
    RAISE EXCEPTION 'unexpected number of chart questions inside the margin: %', n;
  END IF;
END $$;
