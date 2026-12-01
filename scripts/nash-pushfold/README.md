# Nash Push/Fold Chart Generator (2026-07-19 training audit, phase 2)

Replaces the 48 hand-authored heuristic rows in `memory_charts_gold` with
computed jam/fold Nash equilibria. Production was loaded on 2026-07-19
(240 rows) — see migration `20260719_memory_charts_gold_nash_pushfold.sql`.

## Method
1. `eqmatrix.py` — 169x169 preflop hand-class equity matrix via eval7
   (C Monte Carlo, 200k boards per pair, representative-combo suits;
   verified anchors: AKs vs QQ 0.4602 [true 0.4605], 72o vs AA 0.1175
   [true 0.1160]). Also computes exact blocker-adjusted villain combo
   counts per hero class.
2. `solver.py` — fictitious play (best-response averaging, 400 iters) on
   the jam/fold game: 6-max chipEV, no antes, effective stacks 2-25bb,
   single-overcall approximation (industry standard for push/fold charts).
   Positions UTG/MP/CO/BTN/SB first-in shove vs Nash callers behind, plus
   the BB call-vs-SB-jam range from the SB solve.

## Validation
Converged ranges match published HU Nash references: SB 10bb jam = 58.3%
of combos (canonical ~58%), BB call = 37.3% (~37-40%); SB 10bb jams any
ace, K2s+, K5o+, Q9o+, J8s+, 54s+; ranges are monotone in depth and
position. `nash_charts.json` is the exact dataset loaded to production.

## DB layout
`memory_charts_gold`: villain_action='fold_to_hero' → first-in jam charts
(hand_matrix {hand: {push, fold}}), villain_action='sb_push' → BB call
charts ({hand: {call, fold}}). game_type Cash and Tournament rows are
identical (chipEV; no ICM layer yet). Consumer:
`pages/api/training/preflop-ranges.js` scenario=push_fold (nearest-depth
selection).

## Call-or-fold charts against a jam from an earlier seat (2026-11-30)
`villain_action='<seat>_push'` (lower case, `+` written `p`: `utg_push`,
`utgp1_push`, `mp_push`, `mpp1_push`, `hj_push`, `co_push`, `btn_push`) with
`hero_position` SB or BB and cells `{call, fold}`: that seat jammed first in,
everyone between folded, nobody has called. SB = the small blind's call with
the big blind still to act; BB = the big blind's call after the small blind
folded. They are `solver_multiway.py`'s `facing_jam:<seat>` charts and live
under the table-size game types (`Tournament_9max_bba`, `Tournament_3max_bba`).
`sb_push` keeps its meaning (big blind against the small blind's jam).
`build_facing_jam_migration.py` writes the migration from
`multiway_charts.json`; `--check` decodes it back and compares.

## Very short stacks: the cutoff with four-way all-ins (2026-11-30)
`solver_fourway.py` solves the opener with three players behind (the cutoff)
with nothing truncated: the big blind may call after two callers (four-way
equity from sampled real deals, `mc4`), and every overcall range is split by
who called. Output `fourway_charts.json` (same chart fields as
`multiway_charts.json`), depths 2 to 8 BB. `test_solver_fourway.py` checks it
against `solver_multiway.py` with the fourth caller switched off.

`simcheck_fourway.py` deals real cards and compares margins with the solver.
Four-handed it agrees within about 0.05 BB (0.11 worst). Nine-handed, with five
early seats holding hands they fold, marginal jams and calls are worth 0.4 to
0.85 BB LESS than any solver here says, at every depth tried (2 to 8 BB): the
"folded hands are independent" approximation is not small nine-handed. The
short-stack rows therefore carry a guard (`GUARD_NINE_HANDED` in
`solver_fourway.py`): a jam or call inside it is stored as mixed and never
asked. The nine-handed rows installed earlier (9 BB and deeper, and the button
first-in rows) have no such guard.

`build_chip_chair_migration.py` writes the migration for the blinds against a
button jam (2 to 7 BB nine-handed, 2 to 5 BB three-handed, from
`multiway_charts.json`) and the cutoff rows (2 to 8 BB, from
`fourway_charts.json`); `--check` decodes it back, `--fixture` rewrites
`tests/fixtures/training-chip-chair-chart-rows.json`.

Not solved: the hijack and earlier at 8 BB and under (four or more players
behind, five-way all-ins).
