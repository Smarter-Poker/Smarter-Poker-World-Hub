-- ═══════════════════════════════════════════════════════════════════════
-- trivia_gto_scenarios_solved_spot_questions
-- ═══════════════════════════════════════════════════════════════════════
-- TIER:        2 (data only: no DDL, no function, no policy change; one
--              ON COMMIT DROP temporary table)
-- AFFECTS:     public.trivia_questions (INSERT only, category 'gto_scenarios',
--              source 'chart-solved-spot-v1'); through the table's own
--              triggers public.trivia_question_revisions and
--              trivia_question_curation; public.trivia_question_reviews through
--              public.trivia_record_question_review_v1.
-- IRREVERSIBLE: no. See ROLLBACK at the foot.
--
-- WHY:
--   Every one of the 3,379 old 'gto_scenarios' questions was retired: their
--   "best action" answers were graded by nobody. Owner rule: a poker action
--   decision may only be graded against solver or computed-chart data. Every
--   solo roster still lists gto_scenarios, so the category was an empty gap
--   (trivia_question_health_v1 listed it in empty_profile_categories).
--   This file fills it with the method of
--   20261129233234_trivia_chart_verified_pushfold_questions.sql: the answer
--   key of every question IS a cell of public.memory_charts_gold, built here
--   in SQL from the chart, so no answer is typed by hand.
--
-- SOURCE CHARTS (every installed solved chart family with a 1 BB big-blind
-- ante; equal stacks, chip EV, all-in or fold; stacks are quoted before the
-- blinds and ante are posted, which is how every question states them):
--   two_player  'Tournament_bba' SB fold_to_hero / BB sb_push
--               (20261129204630): exact two-player equilibrium.
--   button      first-in jams from the button and the blinds' calls against
--               a button jam, any table size (20261129220507, 20261129231426,
--               20261130004313, 20261130030453): only the two blinds act
--               behind the button, so every all-in, three-way included, is
--               solved and nothing is ignored.
--   three_way   nine-handed first-in jams from UTG to CO at 9 BB and deeper,
--               their six-handed copies (20261129231426 is the nine-handed
--               solve under the smaller table's seat names: a first-in jam
--               depends only on the players still to act), and the blinds'
--               calls against an early or cutoff jam at 9 BB and deeper
--               (20261130004313): overcalls and three-way all-in equity; a
--               third caller is ignored, under 1% of jams in every chart.
--   four_way    the cutoff first in at 2 to 8 BB and the blinds' calls
--               against it (20261130030453, PR #3445, solver_fourway.py):
--               every all-in up to four-way is solved.
--   n_way       UTG to HJ first in at 2 to 8 BB and the blinds' calls against
--               them (20261201102212, PR #3473, solver_nway.py): every
--               all-in up to nine-way is settled by a real showdown and the
--               seats that folded in front are dealt the hands they fold.
--   All rows except n_way carry the folded-cards guard (20261130040718 and
--   the guard built into 20261130030453): a jam or call whose margin does
--   not clear the measured cost of the folded players' cards is stored
--   0.89, i.e. mixed, and is never asked here.
--   NOT USED: game_type 'Cash' and 'Tournament' (2026-07-19). They are one
--   six-max, no-ante solve with a single-overcall approximation and no
--   folded-cards check, superseded by the families above, and they store no
--   explicit fold: every question from them would be a jam.
--
-- SELECTION (deterministic, no random()):
--   * stack_depth 2 to 12 BB: jam-or-fold is a fair stand-in for real play
--     only at short stacks. The big blind at 2 BB is never asked: after the
--     ante and blind he is already all-in.
--   * pure hands only: the action frequency is exactly 1 or exactly 0 and
--     fold is its complement. A mixed or guarded hand (0.11 to 0.89) is
--     never asked. Only explicit chart entries are used.
--   * never a spot another question already asks: a (chart, hand) that any
--     trivia question of another source is keyed on, or its equivalent spot
--     (a first-in jam with the same players behind, stack and hand under
--     another table size, since those rows are one solve), is excluded; and
--     equivalent spots are asked once (the nine-handed chart first).
--   * difficulty from the distance to the chart's boundary along the hand's
--     own line (same top card and suitedness, kickers 2 up to the top card;
--     pairs along the pairs): the nearest hand stored mixed or with the
--     other answer, a hand absent from the matrix counting as a fold.
--     1 step: hard; 2 or 3 steps: medium; farther, or none: easy.
--   * at most 3 hands per chart (one per chart, difficulty and answer
--     group), chosen to a fixed slot pattern of 2 easy, 5 medium, 3 hard per
--     10 with jam-or-call and fold alternating; a chart without the wanted
--     group falls back to the same difficulty, then to any group.
--
-- TWO OPTIONS, exactly as the chart-nash-pushfold-v2 questions: the charts
-- decide two lines (Jam all-in or Fold; Call or Fold), so no third option is
-- invented.
--
-- HOW A QUESTION BECOMES SERVABLE (nothing is bypassed): INSERT with
-- quality_score 9, audit_verified NULL; the table's trigger writes the
-- revision and the curation row with trivia_default_modes_v1('gto_scenarios').
-- Each STORED row is then re-read against its chart; only on agreement is
-- trivia_record_question_review_v1 called (reviewer_kind 'system', form
-- 'human/1', evidence = the chart reference). Any disagreement aborts.
--
-- INDEPENDENT CHECK: scripts/trivia/verify-gto-scenarios-solved-spots.mjs
-- runs the GENERATION select below, reads memory_charts_gold with its own
-- query, parses each question's own text into (table, seat, opener, stack,
-- hand) and checks the marked answer against the chart cell with its own
-- hand mapping. Questions it disagrees with are listed in v_drop and never
-- inserted.
--
-- IDEMPOTENT: id = md5('chart-solved-spot-v1:' || chart_id || ':' || hand)
-- as a uuid, INSERT ... ON CONFLICT (id) DO NOTHING, and the selection does
-- not read this source's own rows; a verified row is not reviewed again.
-- ═══════════════════════════════════════════════════════════════════════

BEGIN;

DO $$
DECLARE
c_src CONSTANT text := 'chart-solved-spot-v1';
c_actor CONSTANT text := 'migration:trivia_gto_scenarios_solved_spot_questions';
-- Questions the independent check disagreed with (none at build time).
v_drop CONSTANT uuid[] := '{}';
v_n int; v_jam int; v_easy int; v_med int; v_hard int; v_ins int; v_ok int := 0; v_bad int := 0;
v_gto int; v_res jsonb; v_short text; v_empty jsonb; r record;
BEGIN
-- 1. Generate every question from the charts (see SELECTION in the header).
CREATE TEMP TABLE trivia_chart_solved_spot_v1 ON COMMIT DROP AS
-- BEGIN GENERATION
WITH rk(r, i) AS (
  SELECT u.r, u.i::int FROM unnest(string_to_array('A,K,Q,J,T,9,8,7,6,5,4,3,2', ',')) WITH ORDINALITY u(r, i)
), s(tbl, code, phrase, noun, behind) AS (VALUES
  (9, 'utg', 'under the gun', 'The player under the gun', 8),
  (9, 'utgp1', 'under the gun +1', 'The player under the gun +1', 7),
  (9, 'mp', 'middle position', 'The middle-position player', 6),
  (9, 'mpp1', 'middle position +1', 'The player in middle position +1', 5),
  (9, 'hj', 'the hijack', 'The hijack', 4),
  (9, 'co', 'the cutoff', 'The cutoff', 3),
  (9, 'btn', 'the button', 'The button', 2),
  (6, 'utg', 'under the gun', 'The player under the gun', 5),
  (6, 'mp', 'middle position', 'The middle-position player', 4),
  (6, 'co', 'the cutoff', 'The cutoff', 3),
  (6, 'btn', 'the button', 'The button', 2),
  (3, 'btn', 'the button', 'The button', 2)
), ch AS (
  SELECT c.chart_id, c.game_type gt, c.stack_depth d, c.hero_position hero, c.villain_action va, c.hand_matrix m, t.tbl,
    CASE WHEN c.villain_action = 'fold_to_hero' THEN 'push' ELSE 'call' END act,
    CASE WHEN c.villain_action = 'fold_to_hero' THEN 'open' ELSE 'call' END kind,
    s.code, s.phrase, s.noun, coalesce(s.behind, 1) behind
  FROM public.memory_charts_gold c
  CROSS JOIN LATERAL (SELECT CASE c.game_type WHEN 'Tournament_9max_bba' THEN 9 WHEN 'Tournament_6max_bba' THEN 6
      WHEN 'Tournament_3max_bba' THEN 3 ELSE 2 END tbl) t
  LEFT JOIN s ON s.tbl = t.tbl AND s.code = CASE WHEN c.villain_action = 'fold_to_hero'
      THEN lower(replace(c.hero_position, '+', 'p')) ELSE split_part(c.villain_action, '_', 1) END
  WHERE c.stack_depth BETWEEN 2 AND 12
    AND NOT (c.hero_position = 'BB' AND c.stack_depth < 3)
    AND (c.game_type = 'Tournament_bba' AND (c.hero_position, c.villain_action) IN (('SB', 'fold_to_hero'), ('BB', 'sb_push'))
      OR c.game_type IN ('Tournament_9max_bba', 'Tournament_6max_bba', 'Tournament_3max_bba') AND s.code IS NOT NULL
         AND (c.villain_action = 'fold_to_hero' AND c.hero_position NOT IN ('SB', 'BB')
           OR c.villain_action = s.code || '_push' AND c.hero_position IN ('SB', 'BB')))
), cell AS (
  SELECT ch.*, h.key hand, (h.value ->> ch.act)::numeric f, (h.value ->> 'fold')::numeric fo,
    CASE WHEN ch.kind = 'open' THEN 'open|' || ch.behind || '|' || ch.d || '|' || h.key
      ELSE 'call|' || ch.gt || '|' || ch.va || '|' || ch.hero || '|' || ch.d || '|' || h.key END eqkey,
    CASE WHEN ch.tbl = 2 THEN 'two_player' WHEN ch.code = 'btn' THEN 'button'
      WHEN ch.tbl = 9 AND ch.d <= 8 AND ch.code = 'co' THEN 'four_way'
      WHEN ch.tbl = 9 AND ch.d <= 8 THEN 'n_way' ELSE 'three_way' END fam
  FROM ch CROSS JOIN LATERAL jsonb_each(ch.m) h
  WHERE h.key ~ '^([AKQJT2-9])\1$|^[AKQJT2-9]{2}[so]$'
), taken AS (
  SELECT DISTINCT cell.eqkey FROM public.trivia_questions q
  JOIN cell ON cell.chart_id::text = q.engine_metadata ->> 'chart_id' AND cell.hand = q.engine_metadata ->> 'hand'
  WHERE q.source IS DISTINCT FROM 'chart-solved-spot-v1'
), pure AS (
  SELECT cell.*, (SELECT min(abs(r2.i - r1.i)) FROM rk r1, rk r2
      WHERE r1.r = substr(cell.hand, 2, 1) AND r2.r <> r1.r
        AND (length(cell.hand) = 2 OR r2.i > (SELECT rk.i FROM rk WHERE rk.r = left(cell.hand, 1)))
        AND coalesce(cell.m -> (CASE WHEN length(cell.hand) = 2 THEN r2.r || r2.r
              ELSE left(cell.hand, 1) || r2.r || right(cell.hand, 1) END) ->> cell.act, '0')::numeric
            IS DISTINCT FROM cell.f) dist
  FROM cell
  WHERE cell.f IN (0, 1) AND cell.f + cell.fo = 1
    AND NOT EXISTS (SELECT 1 FROM taken WHERE taken.eqkey = cell.eqkey)
), grp AS (
  SELECT pure.*, CASE WHEN pure.dist = 1 THEN 'hard' WHEN pure.dist <= 3 THEN 'medium' ELSE 'easy' END b,
    row_number() OVER (PARTITION BY pure.chart_id, pure.f,
      CASE WHEN pure.dist = 1 THEN 'hard' WHEN pure.dist <= 3 THEN 'medium' ELSE 'easy' END
      ORDER BY md5('chart-solved-spot-v1:' || pure.chart_id || ':' || pure.hand)) rn1
  FROM pure
), slot AS (
  SELECT grp.*, dense_rank() OVER (ORDER BY md5('chart-solved-spot-v1:' || grp.chart_id)) - 1 ci
  FROM grp WHERE grp.rn1 = 1
), pref AS (
  SELECT slot.*, coalesce(least(
      CASE WHEN slot.b = p.pat[(3 * slot.ci) % 10 + 1] AND slot.f = 1 - (3 * slot.ci) % 2 THEN 0 END,
      CASE WHEN slot.b = p.pat[(3 * slot.ci + 1) % 10 + 1] AND slot.f = 1 - (3 * slot.ci + 1) % 2 THEN 1 END,
      CASE WHEN slot.b = p.pat[(3 * slot.ci + 2) % 10 + 1] AND slot.f = 1 - (3 * slot.ci + 2) % 2 THEN 2 END,
      CASE WHEN slot.b = p.pat[(3 * slot.ci) % 10 + 1] THEN 3 END,
      CASE WHEN slot.b = p.pat[(3 * slot.ci + 1) % 10 + 1] THEN 4 END,
      CASE WHEN slot.b = p.pat[(3 * slot.ci + 2) % 10 + 1] THEN 5 END), 6) pr
  FROM slot CROSS JOIN (SELECT '{medium,hard,easy,medium,medium,hard,medium,easy,hard,medium}'::text[] pat) p
), pick AS (
  SELECT pref.*, row_number() OVER (PARTITION BY pref.chart_id
      ORDER BY pref.pr, md5('chart-solved-spot-v1:' || pref.chart_id || ':' || pref.hand)) rn2
  FROM pref
), uniq AS (
  SELECT pick.*, row_number() OVER (PARTITION BY pick.eqkey ORDER BY pick.tbl DESC, pick.chart_id) rn3
  FROM pick WHERE pick.rn2 <= 3
), q AS (
  SELECT uniq.*,
    CASE WHEN length(uniq.hand) = 2 THEN 'pocket ' || uniq.hand
      ELSE left(uniq.hand, 2) || CASE right(uniq.hand, 1) WHEN 's' THEN ' suited' ELSE ' offsuit' END END hn,
    CASE WHEN uniq.f = 0 THEN 'fold' WHEN uniq.act = 'call' THEN 'call' ELSE 'jam' END ans,
    CASE uniq.tbl WHEN 9 THEN 'nine-handed' WHEN 6 THEN 'six-handed' WHEN 3 THEN 'three-handed' END tw,
    CASE WHEN uniq.tbl = 2 AND uniq.hero = 'SB' THEN 'from the small blind'
      WHEN uniq.tbl = 2 THEN 'in the big blind against the small blind''s jam'
      WHEN uniq.kind = 'open' THEN 'first in from ' || uniq.phrase
      WHEN uniq.hero = 'SB' THEN 'in the small blind against a first-in jam from ' || uniq.phrase || ', with the big blind still to act'
      ELSE 'in the big blind against a first-in jam from ' || uniq.phrase END ctx
  FROM uniq WHERE uniq.rn3 = 1
)
SELECT md5('chart-solved-spot-v1:' || q.chart_id || ':' || q.hand)::uuid id,
  q.chart_id, q.gt game_type, q.d, q.hero seat, q.va, q.hand, q.act, q.f, q.fam, q.eqkey, q.dist, q.b difficulty,
  CASE WHEN q.tbl = 2 AND q.hero = 'SB' THEN format('Tournament chip-EV spot: 1 BB big-blind ante, you and the big blind each started the hand with %1$s BB. It is folded to you in the small blind with %2$s. Jam all-in or fold?', q.d, q.hn)
    WHEN q.tbl = 2 THEN format('Tournament chip-EV spot: 1 BB big-blind ante, you and the small blind each started the hand with %1$s BB. It is folded to the small blind, who moves all-in. You hold %2$s in the big blind. Call or fold?', q.d, q.hn)
    WHEN q.kind = 'open' THEN format('Tournament chip-EV spot: %1$s, 1 BB big-blind ante, every player started the hand with %2$s BB. You are first in from %3$s (%4$s players behind) with %5$s. Jam all-in or fold?', q.tw, q.d, q.phrase, q.behind, q.hn)
    WHEN q.hero = 'SB' THEN format('Tournament chip-EV spot: %1$s, 1 BB big-blind ante, every player started the hand with %2$s BB. %3$s moves all-in first in; nobody has called. You hold %4$s in the small blind, with the big blind still to act behind you. Call or fold?', q.tw, q.d, q.noun, q.hn)
    ELSE format('Tournament chip-EV spot: %1$s, 1 BB big-blind ante, every player started the hand with %2$s BB. %3$s moves all-in first in; nobody has called and the small blind folds. You hold %4$s in the big blind. Call or fold?', q.tw, q.d, q.noun, q.hn) END question,
  jsonb_build_array(CASE q.act WHEN 'call' THEN 'Call' ELSE 'Jam all-in' END, 'Fold') options,
  CASE WHEN q.f = 1 THEN 0 ELSE 1 END correct_index,
  CASE WHEN q.tbl = 2 THEN format('Exact two-player push/fold equilibrium (chip EV, 1 BB big-blind ante, %1$s BB): %2$s is a pure %3$s %4$s.', q.d, q.hn, q.ans, q.ctx)
    ELSE format('Computed push/fold equilibrium (chip EV, %1$s, 1 BB big-blind ante, %2$s BB): %3$s is a pure %4$s %5$s.', q.tw, q.d, q.hn, q.ans, q.ctx) END
  || CASE q.fam
      WHEN 'two_player' THEN ' Only the two blinds are in the hand, so nothing in the model is approximated. The answer also holds after the measured cost of the folded players'' cards at a full table.'
      WHEN 'button' THEN ' Model: only the two blinds act behind the button, so every all-in, three-way included, is solved. The answer also holds after the measured cost of the folded players'' cards at this table size.'
      WHEN 'three_way' THEN ' Model: jam or fold with overcalls and three-way all-in equity; a possible third caller is ignored, which affects under 1% of jams. The answer also holds after the measured cost of the folded players'' cards at this table size.'
      WHEN 'four_way' THEN ' Model: every all-in up to four-way is solved, each player acting on exactly who has called. The answer also holds after the measured cost of the folded players'' cards.'
      ELSE ' Model: every all-in up to nine-way is settled by a real showdown, and the players who folded in front are dealt the hands they fold.' END
  || CASE WHEN q.kind = 'open' AND q.tbl IN (3, 6) THEN format(' A first-in jam depends only on the players still to act, so this is the same solve as the nine-handed seat with %s players behind.', q.behind) ELSE '' END
  || ' Equal stacks, all-in or fold; no ICM or payout pressure is modelled.'
  || CASE WHEN q.b = 'hard' THEN ' This hand sits right at the edge of the range.' ELSE '' END explanation
FROM q
-- END GENERATION
;
DELETE FROM pg_temp.trivia_chart_solved_spot_v1 WHERE id = ANY (v_drop);

SELECT count(*), count(*) FILTER (WHERE f = 1), count(*) FILTER (WHERE difficulty = 'easy'),
       count(*) FILTER (WHERE difficulty = 'medium'), count(*) FILTER (WHERE difficulty = 'hard')
  INTO v_n, v_jam, v_easy, v_med, v_hard FROM pg_temp.trivia_chart_solved_spot_v1;
IF v_n NOT BETWEEN 700 AND 1000 OR v_jam * 10 NOT BETWEEN v_n * 4 AND v_n * 6
   OR v_easy * 100 NOT BETWEEN v_n * 15 AND v_n * 25 OR v_med * 100 NOT BETWEEN v_n * 42 AND v_n * 58
   OR v_hard * 100 NOT BETWEEN v_n * 24 AND v_n * 36 THEN
  RAISE EXCEPTION 'aborted: % questions, % jam or call, % easy, % medium, % hard', v_n, v_jam, v_easy, v_med, v_hard;
END IF;
IF EXISTS (SELECT 1 FROM pg_temp.trivia_chart_solved_spot_v1 GROUP BY eqkey HAVING count(*) > 1) THEN
  RAISE EXCEPTION 'aborted: a spot is asked twice';
END IF;
IF EXISTS (SELECT 1 FROM pg_temp.trivia_chart_solved_spot_v1 t
            JOIN public.trivia_questions q ON q.engine_metadata ->> 'chart_id' = t.chart_id::text
             AND q.engine_metadata ->> 'hand' = t.hand AND q.source IS DISTINCT FROM c_src) THEN
  RAISE EXCEPTION 'aborted: a spot another question asks was selected';
END IF;

-- 2. Insert. The table's own trigger writes the revision and the curation row with the
--    default modes of gto_scenarios. audit_verified is left NULL for step 3.
INSERT INTO public.trivia_questions (id, category, difficulty, question, options, correct_index,
  explanation, subcategory, theme, quality_score, source, engine_metadata)
SELECT t.id, 'gto_scenarios', t.difficulty, t.question, t.options, t.correct_index,
  t.explanation, 'Solved push/fold spot (chart-verified)', 'gto_strategy', 9, c_src,
  jsonb_build_object('source_table', 'memory_charts_gold', 'chart_id', t.chart_id,
    'game_type', t.game_type, 'stack_depth', t.d, 'seat', t.seat, 'villain_action', t.va,
    'hand', t.hand, 'action', t.act, 'frequency', t.f, 'model', t.fam, 'spot_key', t.eqkey,
    'boundary_distance', t.dist)
FROM pg_temp.trivia_chart_solved_spot_v1 t
ON CONFLICT (id) DO NOTHING;
GET DIAGNOSTICS v_ins = ROW_COUNT;

-- 3. Re-read the chart for every STORED question; only a matching key is marked verified,
--    through the review RPC (which also writes the review record).
FOR r IN
  SELECT q.id, q.audit_verified, cu.current_revision_id rev, q.engine_metadata em,
    (q.category = 'gto_scenarios'
     AND c.stack_depth BETWEEN 2 AND 12 AND NOT (c.hero_position = 'BB' AND c.stack_depth < 3)
     AND (c.hand_matrix -> (q.engine_metadata ->> 'hand') ->> (q.engine_metadata ->> 'action'))::numeric
         = CASE q.options ->> q.correct_index WHEN 'Fold' THEN 0
             WHEN CASE c.villain_action WHEN 'fold_to_hero' THEN 'Jam all-in' ELSE 'Call' END THEN 1 END
     AND (c.hand_matrix -> (q.engine_metadata ->> 'hand') ->> 'fold')::numeric
         = CASE q.options ->> q.correct_index WHEN 'Fold' THEN 1 ELSE 0 END
     AND jsonb_array_length(q.options) = 2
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

-- 4. Post-checks: every question is servable in the modes gto_scenarios serves and within the
--    Nightly 20 s timer; nothing is outside gto_scenarios; the category is no longer empty;
--    every roster fills.
SELECT count(*) INTO v_ok FROM public.trivia_eligible_question_pool_v1 p
  JOIN pg_temp.trivia_chart_solved_spot_v1 t ON t.id = p.question_id
 WHERE p.category = 'gto_scenarios' AND p.min_timer_seconds <= 20
   AND p.modes @> ARRAY['gto','tournaments','pvp','daily'];
IF v_ok <> v_n THEN
  RAISE EXCEPTION 'aborted: only % of % chart questions are servable', v_ok, v_n;
END IF;
IF EXISTS (SELECT 1 FROM public.trivia_questions WHERE source = c_src AND category <> 'gto_scenarios') THEN
  RAISE EXCEPTION 'post-check failed: a chart question is outside gto_scenarios';
END IF;
SELECT count(*) INTO v_gto FROM public.trivia_eligible_question_pool_v1 WHERE category = 'gto_scenarios';
v_empty := public.trivia_question_health_v1(false) -> 'metrics' -> 'empty_profile_categories';
IF coalesce(v_empty, '[]'::jsonb) ? 'gto_scenarios' THEN
  RAISE EXCEPTION 'post-check failed: health still lists gto_scenarios as empty: %', v_empty;
END IF;
SELECT string_agg(z.t, ', ') INTO v_short
  FROM (SELECT rp.question_count qc,
          (SELECT count(*) FROM public.trivia_eligible_question_pool_v1 p
            WHERE rp.mode = ANY (p.modes) AND p.category = ANY (rp.categories)
              AND (rp.per_question_seconds IS NULL OR p.min_timer_seconds <= rp.per_question_seconds)) n,
          rp.profile_id t
        FROM public.trivia_roster_profiles rp
       WHERE 'gto_scenarios' = ANY (rp.categories)) z
 WHERE z.n < z.qc;
IF v_short IS NOT NULL THEN
  RAISE EXCEPTION 'post-check failed: roster below minimum: %', v_short;
END IF;

RAISE NOTICE '%: % generated (% jam or call; % easy, % medium, % hard), % inserted, gto_scenarios servable %, empty categories %',
  c_src, v_n, v_jam, v_easy, v_med, v_hard, v_ins, v_gto, coalesce(v_empty, '[]'::jsonb);
END $$;

COMMIT;

-- ═══════════════════════════════════════════════════════════════════════
-- ROLLBACK (history kept: the questions are quarantined, never deleted)
-- ═══════════════════════════════════════════════════════════════════════
/*
BEGIN;
SELECT public.trivia_quarantine_question_v1(id, 'chart_solved_spot_v1_reverted', 'review',
         'rollback:trivia_gto_scenarios_solved_spot_questions', '{}'::jsonb)
  FROM public.trivia_questions WHERE source = 'chart-solved-spot-v1';
COMMIT;
*/
