# Connecting the validated Pio spots to the postflop Training games

Date: 2026-11-29. Branch: `wip/training-connect-validated-pio`. Status: reader
built and tested, NOT wired to serving. Nothing in the database was changed.

## 1. What a validated row is (read from production, read-only)

`solved_spots_gold` has 21,386 rows with `quality_status = 'validated'`:
21,384 in the horse V31 families (`gto_v31_cash`, `gto_v31_spin`,
`gto_v31_tourney_ev`, `gto_v31_tourney_icm`) and the 2 `hu_cash` 100 bb rows
Training already serves.

A V31 row is **one decision node on one concrete board, with an exact
per-hand answer**. It is not an aggregate over a texture class.

- `strategy_matrix_v2.nodes` has exactly 1 element in every one of the 21,384
  rows (min = max = 1).
- `nodes[0].node_context.board` and `complete_public_state.board` are one
  concrete board (for example `6h9sQdKd`), and they agree in every V4 row.
  `texture_class` is only a label carried beside the board.
- `frequencies` and `action_evs_bb` are objects keyed by Pio action code
  (`c`, `f`, `b1170`), each a 1,326-entry vector: one value per exact two-card
  holding, in the order `card=rank*4+suit; combo=b*(b-1)/2+a; 2c2d=0..AhAs=1325`
  (the same order Training's V2 bridge binds to). `policy_evs_bb` is one
  1,326-entry vector; `solver_ranges.OOP/IP` are the two reach vectors.
- Checked on a sampled turn row: 62 holdings in the acting player's range, all
  62 have EVs, none in range lacks one, and `policy_evs_bb` equals
  sum(frequency x action EV) to 0.000002 bb.
- `complete_public_state` gives pot, amount to call, both stacks behind, the
  acting player, both positions and every postflop action so far, in chips.
- `selection_receipt` (800 to 856 boards) appears only on the M2 holdout rows.
  It is the dataset's record of which boards were drawn for the holdout, not a
  list of boards the row averages over.

20,912 rows use node schema `pio-policy.v4` and pass every structural check
the new reader makes. 472 use `pio-policy.v3`, which has no
`complete_public_state`; they cannot state their pot, stacks or line and are
refused.

## 2. What the rows do not carry

These are the reasons the code stops short of serving.

1. **The preflop action and the input ranges are not in the row.**
   `public_history` starts at the flop. Preflop is only a label (`pot_type`:
   `srp`, `limped`, `3bet`, `4bet_plus`) plus a root pot and a
   `range_bundle_checksum`. A solver answer is the answer for a pair of
   starting ranges; a player shown the board and pot but not how the hand got
   there is not being shown the exact spot. The range files live in the horse
   input bundles, not in this repo's Training path.
2. **Most contexts are authored, not real game lines.** In the r7 datasets
   every non-heads-up context is BB versus BTN with a 5 bb root pot whatever
   the table size (4 to 10 handed), and the heads-up "limped" context has a
   5 bb pot with 10 bb behind, which no heads-up limp produces. They were
   built to cover the horse model's feature space. Only the r8 cash dataset
   (6,500 rows, 80 bb behind, 6-max and heads-up single-raised pots with
   position-specific pots of 5.5 to 7.8 bb) looks like ordinary cash spots.
3. **No convergence evidence in the row.** The worker checks achieved
   exploitability against `solve_accuracy` (at most 1% of pot) and logs it,
   but does not export it with the node. Training's contract
   (`v2ArtifactEnvelopeIsExact`) requires that figure. For ICM solves the
   worker does not check chip exploitability at all (`pio_upi.py:1096-1103`).
4. **Row "validated" is not dataset "validated".** `gto_v31_datasets`:
   only `...-r7-corrected-r1` (6,955 rows) is `validated` at dataset level.
   r8 cash (6,500) and r6 (382) are `rejected`; the rest, including the
   first r7 run (6,099 rows, superseded by the corrected run), were never
   sealed. The rejections are about the fitted horse model, not obviously
   about the raw solves, but nobody has ruled on whether Training may use
   solves from a rejected or unsealed dataset. `gto_v31_program_state` is
   `parked`.
5. **ICM rows cannot show their ICM situation.** See section 3.

## 3. Is `tourney_icm` really ICM?

Yes, the solves are ICM-aware; the label is not cosmetic. 8,092 rows have
`objective = 'icm'` with a pinned `utility.icm_model` (model id, both stacks,
`payout_per_chip`, snapshot checksum). The worker installs that model in Pio
with `set_icm` / `set_icm_point` (README "Required approved inputs" item 3),
and the pipeline has an ICM activation self-test. This is different from the
`scripts/preflop-deep/COVERAGE.md` warning, which is about chip-EV solves
carrying an ICM name. Three cautions:

- The models are **authored** (`authored.mtt.bubble.srp.20`,
  `authored.r3.spin_ladder.srp`), a two-player utility curve derived from an
  invented field, not a real tournament.
- The EVs are **BB-equivalent payout equity, not chips**.
- The row holds only the model id and a checksum. The payouts and the other
  players' stacks, which are what make it an ICM decision, are not in the row.
  A question cannot honestly say "bubble, these payouts, these stacks".
- `gto_v31_spin` mixes chip-EV rows and ICM (`spin_ladder`) rows under one
  `game_type`, so objective must be read from the node, never from the name.
  `gto_v31_tourney_ev` is plain chip EV.

## 4. Every gate between a validated row and a served question

| # | Gate | Where | V31 row |
|---|------|-------|---------|
| 1 | Family and stack allowlist | `src/services/SolverPolicyService.js:53-62`, used at `:994-1031` | no `gto_v31_*` family |
| 2 | Same allowlist hard-coded in SQL | RPC `public.training_solver_spot_candidates_v1` (`allowed` CTE) | refused |
| 3 | Catalog registration | table `training_solver_artifact_catalog` (2 rows), joined in the RPC | not registered |
| 4 | Catalog join on `strategy_matrix_v2 ->> 'position'` | same RPC | V31 has no top-level `position` |
| 5 | Provenance authority join, incl. top-level `source_combo_order_sha256` and `training_game_contracts_sha256` | same RPC, table `training_solver_provenance_authority` (1 active row) | 0 V31 rows match |
| 6 | Row filter by `strategy_matrix_v2.position` | `SolverPolicyService.js:1034-1045`, `:1158` | fails |
| 7 | V2 envelope: `pot_bb`, `eff_stack_bb`, `rake`, `tree_geometry`, `convergence`, range checksums, `hero`, top-level `board` | `src/utils/v2Matrix.js:65-108`, called from `v2ToAppMatrix` `:363-367` | all absent, returns null |
| 8 | Matrix selection never falls back | `src/lib/training/solverMatrixTrust.js:69-81` | null |
| 9 | Record normalisation | `SolverPolicyService.js:795-808` (`invalid_v2_payload`), `:1161-1162` | dropped |
| 10 | Scenario hash grammar (`flop_<family>_<pos>_<n>bb_<board>`) | `src/lib/training/solverRowIdentity.mjs:152`, used at `SolverPolicyService.js:404-430`, `:756-760` | `v31:...` does not parse, so no board, no hero |
| 11 | Provenance completeness | `src/lib/training/customSolverSpotContract.mjs:100-121` | fails (needs gates 7 and 10) |
| 12 | Exactness in the answer | `SolverPolicyService.js:1229-1272` | not reached |
| 13 | Pool and question build | `src/engines/DeterministicGTOEngine.js:1536`, `:1623` | no scenarios |
| 14 | Game config: every postflop game asks for `postflop_complete` at 100 bb | `src/services/PIOQueryService.js:35` (`getGameConfig`) | no V31 row is 100 bb |
| 15 | Campaign eligibility | `src/lib/training/trainingAttemptDelivery.mjs:285`, solver branch `:354-372` | needs `SOLVER_EXACT`, complete key, exact disclosure |
| 16 | Cache write trigger | `supabase/migrations/20260907060000_training_cache_truth_contract.sql` (`fn_training_cache_row_is_valid` `:1103`, exact branch `:1176-1192`; policy shape `:288-306`, `:839-897`) | needs artifact id, scenario hash, `provenanceComplete = true` |

The V31 rows are a different artifact format, not a V2 row that is missing
from a list. Registering them in the catalog would change nothing: gates 4, 5,
7 and 10 would still refuse every one.

## 5. What was built

`src/lib/training/pioV31Spot.mjs` (pure, no database, not imported by any
serving path):

- `readPioV31Spot(row)` validates a row and returns the exact spot: board,
  street, hero and villain position, pot, amount to call, both stacks behind,
  postflop action so far, legal actions with sizes, objective and EV unit. It
  refuses V3 nodes, more than one node, and any row whose board, street,
  positions, acting player, action sets or vector lengths disagree.
- `pioV31AnswerForHolding(read, [card, card])` returns the solver's frequency
  and EV for every action for that exact holding. It refuses a holding blocked
  by the board, a holding outside the solver's range at the node, frequencies
  that do not sum to 1, and a policy EV that does not reconcile.
- `gradePioV31Action(answer, code)` grades by EV loss.
- Every spot carries `servingBlockers`. It is never empty today, by design.

Tests: `__tests__/pio-v31-spot-reader.test.mjs`.

## 6. Grading

An action is correct when its EV is within a tolerance of the best action's EV
for that exact holding:

    tolerance = max(0.05 bb, 0.5% of the root pot)

- 0.05 bb is the pipeline's own `max_action_regret_bb` quality gate.
- The solver stops when exploitability is under `solve_accuracy`, at most 1%
  of the root pot. An EV gap below that scale is solver noise, not a player
  error. Half of the cap keeps the tolerance at 0.05 bb for the common 5 to
  8 bb pots and widens it only for large pots (0.225 bb in a 45 bb 4-bet pot).
- Frequency is shown but does not decide correctness: in equilibrium every
  action the solver mixes has the same EV, so the EV test already accepts
  them, and it also correctly accepts a near-zero-frequency action that costs
  nothing.

Shown to the player after answering: the solver's frequency for each action
with this exact hand, the EV of each action in bb, the EV lost by their
choice, and the best action. For ICM rows the unit must read "tournament
equity, in bb equivalents", never "chips".

## 7. Which games each family can honestly feed

No game today. Once section 8 is done:

| Family | Rows (V4) | Honest use |
|--------|-----------|------------|
| `gto_v31_cash`, r8 dataset, 80 bb | 6,500 | 6-max and heads-up cash postflop games (`cash-012`, `cash-025`, `adv-001`..`adv-020`, `bluff-catcher`, `mixed-strategy-lab`, `hand-lab`, `quiz-gauntlet`, `study-group`), each needing a config entry for this family at 80 bb instead of `postflop_complete` at 100 bb, and only after the dataset question in section 2.4 is answered |
| `gto_v31_cash`, r7 datasets (10, 40, 80 bb) | about 3,700 | none as real-game spots; the contexts are authored |
| `gto_v31_tourney_ev` (chip EV, 40 and 80 bb) | about 1,300 | tournament chip-EV postflop, same caveat about authored contexts |
| `gto_v31_spin` chip-EV rows | about 1,300 | spin chip-EV postflop, same caveat |
| `gto_v31_spin` ICM rows, `gto_v31_tourney_icm` | 8,092 | none until the payout snapshot can be shown with the question |

## 8. What has to happen before serving (in order)

1. Owner ruling: may Training use solves from the `rejected` r8 dataset and
   from unsealed datasets, or only from `...-r7-corrected-r1`?
2. Horse pipeline: export, per row or per dataset, (a) the preflop line and
   the two root ranges (or a resolvable reference Training can read), (b) the
   achieved exploitability, (c) for ICM, the payout snapshot. Without (a) the
   question cannot show the action so far.
3. Database (new migration, not written yet because its filter depends on 1
   and 2): a V31-specific catalog and RPC. Sketch, NOT a migration:

       -- CREATE TABLE public.training_solver_v31_catalog (
       --   artifact_id uuid PRIMARY KEY REFERENCES public.solved_spots_gold(id),
       --   dataset_key text NOT NULL, game_type text NOT NULL,
       --   stack_depth int NOT NULL, street text NOT NULL,
       --   hero_position text NOT NULL, objective text NOT NULL,
       --   registered_at timestamptz NOT NULL DEFAULT now());
       -- INSERT ... SELECT g.id, split_part(g.scenario_hash, ':', 2), ...
       --   FROM public.solved_spots_gold g
       --   WHERE g.quality_status = 'validated'
       --     AND g.strategy_matrix_v2 ->> 'schema' = 'smarter-poker.pio-artifact.v31.1'
       --     AND g.strategy_matrix_v2 -> 'nodes' -> 0 ->> 'schema' = 'smarter-poker.pio-policy.v4'
       --     AND split_part(g.scenario_hash, ':', 2) IN (<datasets ruled usable>);
       -- plus a SECURITY DEFINER read RPC mirroring
       -- training_solver_spot_candidates_v1, and the cache trigger taught the
       -- new source system.

4. Code: `SolverPolicyService` reads the new RPC and builds its answer from
   `pioV31Spot.mjs`; `buildQuestionFromScenario` deals a hero hand only from
   holdings with reach in the solver range; game configs for the families in
   section 7; eligibility and the cache trigger accept the new source with its
   own disclosure text; `servingBlockers` must be empty for a spot to serve.

## 9. Not done

- No serving wiring, no migration file, no database write.
- The reader was tested on fixtures shaped like production rows. It was not
  run in Node against a real row (a row is about 64 KB); the same consistency
  rules were instead run in SQL across all rows (20,912 of 20,912 V4 rows
  pass).
- Whether the r7 input ranges are solver-derived or hand-authored was not
  established.
