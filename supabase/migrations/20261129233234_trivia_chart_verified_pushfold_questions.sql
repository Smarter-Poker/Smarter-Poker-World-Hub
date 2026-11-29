-- ═══════════════════════════════════════════════════════════════════════
-- 20261130001000_trivia_chart_verified_pushfold_questions.sql
-- ═══════════════════════════════════════════════════════════════════════
-- TIER:        2 (data only: no DDL, no function, no policy change; one
--              ON COMMIT DROP temporary table)
-- AFFECTS:     public.trivia_questions (INSERT only, source
--              'chart-nash-pushfold-v2'); through the table's own triggers
--              public.trivia_question_revisions and trivia_question_curation;
--              public.trivia_question_reviews through
--              public.trivia_record_question_review_v1;
--              public.trivia_question_quarantine through
--              public.trivia_quarantine_question_v1.
-- IRREVERSIBLE: no. See ROLLBACK at the foot.
--
-- WHY:
--   Owner rule: a poker action decision may only be graded against solver or
--   computed-chart data. 20261129212432 quarantined the unverified action
--   decisions and left 12 of them servable in mtt_situations only so the solo
--   "MTT Scenarios" mode kept its 20 questions. This file replaces them with
--   questions whose answer key IS a row of public.memory_charts_gold, built in
--   SQL from the chart so no answer is typed by hand, and then quarantines
--   those 12.
--
-- SOURCE CHARTS (installed 2026-11-29):
--   'Tournament_bba'       exact two-player push/fold equilibrium, 1 BB
--                          big-blind ante: small blind jams or folds when
--                          folded to (SB / fold_to_hero), big blind calls or
--                          folds against that jam (BB / sb_push).
--   'Tournament_9max_bba'  nine-handed first-in jam charts, UTG to BTN, 1 BB
--                          big-blind ante, solved with overcalls and three-way
--                          all-in equity; a third caller is ignored (under 1%
--                          of jams in every installed chart). The explanation
--                          of every nine-handed question says so.
--   Both are chip EV. Stacks are quoted before blinds and ante are posted,
--   which is how every question states them.
--
-- SELECTION (deterministic, no random()):
--   * stack_depth 5 to 12 BB only: jam-or-fold is a fair stand-in for real
--     play only at short stacks.
--   * pure hands only: the action frequency is exactly 1 (always) or exactly
--     0 (never) and fold is its complement. A mixed or unstable hand (stored
--     between 0.11 and 0.89) is never asked. Only explicit chart entries are
--     used; a hand absent from a matrix is never asked.
--   * per chart, at most one hand from each of four groups, the first by
--     md5(chart_id || hand):
--       edge jam   pure 1 whose next hand down is an explicit pure 0   hard
--       other jam  pure 1                                              easy
--       edge fold  explicit pure 0 whose next hand up is a pure 1      hard
--       other fold explicit pure 0 (the charts store only the folds
--                  nearest the threshold)                              medium
--     "Next hand down / up" is the same hand one kicker lower / higher (one
--     pair lower / higher for a pair). So at most 2 questions per (chart,
--     answer) and the bank is half jam-or-call, half fold.
--   * category mtt_situations ONLY. These are tournament charts with an ante;
--     no verified cash-game data exists, so nothing is written to
--     cash_game_situations and the 9 unverified cash questions that
--     20261129212432 kept are left exactly as they are.
--
-- TWO OPTIONS, NOT FOUR:
--   Every other servable question has four options. The charts decide exactly
--   two lines (jam or fold; call or fold), so a third and fourth option
--   ("min-raise", "limp") would be a line no data here evaluates. Two options
--   are supported end to end: trivia_question_structure_ok_v1 accepts 2 to 6,
--   the session and tournament routes accept 2 or more, the answer buttons
--   are lettered from the option count, and horse plans read option_count.
--   The cost is a 50% blind-guess rate on these questions.
--
-- HOW A QUESTION BECOMES SERVABLE (nothing is bypassed):
--   1. INSERT into trivia_questions with quality_score 9 (policy 1 needs 7)
--      and audit_verified NULL. trg_trivia_capture_question_revision_v1
--      writes the revision (structure check, reading words, min timer) and
--      the curation row with trivia_default_modes_v1('mtt_situations'), the
--      modes every existing mtt_situations question serves in.
--   2. Each STORED row is re-read against its chart (hand, action, depth).
--      Only on agreement is public.trivia_record_question_review_v1 called
--      (reviewer_kind 'system', the RPC's evidence-verdict form 'human/1',
--      evidence = the chart reference). The RPC sets audit_verified and
--      writes the review record. Any disagreement aborts the migration.
--
-- IDEMPOTENT: id = md5('chart-nash-pushfold-v2:' || chart_id || ':' || hand)
--   as a uuid and INSERT ... ON CONFLICT (id) DO NOTHING; a row already
--   verified is not reviewed again; a question already quarantined under
--   unverified_action_answer_key is not quarantined again.
--
-- THE BANK MOVED WHILE THIS WAS WRITTEN (2026-11-29 23:16:38 UTC):
--   a separate audit quarantined 4,654 questions in one transaction. The
--   servable pool fell from 6,673 to 2,012 and three solo rosters were left
--   below their 20-question minimum before this file runs: solo.mtt 11,
--   solo.cash 13, solo.icm 6. Ten of the 12 kept MTT questions were among
--   them. This file therefore (a) quarantines all 12 under
--   unverified_action_answer_key whether or not they are servable, so
--   releasing the audit quarantine cannot bring an unverified action decision
--   back, and (b) asserts every roster that draws on mtt_situations fills.
--   solo.cash and solo.icm draw on categories this file cannot touch; they
--   are reported in the NOTICE, not asserted.
--
-- PROOF: run 2026-11-29 23:3x UTC inside BEGIN ... ROLLBACK on production:
--   184 questions from 46 charts (92 jam or call, 92 fold; 46 easy, 46
--   medium, 92 hard; 32 each SB / BB / BTN, 16 each UTG / MP / MP+1 / CO,
--   12 each UTG+1 / HJ); 184 inserted, 184 revisions, 184 reviews, 184
--   servable, min timer 14 to 16 s (nightly allows 20); 12 quarantine rows;
--   mtt_situations servable 11 -> 193, cash 13 -> 13, icm 6 -> 6, gto_theory
--   13 -> 13; pool 2,012 -> 2,194. Independent join of every stored row to
--   its chart: 0 mismatches, 0 outside 5-12 BB, 0 mixed.
--   trivia_selector_coverage_v1 afterwards: solo.mtt builds 20 of 20,
--   tournament.nightly 10 of 10, solo.gto 20 of 20, every all-category
--   roster fills; solo.cash 13 of 20 and solo.icm 6 of 20 as before.
--   Second run in the same transaction: 0 inserted, 0 reviews, 0 quarantined.
-- ═══════════════════════════════════════════════════════════════════════

BEGIN;

DO $$
DECLARE
c_src CONSTANT text := 'chart-nash-pushfold-v2';
c_actor CONSTANT text := 'migration:20261130001000';
-- The 12 unverified mtt_situations questions that 20261129212432 left servable.
v_keep CONSTANT uuid[] := '{
  43499bc9-4733-4a23-90c3-16be9ae1bf07,46c7cb85-9ad3-4db8-81ea-f18e3460e843,
  71e8d74b-1246-4e24-a276-7a82f3b28173,e96d3560-df95-42fa-9ed1-3893f6fd9378,
  86e0d7ca-388e-4602-9886-d63cb7b53e34,3a16ee39-5f2c-4cb9-91df-bcef019eef66,
  865a9f34-6c70-43cf-abdd-8ade09b80935,f15b9f95-230f-47ef-a156-9082a33bb407,
  0655641d-a0ee-405f-a744-7fd022cca7fb,0c04c5e5-d0f9-459f-8afc-aa5e1ce6dbd6,
  1261b60c-ebf0-4b01-9afd-4630f443b681,12c1c344-58d1-4b57-ad95-07694f5eb98e}';
v_n int; v_jam int; v_ins int; v_ok int := 0; v_bad int := 0; v_mtt int; v_quar int := 0;
v_res jsonb; v_short text; v_low text; r record;
BEGIN
-- 1. Generate every question from the charts (see SELECTION in the header).
CREATE TEMP TABLE trivia_chart_pushfold_v2 ON COMMIT DROP AS
WITH e AS (
  SELECT c.chart_id, c.game_type, c.stack_depth d, c.hero_position seat, c.villain_action va,
    h.key hand, c.hand_matrix m, a.act, (h.value ->> a.act)::numeric f,
    left(h.key, length(h.key) - 2) hi, right(h.key, 2) lo
  FROM public.memory_charts_gold c
  CROSS JOIN LATERAL (SELECT CASE c.hero_position WHEN 'BB' THEN 'call' ELSE 'push' END act) a
  CROSS JOIN LATERAL jsonb_each(c.hand_matrix) h
  WHERE c.stack_depth BETWEEN 5 AND 12
    AND (c.game_type = 'Tournament_9max_bba' AND c.villain_action = 'fold_to_hero'
         AND c.hero_position IN ('UTG','UTG+1','MP','MP+1','HJ','CO','BTN')
      OR c.game_type = 'Tournament_bba' AND (c.hero_position, c.villain_action)
         IN (('SB','fold_to_hero'), ('BB','sb_push')))
    AND h.key ~ '^([AKQJT2-9])\1$|^[AKQJT2-9]{2}[so]$'
    AND (h.value ->> a.act)::numeric IN (0, 1)
    AND (h.value ->> a.act)::numeric + (h.value ->> 'fold')::numeric = 1
), g AS (
  SELECT e.*, CASE WHEN e.f = 1
      THEN (e.m -> (e.hi || translate(e.lo, 'AKQJT98765432', 'KQJT98765432')) ->> e.act)::numeric = 0
      ELSE (e.m -> (e.hi || translate(e.lo, 'KQJT98765432', 'AKQJT9876543')) ->> e.act)::numeric = 1
    END IS TRUE edge,
    CASE WHEN e.hi = '' THEN 'pocket ' || e.hand
      ELSE left(e.hand, 2) || CASE right(e.hand, 1) WHEN 's' THEN ' suited' ELSE ' offsuit' END END hn,
    CASE WHEN e.f = 0 THEN 'fold' WHEN e.act = 'call' THEN 'call' ELSE 'jam' END ans
  FROM e
), k AS (
  SELECT g.*, row_number() OVER (PARTITION BY g.chart_id, g.f, g.edge
    ORDER BY md5(g.chart_id::text || g.hand)) rn
  FROM g
)
SELECT md5(c_src || ':' || k.chart_id || ':' || k.hand)::uuid id,
  k.chart_id, k.game_type, k.d, k.seat, k.va, k.hand, k.act, k.f, k.edge,
  CASE WHEN k.edge THEN 'hard' WHEN k.f = 1 THEN 'easy' ELSE 'medium' END difficulty,
  format(CASE k.seat
      WHEN 'SB' THEN 'Tournament chip-EV spot: 1 BB big-blind ante, you and the big blind each started the hand with %1$s BB. It is folded to you in the small blind with %2$s. Jam all-in or fold?'
      WHEN 'BB' THEN 'Tournament chip-EV spot: 1 BB big-blind ante, you and the small blind each started the hand with %1$s BB. It is folded to the small blind, who moves all-in. You hold %2$s in the big blind. Call or fold?'
      ELSE 'Tournament chip-EV spot: nine-handed, 1 BB big-blind ante, every player started the hand with %1$s BB. You are first in from %3$s (%4$s players behind) with %2$s. Jam all-in or fold?' END,
    k.d, k.hn, s.phrase, s.behind) question,
  jsonb_build_array(CASE k.act WHEN 'call' THEN 'Call' ELSE 'Jam all-in' END, 'Fold') options,
  format(CASE k.game_type WHEN 'Tournament_bba'
      THEN 'Exact two-player push/fold equilibrium (chip EV, 1 BB big-blind ante, %1$s BB): %2$s is a pure %3$s %4$s.'
      ELSE 'Computed push/fold equilibrium (chip EV, 1 BB big-blind ante, nine-handed, %1$s BB): %2$s is a pure %3$s first in from %4$s. Model: jam or fold with overcalls and three-way all-in equity; a possible third caller is ignored, which affects under 1%% of jams.' END,
    k.d, k.hn, k.ans, s.phrase)
  || CASE WHEN k.edge THEN ' This hand sits right at the edge of the range.' ELSE '' END
  || ' No ICM or payout pressure is modelled.' explanation
FROM k
JOIN (VALUES ('UTG','under the gun',8), ('UTG+1','under the gun +1',7), ('MP','middle position',6),
    ('MP+1','middle position +1',5), ('HJ','the hijack',4), ('CO','the cutoff',3), ('BTN','the button',2),
    ('SB','from the small blind',1), ('BB','in the big blind against the small blind''s jam',0)
  ) s(seat, phrase, behind) ON s.seat = k.seat
WHERE k.rn = 1;

SELECT count(*), count(*) FILTER (WHERE f = 1) INTO v_n, v_jam FROM pg_temp.trivia_chart_pushfold_v2;
IF v_n NOT BETWEEN 150 AND 250 OR v_jam * 2 NOT BETWEEN v_n - 20 AND v_n + 20 THEN
  RAISE EXCEPTION 'aborted: % questions, % jam or call', v_n, v_jam;
END IF;

-- 2. Insert. The table's own trigger writes the revision and the curation row with the
--    default modes of mtt_situations. audit_verified is left NULL for step 3.
INSERT INTO public.trivia_questions (id, category, difficulty, question, options, correct_index,
  explanation, subcategory, theme, quality_score, source, engine_metadata)
SELECT t.id, 'mtt_situations', t.difficulty, t.question, t.options, CASE WHEN t.f = 1 THEN 0 ELSE 1 END,
  t.explanation, 'Short stack push/fold (chart-verified)', 'tournament_play', 9, c_src,
  jsonb_build_object('source_table', 'memory_charts_gold', 'chart_id', t.chart_id,
    'game_type', t.game_type, 'stack_depth', t.d, 'seat', t.seat, 'villain_action', t.va,
    'hand', t.hand, 'action', t.act, 'frequency', t.f, 'threshold_edge', t.edge)
FROM pg_temp.trivia_chart_pushfold_v2 t
ON CONFLICT (id) DO NOTHING;
GET DIAGNOSTICS v_ins = ROW_COUNT;

-- 3. Re-read the chart for every STORED question; only a matching key is marked verified,
--    through the review RPC (which also writes the review record).
FOR r IN
  SELECT q.id, q.audit_verified, cu.current_revision_id rev, q.engine_metadata em,
    (c.stack_depth BETWEEN 5 AND 12
     AND (c.hand_matrix -> (q.engine_metadata ->> 'hand') ->> (q.engine_metadata ->> 'action'))::numeric
         = CASE q.options ->> q.correct_index WHEN 'Fold' THEN 0
             WHEN CASE c.hero_position WHEN 'BB' THEN 'Call' ELSE 'Jam all-in' END THEN 1 END
     AND q.question LIKE '% ' || c.stack_depth || ' BB.%') IS TRUE ok
  FROM public.trivia_questions q
  LEFT JOIN public.trivia_question_curation cu ON cu.question_id = q.id
  LEFT JOIN public.memory_charts_gold c ON c.chart_id = (q.engine_metadata ->> 'chart_id')::uuid
  WHERE q.source = c_src
LOOP
  IF NOT r.ok THEN v_bad := v_bad + 1; CONTINUE; END IF;
  v_ok := v_ok + 1;
  IF r.audit_verified IS NULL THEN
    v_res := public.trivia_record_question_review_v1(NULL, r.id, r.rev, c_actor, 'system', NULL, NULL,
      'human/1', jsonb_build_object('verdict', 'verified', 'method', 'chart re-read', 'chart', r.em));
    IF v_res ->> 'effect' IS DISTINCT FROM 'verified' THEN
      RAISE EXCEPTION 'review refused for %: %', r.id, v_res;
    END IF;
  END IF;
END LOOP;
IF v_bad <> 0 OR v_ok <> v_n THEN
  RAISE EXCEPTION 'aborted: % disagree with their chart, % of % agree', v_bad, v_ok, v_n;
END IF;

SELECT count(*) INTO v_ok FROM public.trivia_eligible_question_pool_v1 p
  JOIN pg_temp.trivia_chart_pushfold_v2 t ON t.id = p.question_id
 WHERE p.min_timer_seconds <= 20 AND p.modes @> ARRAY['mtt','gto','tournaments','pvp','daily'];
IF v_ok <> v_n THEN
  RAISE EXCEPTION 'aborted: only % of % chart questions are servable', v_ok, v_n;
END IF;

-- 4. The chart questions hold the MTT pool now: quarantine the 12 unverified ones kept for it,
--    servable or not, so releasing some other quarantine can never bring one back.
FOR r IN SELECT q.id FROM public.trivia_questions q
          WHERE q.id = ANY (v_keep) AND q.category = 'mtt_situations'
            AND NOT EXISTS (SELECT 1 FROM public.trivia_question_quarantine x WHERE x.question_id = q.id
                  AND x.reason_code = 'unverified_action_answer_key' AND x.released_at IS NULL) LOOP
  v_res := public.trivia_quarantine_question_v1(r.id, 'unverified_action_answer_key', 'review', c_actor,
    jsonb_build_object('migration', c_actor, 'replaced_by', c_src,
      'rule', 'an action decision may only be graded against solver or computed-chart data'));
  IF (v_res ->> 'success')::boolean IS NOT TRUE THEN
    RAISE EXCEPTION 'quarantine refused for %: %', r.id, v_res;
  END IF;
  v_quar := v_quar + 1;
END LOOP;

-- 5. Post-checks. Nothing outside mtt_situations (never the cash category). Every roster that
--    draws on mtt_situations fills; the others cannot be changed by this file and are only reported.
SELECT count(*) INTO v_mtt FROM public.trivia_eligible_question_pool_v1 WHERE category = 'mtt_situations';
IF EXISTS (SELECT 1 FROM public.trivia_questions WHERE source = c_src AND category <> 'mtt_situations') THEN
  RAISE EXCEPTION 'post-check failed: a chart question is outside mtt_situations';
END IF;
SELECT string_agg(z.t, ', ') FILTER (WHERE z.mtt), string_agg(z.t, ', ') FILTER (WHERE NOT z.mtt)
  INTO v_short, v_low
  FROM (SELECT 'mtt_situations' = ANY (rp.categories) mtt, rp.question_count qc,
          (SELECT count(*) FROM public.trivia_eligible_question_pool_v1 p
            WHERE rp.mode = ANY (p.modes) AND p.category = ANY (rp.categories)
              AND (rp.per_question_seconds IS NULL OR p.min_timer_seconds <= rp.per_question_seconds)) n,
          rp.profile_id t
        FROM public.trivia_roster_profiles rp) z
 WHERE z.n < z.qc;
IF v_short IS NOT NULL THEN
  RAISE EXCEPTION 'post-check failed: roster below minimum: %', v_short;
END IF;

RAISE NOTICE '%: % generated (% jam or call), % inserted, % kept quarantined, mtt servable %; short rosters not touched here: %',
  c_src, v_n, v_jam, v_ins, v_quar, v_mtt, coalesce(v_low, 'none');
END $$;

COMMIT;

-- ═══════════════════════════════════════════════════════════════════════
-- ROLLBACK (history kept: the questions are quarantined, never deleted, and
-- the 12 kept questions are released from this file's quarantine only)
-- ═══════════════════════════════════════════════════════════════════════
/*
BEGIN;
SELECT public.trivia_quarantine_question_v1(id, 'chart_pushfold_v2_reverted', 'review',
         'rollback:20261130001000', '{}'::jsonb)
  FROM public.trivia_questions WHERE source = 'chart-nash-pushfold-v2';
SELECT public.trivia_release_question_quarantine_v1(
         id, 'rollback:20261130001000', 'chart push/fold questions reverted')
  FROM public.trivia_question_quarantine
 WHERE reason_code = 'unverified_action_answer_key'
   AND created_by = 'migration:20261130001000'
   AND released_at IS NULL;
COMMIT;
*/
