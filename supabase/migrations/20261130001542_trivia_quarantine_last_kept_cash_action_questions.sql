-- The nine cash-game action questions kept servable on 2026-11-29 (their
-- answer keys were written by an AI model or by hand and never checked
-- against solver or chart data) were kept only so the solo Cash Game roster
-- stayed above its 20-question minimum. The roster now draws on over 700
-- verified questions, so they are quarantined like the other 1,152.
-- Installed as 20261130001542: 9 quarantine rows, cash pool 737 -> 735 (seven
-- of the nine were already out for another audit's reason). Idempotent.
-- Undo with trivia_release_question_quarantine_v1 for created_by
-- 'migration:20261130001500'.
DO $$
DECLARE
  v_keep CONSTANT uuid[] := '{21868ad2-2c32-4cb1-a1c1-5c385dc11901,799e2990-e828-459a-9c80-e9465317b300,bad6939e-00a3-4fa8-a2c6-31a1da4d3713,018c90cd-1b8e-4cfd-9eba-4fad6d640740,048c8572-cdec-4fca-b15e-f5e39cf9c4df,05105f57-8baa-404e-90a6-698e529cc0f3,0971a007-d7b9-4589-a0c2-0efb2a4eae4d,0ee9b113-22bc-4a65-8f08-aa23c24a2532,16d10798-9a76-4d91-b71e-13bcd6fbd864}';
  v_res jsonb; v_done int := 0; v_short text; r record;
BEGIN
  FOR r IN SELECT q.id FROM public.trivia_questions q
            WHERE q.id = ANY (v_keep) AND q.category = 'cash_game_situations'
              AND NOT EXISTS (SELECT 1 FROM public.trivia_question_quarantine x
                               WHERE x.question_id = q.id
                                 AND x.reason_code = 'unverified_action_answer_key'
                                 AND x.released_at IS NULL) LOOP
    v_res := public.trivia_quarantine_question_v1(r.id, 'unverified_action_answer_key', 'review',
      'migration:20261130001500',
      jsonb_build_object('rule', 'an action decision may only be graded against solver or computed-chart data',
                         'note', 'kept on 2026-11-29 only to hold the cash roster above its minimum; the roster no longer needs them'));
    IF (v_res ->> 'success')::boolean IS NOT TRUE THEN
      RAISE EXCEPTION 'quarantine refused for %: %', r.id, v_res;
    END IF;
    v_done := v_done + 1;
  END LOOP;
  SELECT string_agg(z.profile_id || ' ' || z.n || '/' || z.question_count, ', ')
    INTO v_short
    FROM (SELECT rp.profile_id, rp.question_count,
                 (SELECT count(*) FROM public.trivia_eligible_question_pool_v1 p
                   WHERE rp.mode = ANY (p.modes) AND p.category = ANY (rp.categories)
                     AND (rp.per_question_seconds IS NULL OR p.min_timer_seconds <= rp.per_question_seconds)) AS n
            FROM public.trivia_roster_profiles rp) z
   WHERE z.n < z.question_count;
  IF v_short IS NOT NULL THEN
    RAISE EXCEPTION 'post-check failed: roster(s) below their minimum: %', v_short;
  END IF;
  RAISE NOTICE 'kept cash action questions quarantined now: %', v_done;
END $$;
