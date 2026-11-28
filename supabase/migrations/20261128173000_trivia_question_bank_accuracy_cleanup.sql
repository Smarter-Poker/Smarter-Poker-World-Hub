-- ═══════════════════════════════════════════════════════════════════════
-- 20261128173000_trivia_question_bank_accuracy_cleanup.sql
-- ═══════════════════════════════════════════════════════════════════════
-- TIER:        2 (data only: no DDL, no function, no policy change)
-- AUTHOR:      Antigravity agent (trivia question bank accuracy cleanup, 2026-11-28)
-- AFFECTS:     public.trivia_questions (quality_score, daily_date, engine_metadata,
--              question, explanation, updated_at)
-- IRREVERSIBLE: no (every demoted row records demoted_reason, demoted_at, and
--               demoted_prior_quality_score in engine_metadata; grammar-normalized
--               rows retain prior question/explanation text in
--               public.trivia_question_revisions via trg_trivia_capture_question_revision_v1)
--
-- WHY:
--   Live Trivia audit on 2026-11-28 identified 6,994 active (quality_score >= 6)
--   questions containing severe accuracy or poker-logic defects:
--   - 6,403 source = 'deterministic' rows: repetitive contextless BB vs BTN /
--     BTN vs BB river pot 30BB stubs with bogus or inverted solver lines, coin-flip
--     mixes, and zero prior street action.
--   - 225 source = 'cron-generate:grok-3-mini' rows in gto_scenarios: AI-corrupted
--     spots with ambiguous hero seats, arbitrary % frequency guesses, impossible
--     seat orders, caller c-bets, and IP check-calls.
--   - Additional rows across the 5 strategy categories (cash_game_situations,
--     gto_scenarios, gto_theory, icm_chip_ev, mtt_situations) exhibiting impossible
--     preflop seat order, impossible BTN IP check-calls, preflop callers asked about
--     their own c-bet, arbitrary exact solver frequency guesses, raising after a
--     check, contradictory hero hand statements, river outs hallucinations,
--     unlabeled Stacks: lists missing Hero's stack, fake non-standard tournament
--     blinds (e.g. 550/1100), or missing closing question marks.
--   - 150 surviving active rows used non-standard poker grammar ("in BTN" /
--     "in the BTN") instead of "on the Button".
--
-- HOW:
--   1. Pre-flight: verify public.trivia_questions columns and the serving view
--      public.trivia_eligible_questions_serving_v1 exist with expected types.
--   2. Demote all currently active (quality_score >= 6) rows matching any broken
--      class above by setting quality_score = 4, daily_date = NULL, updated_at = now(),
--      and tagging engine_metadata with demoted_reason, demoted_at, and
--      demoted_prior_quality_score. Idempotent: re-running touches 0 rows because
--      demoted rows no longer satisfy quality_score >= 6.
--   3. Normalize surviving active (quality_score >= 6) rows by replacing
--      \yin (?:the )?BTN\y with 'on the Button' (case-insensitive) in question
--      and explanation. Idempotent: normalized rows no longer match the pattern.
--   4. Post-apply: assert 0 active deterministic rows, 0 active grok-3-mini
--      gto_scenarios rows, 0 active rows with fake blind 550/1100, 0 active rows
--      matching \yin (?:the )?BTN\y, and all 10 categories retain >= 150 rows in
--      public.trivia_eligible_questions_serving_v1.
--
-- PROOF: the same demotion + normalization + post-apply check ran inside
--   BEGIN ... ROLLBACK on 2026-11-28 at 17:45 UTC via supabase db query --linked:
--   it demoted 6,994 rows, normalized 150 rows, verified 0 remaining deterministic /
--   grok-3-mini gto_scenarios / 550/1100 / in-BTN rows, and confirmed all 10
--   categories in public.trivia_eligible_questions_serving_v1 stayed >= 170
--   (min: gto_scenarios = 170; cash_game_situations = 456; gto_theory = 253;
--   icm_chip_ev = 211; mtt_situations = 414; non-strategy categories unchanged).
--   No question_fingerprint or trivia_question_curation collisions occurred.
-- ═══════════════════════════════════════════════════════════════════════

BEGIN;

DO $$
DECLARE
  v_missing text;
BEGIN
  SELECT string_agg(req.col || ' (' || req.dtype || ')', ', ' ORDER BY req.col)
    INTO v_missing
  FROM (
    VALUES
      ('category', 'text'),
      ('daily_date', 'date'),
      ('engine_metadata', 'jsonb'),
      ('explanation', 'text'),
      ('quality_score', 'integer'),
      ('question', 'text'),
      ('source', 'text'),
      ('updated_at', 'timestamp with time zone')
  ) AS req(col, dtype)
  WHERE NOT EXISTS (
    SELECT 1
    FROM information_schema.columns c
    WHERE c.table_schema = 'public'
      AND c.table_name = 'trivia_questions'
      AND c.column_name = req.col
      AND c.data_type = req.dtype
  );

  IF v_missing IS NOT NULL THEN
    RAISE EXCEPTION 'pre-flight failed: public.trivia_questions missing expected column(s): %', v_missing;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM information_schema.views
    WHERE table_schema = 'public'
      AND table_name = 'trivia_eligible_questions_serving_v1'
  ) THEN
    RAISE EXCEPTION 'pre-flight failed: view public.trivia_eligible_questions_serving_v1 not found';
  END IF;
END $$;

DO $$
DECLARE
  v_demoted bigint := 0;
  v_normalized bigint := 0;
  v_rem_deterministic bigint := 0;
  v_rem_grok_gto bigint := 0;
  v_rem_fake_550 bigint := 0;
  v_rem_in_btn bigint := 0;
  v_cat_count integer := 0;
  v_min_cat_count bigint := 0;
  v_min_cat_name text := NULL;
BEGIN
  -- 1. Demote broken active trivia rows (quality_score >= 6 -> 4, daily_date = NULL).
  WITH classified AS (
    SELECT
      id,
      CASE
        WHEN source = 'deterministic'
          THEN 'deterministic_stub'
        WHEN source = 'cron-generate:grok-3-mini' AND category = 'gto_scenarios'
          THEN 'grok_gto_scenarios_corrupted'
        WHEN category IN ('cash_game_situations', 'gto_scenarios', 'gto_theory', 'icm_chip_ev', 'mtt_situations')
         AND (
           (question ~* 'in (the )?(HJ|MP|UTG|EP|LJ)\y' AND question ~* '\y(CO|BTN|SB)\s+opens')
           OR (question ~* 'in (the )?CO\y' AND question ~* '\y(BTN|SB)\s+opens')
           OR (question ~* 'in (the )?BTN\y' AND question ~* '\ySB\s+opens')
           OR (question ~* '\y(BTN|CO)\s+opens.*\y(HJ|MP|UTG|LJ|EP)\s+calls')
           OR (question ~* '\yBTN\s+opens.*\yCO\s+calls')
           OR (question ~* '\yHJ\s+opens.*\y(MP|UTG|EP)\s+calls')
           OR (question ~* '\ySB\s+opens.*\y(BTN|CO|HJ|MP|UTG|LJ)\s+calls')
         )
          THEN 'impossible_preflop_seat_order'
        WHEN category IN ('cash_game_situations', 'gto_scenarios', 'gto_theory', 'icm_chip_ev', 'mtt_situations')
         AND question ~* 'BTN\s+(calls|flats|limps|holds).*check-?call'
          THEN 'impossible_ip_check_call'
        WHEN category IN ('cash_game_situations', 'gto_scenarios', 'gto_theory', 'icm_chip_ev', 'mtt_situations')
         AND question ~* 'and\s+(you|hero|BTN|BB|SB|CO|HJ|MP|UTG)\s+calls?.*(delayed )?c-?bet'
          THEN 'caller_asked_about_cbet'
        WHEN category IN ('cash_game_situations', 'gto_scenarios', 'gto_theory', 'icm_chip_ev', 'mtt_situations')
         AND question ~* 'which\s+(mixed\s+|calling\s+|betting\s+|river\s+betting\s+|bluff|check-?raise\s+)?frequency|solver-optimal.*frequency|what is (the )?gto.*frequency'
          THEN 'arbitrary_solver_frequency'
        WHEN category IN ('cash_game_situations', 'gto_scenarios', 'gto_theory', 'icm_chip_ev', 'mtt_situations')
         AND question ~* 'checks?[,;.].*bluff-?raise'
          THEN 'raise_after_check'
        WHEN category IN ('cash_game_situations', 'gto_scenarios', 'gto_theory', 'icm_chip_ev', 'mtt_situations')
         AND question ~* 'holds?\s+[2-9TJQKA][shdc]'
         AND question ~* 'which hand is'
          THEN 'contradictory_hero_hand'
        WHEN category IN ('cash_game_situations', 'gto_scenarios', 'gto_theory', 'icm_chip_ev', 'mtt_situations')
         AND question ~* '\yriver\y'
         AND coalesce(explanation, '') ~* '\y[0-9]+\s+(clean\s+)?outs\y'
          THEN 'river_outs_hallucination'
        WHEN category IN ('cash_game_situations', 'gto_scenarios', 'gto_theory', 'icm_chip_ev', 'mtt_situations')
         AND question ~* 'Stacks:'
         AND NOT (
           question ~* '(hero|you)\s*(\([0-9]+BB\)|has\s+[0-9]+BB|with\s+[0-9]+BB|[0-9]+BB)'
           OR question ~* '[0-9]+BB\s+effective'
         )
          THEN 'unlabeled_stacks_missing_hero'
        WHEN category IN ('cash_game_situations', 'gto_scenarios', 'gto_theory', 'icm_chip_ev', 'mtt_situations')
         AND question ~* 'Blinds\s+(125/250|175/350|225/450|275/550|350/700|450/900|550/1100|650/1300|700/1400|750/1500|850/1700|900/1800|950/1900|1100/2200|1250/2500|1300/2600|1400/2800|1600/3200|1700/3400|1750/3500|1800/3600|1900/3800|2200/4400|2400/4800|3500/7000|4500/9000|5500/11000|6500/13000|7000/14000|7500/15000)'
          THEN 'fake_tournament_blinds'
        WHEN category IN ('cash_game_situations', 'gto_scenarios', 'gto_theory', 'icm_chip_ev', 'mtt_situations')
         AND question !~ '\?'
          THEN 'missing_question_mark'
        ELSE NULL
      END AS demoted_reason
    FROM public.trivia_questions
    WHERE quality_score >= 6
  )
  UPDATE public.trivia_questions AS q
  SET
    quality_score = 4,
    daily_date = NULL,
    engine_metadata = COALESCE(q.engine_metadata, '{}'::jsonb) || jsonb_build_object(
      'demoted_reason', c.demoted_reason,
      'demoted_at', now(),
      'demoted_prior_quality_score', q.quality_score
    ),
    updated_at = now()
  FROM classified AS c
  WHERE q.id = c.id
    AND c.demoted_reason IS NOT NULL;
  GET DIAGNOSTICS v_demoted = ROW_COUNT;

  -- 2. Normalize bad poker grammar ("in BTN" / "in the BTN" -> "on the Button")
  --    across all surviving active rows.
  UPDATE public.trivia_questions
  SET
    question = regexp_replace(question, '\yin (?:the )?BTN\y', 'on the Button', 'gi'),
    explanation = CASE
      WHEN explanation IS NOT NULL
        THEN regexp_replace(explanation, '\yin (?:the )?BTN\y', 'on the Button', 'gi')
      ELSE NULL
    END,
    updated_at = now()
  WHERE quality_score >= 6
    AND (
      question ~* '\yin (?:the )?BTN\y'
      OR coalesce(explanation, '') ~* '\yin (?:the )?BTN\y'
    );
  GET DIAGNOSTICS v_normalized = ROW_COUNT;

  -- 3. Post-apply assertions.
  SELECT
    count(*) FILTER (WHERE source = 'deterministic'),
    count(*) FILTER (WHERE source = 'cron-generate:grok-3-mini' AND category = 'gto_scenarios'),
    count(*) FILTER (WHERE question ~* '550/1100'),
    count(*) FILTER (WHERE question ~* '\yin (?:the )?BTN\y' OR coalesce(explanation, '') ~* '\yin (?:the )?BTN\y')
  INTO v_rem_deterministic, v_rem_grok_gto, v_rem_fake_550, v_rem_in_btn
  FROM public.trivia_questions
  WHERE quality_score >= 6;

  IF v_rem_deterministic <> 0 THEN
    RAISE EXCEPTION 'post-apply assertion failed: % active deterministic rows remain', v_rem_deterministic;
  END IF;

  IF v_rem_grok_gto <> 0 THEN
    RAISE EXCEPTION 'post-apply assertion failed: % active grok-3-mini gto_scenarios rows remain', v_rem_grok_gto;
  END IF;

  IF v_rem_fake_550 <> 0 THEN
    RAISE EXCEPTION 'post-apply assertion failed: % active rows with fake blind 550/1100 remain', v_rem_fake_550;
  END IF;

  IF v_rem_in_btn <> 0 THEN
    RAISE EXCEPTION 'post-apply assertion failed: % active rows with in BTN grammar remain', v_rem_in_btn;
  END IF;

  SELECT count(*), min(cnt)
    INTO v_cat_count, v_min_cat_count
  FROM (
    SELECT category, count(*) AS cnt
    FROM public.trivia_eligible_questions_serving_v1
    GROUP BY category
  ) s;

  SELECT category
    INTO v_min_cat_name
  FROM (
    SELECT category, count(*) AS cnt
    FROM public.trivia_eligible_questions_serving_v1
    GROUP BY category
    ORDER BY cnt ASC, category ASC
    LIMIT 1
  ) s;

  IF v_cat_count <> 10 THEN
    RAISE EXCEPTION 'post-apply assertion failed: expected 10 serving categories, found %', v_cat_count;
  END IF;

  IF v_min_cat_count IS NULL OR v_min_cat_count < 150 THEN
    RAISE EXCEPTION 'post-apply assertion failed: serving category % dropped below 150 rows (%)', coalesce(v_min_cat_name, 'unknown'), coalesce(v_min_cat_count, 0);
  END IF;

  RAISE NOTICE 'demoted % broken trivia rows; normalized % BTN grammar rows; all % serving categories >= 150 rows (min: % = %)',
    v_demoted, v_normalized, v_cat_count, v_min_cat_name, v_min_cat_count;
END $$;

COMMIT;

-- ═══════════════════════════════════════════════════════════════════════
-- ROLLBACK (not recommended: restores accuracy-defective trivia questions)
-- ═══════════════════════════════════════════════════════════════════════
-- BEGIN;
-- UPDATE public.trivia_questions
-- SET
--   quality_score = COALESCE((engine_metadata->>'demoted_prior_quality_score')::integer, 7),
--   engine_metadata = engine_metadata - 'demoted_reason' - 'demoted_at' - 'demoted_prior_quality_score',
--   updated_at = now()
-- WHERE quality_score = 4
--   AND engine_metadata ? 'demoted_reason'
--   AND engine_metadata->>'demoted_reason' IN (
--     'deterministic_stub',
--     'grok_gto_scenarios_corrupted',
--     'impossible_preflop_seat_order',
--     'impossible_ip_check_call',
--     'caller_asked_about_cbet',
--     'arbitrary_solver_frequency',
--     'raise_after_check',
--     'contradictory_hero_hand',
--     'river_outs_hallucination',
--     'unlabeled_stacks_missing_hero',
--     'fake_tournament_blinds',
--     'missing_question_mark'
--   );
-- COMMIT;
