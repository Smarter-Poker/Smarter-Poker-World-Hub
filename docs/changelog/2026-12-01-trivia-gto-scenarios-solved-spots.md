# 2026-12-01: GTO Scenarios Trivia Filled From Solved Charts

The `gto_scenarios` category was empty (all 3,379 old questions retired: their
"best action" answers were graded by nobody). Owner rule: a poker action
decision may only be graded against solver or computed-chart data.

- Installed `supabase/migrations/20261201154929_trivia_gto_scenarios_solved_spot_questions.sql`
  (production version `20261201154929`, statement md5 equal to the file):
  863 questions, source `chart-solved-spot-v1`, 184 easy / 414 medium / 265
  hard, 439 jam or call / 424 fold, all verified through
  `trivia_record_question_review_v1` ('system', 'human/1') and all servable.
  `trivia_question_health_v1` no longer lists `gto_scenarios` as empty.
- Every answer key is a pure cell (exactly 1 or 0) of `memory_charts_gold`,
  stacks 2 to 12 BB, from the 1 BB big-blind-ante families: two-player blind
  vs blind, button (any table size), three-way (9 BB and deeper), four-way
  cutoff and n-way early seats (2 to 8 BB, PRs #3445 and #3473). Each
  explanation states its family's model. The 2026-07-19 no-ante `Cash` /
  `Tournament` rows are not used (superseded, no folded-cards check, no
  explicit folds).
- No spot repeats an existing question (the 184 `chart-nash-pushfold-v2`
  spots and their six- and three-handed copies are excluded); at most 3 hands
  per chart. Difficulty is the distance to the chart boundary along the
  hand's kicker line (1 step hard, 2 to 3 medium, farther easy).

## Method For Future Chart-Keyed Trivia
1. Build the answer in SQL from the chart cell; never type an answer.
2. Ask only pure cells; mixed or guarded cells (0.11 to 0.89) are never asked.
3. Check every built question with a second code path before install:
   `node scripts/trivia/verify-gto-scenarios-solved-spots.mjs built <migration.sql>`
   (parses the question TEXT back to its chart spot with its own mapping);
   after install, `... stored`. Any disagreement is dropped, never patched.
4. Rehearse the whole DO block with a final `RAISE EXCEPTION 'REHEARSAL_OK ...'`,
   install, rename the file to the installed version, append it to
   `supabase/history/installed-after-baseline.json`.
5. Pin the method with a guard test (`__tests__/trivia-gto-scenarios-solved-spots.test.mjs`).
