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

Solved later by solver_nway.py (below): the hijack and earlier at 8 BB and under (four or more players
behind, five-way all-ins).

## The folded-cards guard for installed rows (2026-11-30)
`folded_cards_measure.py` deals real cards for 169 cells (table size, seat and
role, depth; 100,000 deals per hand, weighted so the seats that folded in front
hold exactly the hands their charts fold) and writes
`folded_cards_shortfall.json`: per hand type, how much less a marginal jam or
call is worth than the solver says. With no folded seat it reproduces the
solver within noise. Result: the loss grows with the seats folded in front.
Nine-handed it is about 0.1 BB under the gun, 0.2 to 0.45 BB from MP+1 to the
cutoff, 0.3 to 0.75 BB on the button and in the blinds; six-handed roughly half
of that; three-handed at most about 0.1 BB. No fold gained beyond noise.
(The first run of this script had duplicate board cards and was discarded; the
committed numbers are from the corrected run.)

`build_folded_cards_guard_migration.py guard <matrix_dir> <work_dir>` turns
that into `folded_cards_guard.json` (per installed row, the hands whose margin
does not clear the loss plus 3 standard errors); with no argument it writes the
UPDATE migration that stores those cells as 0.89, never asked; `--stats`,
`--fixture`. Blind-versus-blind rows serve every table size and take the
largest guard. Not covered: the cutoff rows at 2 to 8 BB (solver_fourway.py,
guarded with the older, cruder figures when built).

## Every early seat at very short stacks: n-way all-ins (2026-12-01)
`solver_nway.py` solves a first-in opener with ANY number of players behind,
every all-in up to nine-way settled by a real showdown (side pot from the big
blind's ante included). Each player behind acts on exactly who has called.
The seats in front of the opener are dealt real cards and every deal is
weighted by the chance they folded them (their own solved jams at that
depth), so the card removal of folded hands is real and this family needs
no folded-cards guard.

* `deals <pool> <seed> <n>`: pools of real deals (nine hands and a board,
  hand classes and eval7 values). 4,000,000 deals per seed were written.
* `solve <pool> nway_charts.json`: UTG to HJ at 2 to 8 BB, nine-handed.
  Two seeds, 1,000,000 training deals each (CFR+, then damped best response,
  stopping at 0.0001 BB or when the gain stalls), each solution evaluated on
  the other seed's first 2,000,000 deals.

With up to nine players neither method is guaranteed to converge. The spots
that are published converge (gain at the opener's jam and at each blind's
first call is at most 0.0005 BB per decision; largest measured 0.00043); the
rarely reached multiway spots elsewhere keep a residual (about 0.004 to 0.008
BB per decision). So a hand is published pure only if, in both seeds, its
held-out margin is more than 3 standard errors from zero AND keeps that sign
when every other spot plays its pure best response instead (the swing
profile). Everything else is stored 0.11 to 0.89 and never asked.

Checks done before publishing (2026-12-01):
* `sweep()` matches a brute-force showdown calculation exactly (difference
  0.0) for a fixed profile, caller and opener.
* Pots balance at every final set of callers (net sum zero).
* With the early seats' cards treated as random (as the older solvers do),
  the cutoff solve gives no pure answer opposite to `fourway_charts.json` at
  2, 4, 6 or 8 BB. With folded hands dealt for real, ranges are 2 to 6
  points tighter: against the same cutoff range the big blind's best-response
  call is 61.4% with real folded hands and 65.0% with random ones; against
  the four-way cutoff range with random folds it is 68.6% (four-way: 67.4%).

`build_early_seats_migration.py` writes the migration (`--check` decodes it,
`--fixture` rewrites `tests/fixtures/training-early-seat-chart-rows.json`).
Run with a Python that has numpy and eval7 (eval7 does not build on 3.14;
3.12 works). The UTG solves take about 18 minutes per depth on 24 workers.

## Resteal Wars: re-jam or fold against a 2 BB raise (2026-12-01)

`solver_resteal.py` solves the six-handed tree that `mtt-009` (Resteal Wars)
asks about: 1 BB big-blind ante, equal stacks of 12, 15, 20 or 25 BB, chip
EV. Everyone in front of the opener folded; the opener folds, raises to 2 BB
or jams; facing the raise every later seat re-jams or folds (no flat calls,
no small 3-bets); after a jam the others call or fold and the opener calls or
folds. Every terminal is a fold or an all-in showdown, so the tree is solved
exactly from showdown results. The restriction is stated in every question
and explanation.

Method as `solver_nway.py`, generalised to a tree: real deals with the
folded seats' cards weighted by their own solved folds, CFR+ then damped best
response (the least exploitable checkpoint is kept), two seeds of 2,000,000
training deals, each evaluated on the other seed's 8,000,000. A hand is
published pure only if both seeds play it 99.5% or more and its held-out
margin clears 3 standard errors in both seeds, also when every unpublished
spot plays its pure best response. A spot is published only if its in-sample
deviation gain is 0.0005 BB or less: 56 of the 60 re-jam spots; the four
withheld are listed in the migration header.

`resteal_charts.json` here keeps the 60 re-jam charts (the full 4.4 MB
output is not in the repo). `RESTEAL_RESULTS.md` has the run, the checks and
the caveats: (a) pot accounting exact, (b) with the raise removed the solver
reproduces `solver_nway.py` (`ref_nway6.py` six-handed, and
`nway_charts.json` nine-handed) with no opposite publication, (c) monotonicity
reported. `test_solver_resteal.py` runs the checks.
`build_resteal_migration.py` writes the migration (`--check` decodes it,
`--fixture` rewrites `tests/fixtures/training-resteal-chart-rows.json`).

## PKO Bounty Hunter: 6-handed progressive knockout push/fold (2026-12-02)

`solver_pko.py` solves the six-handed PKO all-in-or-fold game that `mtt-005`
(PKO Bounty Hunter) asks about: 1 BB big-blind ante, equal stacks of 6, 8, 10,
12 or 15 BB, and standard PKO starting bounties (+0.25x starting stack
immediate cash bounty per knockout, split evenly on tied showdowns). Every
player behind the opener acts on who has called; every multiway all-in up to
six-way is settled by a real showdown with exact chip zero-sum and exact PKO
bounty conservation.

Method as `solver_nway.py`: real deals with folded-hand card removal weighted
by solved earlier-seat folds, CFR+ then damped best response across two pools
of 1,000,000 training deals evaluated on 4,000,000 held-out deals. All 70
charts (25 first-in jams + 45 blind calls facing first-in jam) converged at
<= 0.00049 BB deviation gain (standard: 0.0005 BB). `pko_charts.json` stores
the 70 charts; `build_pko_migration.py` generates the migration
(`Tournament_6max_pko_bba`), `--check` decodes it, and `--fixture` writes
`tests/fixtures/training-pko-chart-rows.json`. `mtt-005` serves the 56 rows at
6 to 12 BB (`chartMinStack: 6, chartMaxStack: 12`).
