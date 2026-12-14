# Validated V31 Pio Spots In The Postflop Cash Games

The horse V31 PioSOLVER exports in `solved_spots_gold` are one decision node on
one concrete board, with every holding's strategy and every action's EV. This
directory turns them into SOLVER_EXACT Training questions.

## What Is Served

| Dataset | Rows | Table | Stacks |
|---|---|---|---|
| `horse-v31-public215-cash-r8-20261107` | 6,500 | heads-up and 6-handed | 80 BB behind at the flop |
| `horse-v31-public215-independent-20261030-r7-corrected-r1` (cash, 9-handed) | 780 | 9-handed | 40 BB behind at the flop |
| `training-wave2-pio380-20261201` (`gto_v31_training_cash`) | 751 | 6-handed cash (3-bet, 200 BB deep, 125%–200% overbet, 2 BB UTG live straddle) | 89–197.5 BB behind at the flop |
| `training-wave4-spin-pio380-20261202` (`gto_v31_training_spin`) | 555 | 3-handed Spin limped pots (185 BTN limp, 179 SB complete) & Heads-Up Spin 20 BB SRP (191) | 18–19 BB behind at the flop |
| `training-wave5-pio380-20261202` (`gto_v31_training_cash` / `mtt` / `nodelock` / `cash_raked`) | 568 | 6-max 100 BB 4-Bet Pots (`156`), 9-max 12 BB BBA Stop & Go (`141`), Node-Locked Exploitative trees (`78`), and 5% 2 BB-cap Raked Cash (`193`) | 10–97.5 BB behind at the flop |

From the r7-corrected run the spin solves (3-handed, 20 BB behind, chip EV),
the 6-handed tournament chip-EV solves (40 BB behind, counted in tenths of a
big blind), and all 11 single-raised ICM models (bubble, final table, in the
money, pay ladder, satellite, spin jackpot ICM and spin top-2 payout ICM) are
served too. Chip-EV spin/tournament questions carry no ante and no payout
model and say so ("chip EV (no ICM), no ante"); ICM questions verify the exact
SHA-256 checksum of their payout and field-stack snapshot in
`src/lib/training/pioV31IcmModels.mjs`, seal `tournamentUtility` and `payouts`
into the canonical key, measure every action in `bb_equivalent_payout_equity`,
and display the exact stage, remaining players, payouts and field stacks.

From the `training-wave2-pio380-20261201` run (solved on M1/M2 PioSOLVER 3.8.0
to <= 0.5% pot exploitability under the isolated `gto_v31_training_cash` family),
3-Bet Pots (`cash-007`), Deep Stack Cash 200 BB (`cash-009`), Overbetting
(`cash-015`), and Straddle Games (`cash-019`) carry explicit verified
`line_proof.preflop_line` metadata checked against `root_pot_chips` and
positions; any row whose preflop pot math disagrees fails closed.

Only zero-rake nodes with a verified preflop line (single-raised reconstruction
or verified `line_proof.preflop_line`) and verified objective (cash EV, chip EV,
or cryptographically verified ICM) are served. Unverified ICM rows, limped pots,
unverified 3-bet pots, other datasets and other table sizes are refused by
`src/lib/training/pioV31Question.mjs`.

The r8 dataset was rejected at the horse-model stage: the fitted horse
policy's held-out policy EV error was 0.098 BB against a 0.05 BB gate. That
rejection is about the model, not the solves (zero invalid source rows). Every
holding is still re-reconciled before it becomes a question: its frequencies
must sum to one and the exported policy EV must equal the frequency-weighted
action EV.

## How A Row Becomes A Question

1. `readPioV31Spot` (pioV31Spot.mjs) validates the row and the exact node.
2. `reconstructPioV31Preflop` proves the preflop line. In a single-raised pot
   the raise is (root pot - dead blinds) / 2, the opener is the earlier seat
   in preflop order, and `line_proof.preflop_aggressor_solver_player` must
   name that seat. Anything else is refused.
3. `buildPioV31Question` builds the complete decision key (every seat, stacks,
   blinds, zero rake, the whole action line, exact legal actions in chips),
   the sealed `smarter-poker.solver-policy.v1` policy with measured per-action
   EV, and the player-facing question. The node's own actions are the answer
   choices: two or three in these trees, never padded with an action the
   solver did not evaluate (question contract `solver-node`). Facing an
   all-in, the choice is the usual Yes/No call question.
4. `pioV31Catalog.mjs` decides which games deal a node by what the node is
   (street, node role, position, raise available, seats, dataset).
5. `materialize.mjs` deals holdings weighted by how often the solver holds
   them, splits each game into ten levels by how clear the decision is, and
   writes 60 questions per level per game. The database trigger re-derives and
   checks every row and refuses anything it does not seal SOLVER_EXACT.

## Hand Strength Lessons

Value Extractor, Equity Denial, Pot Control and Bluff Catcher pick spots by
the dealt hand's exact showdown equity against the opponent's solved range at
the node (`src/lib/training/pioV31Equity.mjs`: full enumeration, every
opponent holding weighted by its reach, card removal exact; the evaluator is
pinned by the 2,598,960 five-card category counts):

- Value Extractor: river, bet or check, equity at least 70%.
- Equity Denial: turn, bet or check, at least 60% as the hand stands and at
  least 8 points less once the river is dealt (the opponent has real outs).
- Pot Control: turn or river, bet or check, equity 40% to 65%.
- Bluff Catcher: river, facing a bet, equity 20% to 65% against the betting
  range.

The equity only chooses the lesson; grading is always the solver's own
frequencies and EV. The measured equity is shown in the explanation.

## Games

C-Bet Clinic (cash-002), Barrel Strategy (cash-003), Position Power
(cash-006), 40BB Short Stack (cash-010), Donk Defense (cash-011), River
Decisions (cash-012), Check-Raise (cash-013), Check-Raise Art (cash-014),
Probe Bets (cash-017), Blind vs Blind (cash-018), Mixed Strategies (cash-021),
Texture Reading (cash-022), Cash King (cash-025), Value Extractor (cash-004),
Equity Denial (cash-023), Pot Control (cash-024), Bluff Catcher
(bluff-catcher), MDF Defender (adv-012, every facing-bet node), Solver Mimicry
(adv-001), Hand Lab V2 (hand-lab), Mixed Strategy Lab and Indifference Theory
(mixed hands; Indifference Theory needs the top two actions within 0.1 BB),
Phase Shifting and Spin Master (spins-005, spins-010: spin solves only) and
MTT Champion (mtt-025: tournament chip-EV solves only). A spin or tournament
spot is never dealt in a cash lesson, nor the reverse. Their configs carry
`validatedPioCatalog: true`; batch-preload and get-question read only their
`pio31:` SOLVER_EXACT rows, and the engine tops a round up only when the
catalog cannot fill it. "Train This Hand" opens the catalog game for the
hand's street and deals solved spots like the hand from that game.

## Running It

```
SUPABASE_ACCESS_TOKEN=... node scripts/training-pio-v31/materialize.mjs --dry-run
SUPABASE_ACCESS_TOKEN=... node scripts/training-pio-v31/materialize.mjs --write
```

Question ids are `pio31:<game>:<artifact>:<holding>`, so a rerun rewrites the
same rows and prunes only this generator's rows the new build no longer deals.

## Checks

- `__tests__/pio-v31-spot-reader.test.mjs`: the reader.
- `__tests__/training-pio-v31-serving.test.mjs`: preflop proof, refusals, the
  sealed question through the question contract, delivery eligibility,
  grading, the cache filter, the registry, and the real batch route over a
  seeded cache.
- In production, every written row is sealed by the database itself:
  `SELECT game_id, quality_status, count(*) FROM training_question_cache WHERE question_id LIKE 'pio31:%' GROUP BY 1, 2;`

## Why It Was Not Served Before, And What Keeps It Right

The reader marked every row unservable because the preflop line and the
convergence were not written in the row. Both are provable: the line from the
single-raised-pot arithmetic checked against `line_proof`, convergence from
the V31 worker's refusal to export a cash solve above `solve_accuracy` (at
most 1% of the pot). The question contract required four choices, which a two
or three action Pio node cannot honestly fill; it now accepts the complete
sealed node and nothing less. Each of these is pinned by a test that fails the
build if it regresses.

### Fixed-depth C-Bet Academy and Mixed Strategies review

The original input approval for `training.cash.six.srp.80.20261213` remains
`cash-002` only. A separate protected change to `src/lib/training/fixedFlopPractice.mjs`
defines an additional read-only purpose for Mixed Strategies (`cash-021`).
It covers only the listed 34 M1 artifact IDs, checksums and exact new holdings
from input bundle `7aa9d8b5-37d5-5d99-8c24-453238f68de8`. Two actions must
each reach 20% and none may exceed 80%, before rounding. The remaining
board has no qualifying unused mix. Do not re-ingest, alter the producer
approval, use holdouts or promote a model. Each new question must pass
independent review and cache qualification before enabling game coverage.
Recognition gives no question approval. The six seats
must have distinct recorded starting balances. The two players have 80 BB
effective after the preflop payments. The solved game starts on the flop
with authored ranges and zero rake. It makes no equilibrium claim about the
preflop opens or calls. Only a natural check to the in-position raiser
at `r:0:c`, with Check and three recorded bets at 25%, 50% and 75% of
the pot rounded to chips, belongs in the exercise. Keep M2 holdouts out.

For these dedicated lessons, use a different unordered flop on every question
in a round. All other rounds still require distinct starting depths. Every
question remains subject to the individual review procedure in
`docs/training/QUESTION-REVIEW.md`. Include the measured stopping
exploitability and admitted maximum as percentages of the root pot
(`percent_of_root_pot`, maximum 1). The recorded measure must come from
the actual solve receipt. A configured stopping criterion alone is insufficient.

Bind `evidence.reach` to the source manifest checksum and record
`condition: holding_and_flop`, `ipWeight`, `oopCompatibleOnBoard` and
`oopCompatibleAfterCheck`. Inspect the original ranges and the actual node
vectors in the same combo order. Exclude holdings blocked by the flop or
Hero's two cards. Verify Hero has positive starting weight and the opponent
has no new mass after checking. For this single-action path, the conditional
probability equals the remaining opponent mass after the check divided by
the compatible opponent mass at the root. The probability of dealing these
cards is a separate quantity.

The regular four-choice exercise asks for a play with at least 5% solver
frequency. The grade comes from the unrounded distribution. EV loss is a
separate measurement. An action with the same EV can be rare. The offline
`gradePioV31Action` tolerance diagnostic does not determine the player's
score. Randomizer mode grades adherence to the assigned roll.

### Additional fixed-flop consumer scope

Position Power (`cash-006`) and Texture Reading (`cash-022`) use the same
signed M1 run as C-Bet Academy. Only the two separately listed holdings for
each of the 35 exact artifact IDs and checksums in `lessonSources` are
eligible, one per game in that order. All 70 are distinct from the other
lessons on their respective boards. This read-only use adds no input,
solution, holdout, model, or previous approval changes.

Position Power covers acting last after a blind checks. Compare a check-back
with a called bet using the exact chip amounts. Texture Reading describes
the visible suits and pairing of each flop. Neither exercise supplies a turn
strategy or explains solver frequencies by inferring a cause. Keep both
behind their own game-specific question reviews and installation checks.
