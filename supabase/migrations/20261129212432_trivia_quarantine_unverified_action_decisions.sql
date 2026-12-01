-- ═══════════════════════════════════════════════════════════════════════
-- 20261129230000_trivia_quarantine_unverified_action_decisions.sql
-- ═══════════════════════════════════════════════════════════════════════
-- TIER:        2 (data only: no DDL, no function, no policy change; one
--              ON COMMIT DROP temporary table)
-- AFFECTS:     public.trivia_question_quarantine (INSERT only, through
--              public.trivia_quarantine_question_v1)
-- IRREVERSIBLE: no. Each row is released with
--              public.trivia_release_question_quarantine_v1(id, actor, note).
--              Nothing in public.trivia_questions is edited.
--
-- WHY:
--   Owner rule: a poker ACTION decision ("you hold 88 in the HJ with 14 BB,
--   best play?" with fold / call / raise / shove options) may only be graded
--   against real solver or computed-chart data. Every servable question in
--   the five strategy categories was written by a language model or by hand
--   (cron-generate:grok-3-mini, legacy_v12, manual-seed-20260203) and none
--   carries a solver or chart check, so the "correct answer" of an action
--   decision there is the author's guess. Knowledge questions (definitions,
--   rules, pot odds and other one-answer arithmetic) are not affected.
--
-- WHAT IS SELECTED (classifier action_menu_v1):
--   A servable question (trivia_eligible_question_pool_v1) in gto_theory,
--   gto_scenarios, cash_game_situations, mtt_situations or icm_chip_ev where
--     1. at least 3 options are an action: the option, or a clause of it
--        after ";" ":" ",", opens with fold / call / check / raise / bet /
--        3-bet / shove / jam / all-in / limp / open / donk / defend ...; and
--     2. the question addresses the player (you / your / hero / holding); and
--     3. the question describes a concrete spot (a suit symbol, a stack in
--        BB, hand notation such as ATo or 88, or "pocket X").
--   Measured 2026-11-29 on 1,303 servable strategy questions: 1,161 match.
--   40 random matches read by hand: 40 action decisions (0 false positives).
--   40 random non-matches read by hand: 0 action decisions (0 false negatives).
--
-- WHAT STAYS, AND WHY (21 questions):
--   A solo roster needs question_count = 20 eligible questions in its mode's
--   categories or trivia_build_roster_v1 returns insufficient_eligible_pool
--   and the mode cannot start. Removing every match would leave
--     solo.cash/roster@1  16 of 20  (cash_game_situations)
--     solo.mtt/roster@1   13 of 20  (mtt_situations)
--   so 9 cash and 12 MTT matches are deliberately left servable to hold each
--   of those two pools at 25 (20 plus 5 of headroom, because one upheld
--   player report removes a question at once). They are listed in v_keep.
--   They are NOT verified. The MTT list leads with the six unopened
--   short-stack push/fold spots, the closest to a computable chart; the rest
--   are the highest audit_confidence rows, ties broken by id. Quarantine them
--   too once chart-backed cash and MTT questions exist, or once those two
--   modes are placed in maintenance. No other mode drops below its minimum:
--   solo.icm keeps 29 of 20, solo.gto 163 of 20, solo.pro 1,343 of 20, the
--   all-category rosters (daily, arcade, mixed, endless, survival,
--   time-attack, pvp) 6,673, and tournament.nightly 5,878 against the 90 a
--   512-player bracket needs.
--
-- PROOF: run 2026-11-29 inside BEGIN ... ROLLBACK on production:
--   1,161 matches, 1,140 quarantined, 0 already quarantined, 21 kept;
--   servable pool 7,813 -> 6,673; trivia_selector_coverage_v1 built a full
--   roster for all 15 profiles afterwards; no non-strategy category moved.
--
-- IDEMPOTENT: the RPC inserts ON CONFLICT (question_id, reason_code) WHERE
--   released_at IS NULL DO NOTHING, and a quarantined question is no longer
--   servable, so a second run selects 0 rows.
--
-- ABORTS IF THE BANK MOVED: newly selected + already quarantined under this
--   reason must be between 1,100 and 1,180 (1,140 expected), every kept id
--   must still be a servable match, and after the write every roster profile
--   must still fill its question_count.
-- ═══════════════════════════════════════════════════════════════════════

BEGIN;

DO $$
DECLARE
  c_reason  CONSTANT text := 'unverified_action_answer_key';
  c_source  CONSTANT text := 'review';
  c_actor   CONSTANT text := 'migration:20261129230000';
  c_strategy CONSTANT text[] := ARRAY['gto_theory','gto_scenarios',
      'cash_game_situations','mtt_situations','icm_chip_ev'];
  -- Deliberately left servable so solo.cash and solo.mtt can still start.
  v_keep CONSTANT uuid[] := ARRAY[
    -- cash_game_situations (9)
    '21868ad2-2c32-4cb1-a1c1-5c385dc11901'::uuid,
    '799e2990-e828-459a-9c80-e9465317b300'::uuid,
    'bad6939e-00a3-4fa8-a2c6-31a1da4d3713'::uuid,
    '018c90cd-1b8e-4cfd-9eba-4fad6d640740'::uuid,
    '048c8572-cdec-4fca-b15e-f5e39cf9c4df'::uuid,
    '05105f57-8baa-404e-90a6-698e529cc0f3'::uuid,
    '0971a007-d7b9-4589-a0c2-0efb2a4eae4d'::uuid,
    '0ee9b113-22bc-4a65-8f08-aa23c24a2532'::uuid,
    '16d10798-9a76-4d91-b71e-13bcd6fbd864'::uuid,
    -- mtt_situations (12): six unopened short-stack push/fold spots first
    '43499bc9-4733-4a23-90c3-16be9ae1bf07'::uuid,
    '46c7cb85-9ad3-4db8-81ea-f18e3460e843'::uuid,
    '71e8d74b-1246-4e24-a276-7a82f3b28173'::uuid,
    'e96d3560-df95-42fa-9ed1-3893f6fd9378'::uuid,
    '86e0d7ca-388e-4602-9886-d63cb7b53e34'::uuid,
    '3a16ee39-5f2c-4cb9-91df-bcef019eef66'::uuid,
    '865a9f34-6c70-43cf-abdd-8ade09b80935'::uuid,
    'f15b9f95-230f-47ef-a156-9082a33bb407'::uuid,
    '0655641d-a0ee-405f-a744-7fd022cca7fb'::uuid,
    '0c04c5e5-d0f9-459f-8afc-aa5e1ce6dbd6'::uuid,
    '1261b60c-ebf0-4b01-9afd-4630f443b681'::uuid,
    '12c1c344-58d1-4b57-ad95-07694f5eb98e'::uuid
  ];
  v_matches bigint;
  v_targets bigint;
  v_already bigint;
  v_keep_ok bigint;
  v_other_before bigint;
  v_other_after bigint;
  v_done bigint := 0;
  v_left bigint;
  v_res jsonb;
  v_short text;
  r record;
BEGIN
  IF to_regprocedure('public.trivia_quarantine_question_v1(uuid,text,text,text,jsonb)') IS NULL
     OR to_regclass('public.trivia_eligible_question_pool_v1') IS NULL
     OR to_regclass('public.trivia_roster_profiles') IS NULL THEN
    RAISE EXCEPTION 'pre-flight failed: quarantine RPC, eligible pool view or roster profiles missing';
  END IF;

  -- Every servable strategy question that is an action decision.
  CREATE TEMP TABLE trivia_unverified_action_matches ON COMMIT DROP AS
  SELECT q.id, p.category, q.source
    FROM public.trivia_eligible_question_pool_v1 p
    JOIN public.trivia_questions q ON q.id = p.question_id
   WHERE p.category = ANY (c_strategy)
     AND jsonb_typeof(q.options) = 'array'
     AND (SELECT count(*) FROM jsonb_array_elements_text(q.options) o
           WHERE lower(btrim(o)) ~ '(^|[;:,]\s+)((yes|no),?\s+)?(you should (have )?)?((always|only|never|just|simply|mostly|usually)\s+)?(fold|call|check|rais|re-?rais|bet(?!ween|ter)|c-?bet|3-?bet|three-?bet|4-?bet|four-?bet|5-?bet|shov|re-?shov|jam|push|all[- ]?in|go all|move all|limp|open(?![- ]ended)|min-?rais|min-?click|min-?bet|overbet|over-?shov|donk|lead|flat|squeez|iso|overcall|cold[- ]call|snap|slow-?play|barrel|muck|complet|pot-?sized? bet|bluff|probe|defend|x/|[0-9.]+x open)') >= 3
     AND (q.question ~* '\m(you|your|you''re|hero)\M' OR q.question ~* '\mholding\M')
     AND (q.question ~ '[♠♥♦♣]'
          OR q.question ~* '[0-9]\s?(bb|big blinds?)\M'
          OR q.question ~ '\m([AKQJT2-9]{2}[so]|AA|KK|QQ|JJ|TT|99|88|77|66|55|44|33|22|A[KQJT2-9]|K[QJT]|[AKQJT2-9][shdc] ?[AKQJT2-9][shdc])\M'
          OR q.question ~* 'pocket \w+');

  SELECT count(*) INTO v_matches FROM pg_temp.trivia_unverified_action_matches;
  SELECT count(*) INTO v_targets FROM pg_temp.trivia_unverified_action_matches m
   WHERE NOT (m.id = ANY (v_keep));
  SELECT count(*) INTO v_keep_ok FROM pg_temp.trivia_unverified_action_matches m
   WHERE m.id = ANY (v_keep);
  SELECT count(*) INTO v_already FROM public.trivia_question_quarantine
   WHERE reason_code = c_reason AND released_at IS NULL;
  SELECT count(*) INTO v_other_before FROM public.trivia_eligible_question_pool_v1 p
   WHERE NOT (p.category = ANY (c_strategy));

  IF v_keep_ok <> cardinality(v_keep) THEN
    RAISE EXCEPTION 'aborted: only % of the % kept questions are still servable action decisions; the bank moved, re-derive the keep list',
      v_keep_ok, cardinality(v_keep);
  END IF;
  IF v_targets + v_already NOT BETWEEN 1100 AND 1180 THEN
    RAISE EXCEPTION 'aborted: % selected + % already quarantined is outside 1100..1180 (1140 expected); the bank moved',
      v_targets, v_already;
  END IF;

  FOR r IN SELECT m.id, m.category, m.source FROM pg_temp.trivia_unverified_action_matches m
            WHERE NOT (m.id = ANY (v_keep)) ORDER BY m.id LOOP
    v_res := public.trivia_quarantine_question_v1(r.id, c_reason, c_source, c_actor,
      jsonb_build_object(
        'migration', '20261129230000_trivia_quarantine_unverified_action_decisions',
        'classifier', 'action_menu_v1',
        'rule', 'an action decision may only be graded against solver or computed-chart data',
        'category', r.category,
        'question_source', r.source));
    IF coalesce((v_res ->> 'success')::boolean, false) IS NOT TRUE THEN
      RAISE EXCEPTION 'quarantine refused for %: %', r.id, v_res;
    END IF;
    v_done := v_done + 1;
  END LOOP;

  -- Nothing but the kept list may still be a servable action decision.
  SELECT count(*) INTO v_left
    FROM pg_temp.trivia_unverified_action_matches m
    JOIN public.trivia_eligible_question_pool_v1 p ON p.question_id = m.id
   WHERE NOT (m.id = ANY (v_keep));
  IF v_left <> 0 THEN
    RAISE EXCEPTION 'post-check failed: % selected questions are still servable', v_left;
  END IF;

  -- Nothing outside the strategy categories moved.
  SELECT count(*) INTO v_other_after FROM public.trivia_eligible_question_pool_v1 p
   WHERE NOT (p.category = ANY (c_strategy));
  IF v_other_after <> v_other_before THEN
    RAISE EXCEPTION 'post-check failed: non-strategy servable pool moved from % to %', v_other_before, v_other_after;
  END IF;

  -- No roster may fall below the count trivia_build_roster_v1 demands.
  SELECT string_agg(z.profile_id || ' ' || z.n || '/' || z.question_count, ', ' ORDER BY z.profile_id)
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

  RAISE NOTICE 'unverified_action_answer_key: % servable matches, % quarantined now, % already quarantined, % kept',
    v_matches, v_done, v_already, v_keep_ok;
END $$;

COMMIT;

-- ═══════════════════════════════════════════════════════════════════════
-- ROLLBACK (releases every quarantine this migration created; history kept)
-- ═══════════════════════════════════════════════════════════════════════
/*
BEGIN;
SELECT public.trivia_release_question_quarantine_v1(
         id, 'rollback:20261129230000', 'unverified_action_answer_key quarantine reverted')
  FROM public.trivia_question_quarantine
 WHERE reason_code = 'unverified_action_answer_key'
   AND created_by = 'migration:20261129230000'
   AND released_at IS NULL;
COMMIT;
*/
