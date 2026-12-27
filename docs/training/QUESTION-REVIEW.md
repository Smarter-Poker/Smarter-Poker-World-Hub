# Individual Training question review

Every displayed question requires both the existing source authority checks and an individual editorial approval. A validated warehouse row, a signed grading receipt, a published cache row, a quality badge, or a correct-looking explanation is not individual approval.

## Current content release state

The checked-in ledger contains thirty individually reviewed, rewritten Cooler
Cage (`psy-003`) standalone concepts. The exact canonical questions, reviewer
identity, review time, per-question rationale, checksums and validation results
are retained in [the December 9 evidence](reviews/2026-12-09-cooler-cage.json) and [the December 13 evidence](reviews/2026-12-13-cooler-cage.json).
The reviewer is an independent AI agent, not a human reviewer or a licensed
solver certificate. The record follows inspection of every question, each of
its four alternatives, the selected answer and its explanation; mechanical
validation alone did not create an approval.

[Session Stamina, Bankroll Mind and Winners Tilt](reviews/2026-12-13-session-limits.json)
each add thirty individually reviewed exercises on respecting limits, tracking
attention and evaluating decisions after wins. The scenarios use stated
personal limits and simple arithmetic. They supply no stake recommendations,
medical diagnoses or solver advice. The shared packet keeps separate proposal
and rehearsal hashes for each game in `banks`.

Tilt Control (`psy-001`) has thirty additional [individually reviewed concepts](reviews/2026-12-13-tilt-control.json).
Combo Counting (`adv-013`) has sixty [individually reviewed arithmetic exercises](reviews/2026-12-13-combo-counting.json).
Each v3 prompt lists the cards to remove and the hand classes to count. The
independent verifier enumerates unordered pairs in the remaining deck and
checks every class, the four choices, the answer and the explanation. Run
`node --test __tests__/training-combo-arithmetic.test.mjs` to reproduce it.
The older v2 cache entries include unrelated betting metadata and remain
outside this approval. [Autopilot Escape](reviews/2026-12-13-autopilot-escape.json) and
[Mind Master](reviews/2026-12-13-mind-master.json) each add thirty reviewed
mental-game exercises. Their option IDs are balanced across independently
ordered slots. Each signed submission determines the visible order without
changing the ID used to grade the answer. None of these eight banks supplies
solver action advice.

[EV Calculations](reviews/2026-12-13-ev-calculations.json) adds 60 individually
reviewed river arithmetic questions. Thirty ask for break-even equity and
thirty ask for call EV relative to folding with stated equity. The pot is
given before the opponent bets. The call closes action and rake is zero.
The independent test settles the winning and losing outcomes in chips for
each option. There is no solver strategy or estimated equity. The fixed bank
is shared across unlocked levels, with the requested level bound to grading.
Run `node --test __tests__/training-ev-arithmetic.test.mjs` to reproduce the checks.

[C-Bet Academy](reviews/2026-12-13-flop.json) adds 35 individually reviewed
flop decisions from licensed PioSOLVER 3.8.0 on M1. Each question uses one
distinct six-handed cash board at 80 BB effective on the flop, no rake and
authored preflop ranges. The recorded starting stacks vary. Each pot includes
the posted blinds and the opening and calling contributions. The opener
acts after the caller checks. Reach is conditional on the specific flop and
holding. The measured exploitability ceiling is 0.5% of the root pot.
Review was performed by AI agents. The source is the exact artifact ID and
checksum in each packet, in solved_spots_gold under training.cash.six.srp.80.20261213.
This is a postflop solve and makes no claim about optimal preflop play.
Regular credit starts at 5% unrounded frequency. Randomizer mode tests the
assigned roll. EV loss is measured separately and can be zero on a miss.

[Mixed Strategies](reviews/2026-12-13-mixed-strategies.json) uses 34 distinct
approved boards from the same 80 BB source with a different holding on every
board. At least two actions have 20% frequency or more. A regular answer
earns credit at 5% or more. The most frequent action can differ from the
highest EV action. The signed randomizer checks the assigned roll separately.
This is a second use of existing sources and adds no new solves.

[Position Power](reviews/2026-12-13-position-power.json) and
[Texture Reading](reviews/2026-12-13-texture-reading.json) each draw on the
35 recorded M1 flops. Their holdings differ from those already covered on
each board. Position Power asks about acting last and explains pot size after
a call. Texture Reading examines suits and flush possibilities. Regular and
randomizer scoring use the same frequency rules as Mixed Strategies.

No legacy solver question has been certified under this process. A request
without enough eligible individually reviewed questions returns HTTP 422 with
code TRAINING_QUESTION_REVIEW_REQUIRED and the message "This Game Is Waiting
For Individually Reviewed Questions." Do not populate this ledger with
invented approvals to make the remaining catalog appear available. Corrected
authored concepts do not certify tournament or GTO strategy banks.

## What a review binds

A record identifies the game and exact question. SHA-256 digests bind the entire canonical payload, the answer/options/explanation/policy, and the source artifact/provenance. Only session transport metadata, displayed level, and the derived question-contract report are excluded from the content digest. A changed hand, board, stack, ante, action, answer, explanation or source needs a new review. Source authority seals remain mandatory.

The runtime imports approvedQuestionReviews.mjs, which reads approvedQuestionReviews.json. The records stay in JSON so webpack does not parse the ledger into the server compilation graph. Neither browser metadata, request parameters, database quality_status nor environment flags can approve a question. Both initial receipt issue and receipt verification re-check the current ledger. A revocation overrides all approvals of that exact fingerprint, including old snapshots and saved receipts. Historical scores remain stored; the revoked instruction is no longer displayed.

## Review procedure

1. Export the complete canonical question after cache-policy reconciliation, including the persisted policy checksum. Keep its exact source artifact and solver inputs with the review evidence.
2. Run:
   node scripts/training-question-review.mjs candidate canonical-question.json --game-id mtt-001 --artifact source-artifact.json
   The optional artifact argument compares actual file bytes with the canonical source checksum. The result is a pending review packet, never an approval.
3. Inspect every choice, the answer, all displayed explanation, exact ranges/holding, complete prior action line, starting stacks, blinds/ante, recorded contributions, pot, and utility model. Fill the named reviewer, timestamp, evidence reference and written rationale only after completing that review.
4. For a solver question, record its exact node/state fingerprint, artifact checksum, measured exploitability with units and permitted maximum, and the full-path reach probability for this holding. The supported training policy excludes reach probability below 0.0001; a small positive leaf weight by itself is insufficient. Explain why the prior line is relevant and why the specific answer follows. This threshold is a training inclusion policy, not proof of solver correctness.
5. Set this one packet's status to approved, then run:
   node scripts/training-question-review.mjs validate completed-review.json
   The command checks evidence binding, source authority and all supported difficulty presentations. It does not run a solver or replace the review.
6. Append the completed review record to the trusted ledger through the normal protected source review route. Include the exact question/source evidence in the change review. No command automatically edits the production ledger or database.
7. Audit approved content against the current canonical export:
   node scripts/training-question-review.mjs audit canonical-questions.json

Psychology campaign levels share individually reviewed curated scenario IDs.
The imported level orders candidates and stays intact in the cache. Campaign
access, signed targets, progress, and recovery use the requested unlocked level.
C-Bet Academy also reuses its fixed bank across unlocked levels. Other
hand and chart queries retain their own level restrictions.

An approved subset can be released without approving the legacy warehouse.
Initial batch and single-question cache reads select nonrevoked candidate IDs
from the trusted ledger in bounded 50-ID queries, retaining game, level, source
and drill filters. Unreviewed legacy rows cannot consume the candidate read
or sampling caps. This ID index is only a selector: every current question body
still must pass its exact fingerprint, source, presentation and round checks.
Saved hands, signed duels and continuation requests retain their exact identity;
an unavailable original question is never replaced with an unrelated one.

## Mechanical constraints

An authored exercise must expose four distinct choices. A hand question may expose two, three or four distinct choices if each is matched to a recorded legal solver action and its exact label. For two- and three-action nodes the complete exact policy, quality seal, complete key, and all legal actions are mandatory; a truncated, padded, fallback, or altered action set is ineligible. Difficulty grouping may not change the reviewed choices or answer mapping. Never invent illegal actions or zero-evidence padding.

### Current difficulty eligibility

The existing JavaScript and PostgreSQL difficulty contracts still group some four-action questions at beginner/standard difficulty. For example, Check plus bets in three different sizing bands becomes Check plus three renamed grouped choices. The individual-review gate refuses that changed presentation, and the review CLI refuses approval when any supported difficulty changes the reviewed IDs, labels, answer, frequencies or EV evidence. A question passing only the expert presentation is not eligible for the all-difficulty review workflow.

Some genuine four-action questions preserve their exact choices at every difficulty because grouping would otherwise produce fewer than four choices. Complete two- and three-action nodes likewise retain the original action set through the existing JavaScript and PostgreSQL exact-action fallback. This preserves the difficulty bound to the attempt, rather than changing it to `exact`.

Admission of a sparse node still requires the existing full per-question review, source authority, complete recorded hand/accounting, reach and convergence evidence, and identical presentation at every supported difficulty. The two- and three-action contract relies on the existing exact-action fallback in `applyDifficultyToQuestion` and PostgreSQL `fn_training_grade_delivered_policy_v1`; it does not change either grader. Any future grouping behavior change requires coordinated JavaScript and PostgreSQL parity qualification. Never relabel the signed difficulty or loosen source/review matching. See the focused regression cases in `__tests__/training-question-review.test.mjs`. No legacy question is approved by the action-count change.

### Recorded hand and round constraints

Every table seat must have its recorded, distinct starting stack. The full recorded action history is replayed to verify committed chips and the displayed pot. Tournament formats require a full one-big-blind big blind ante, debited from the big blind and included in the pot. Changing displayed ante or stacks without changing and re-solving the source is forbidden. The renderer receives remaining stacks derived from this recorded vector, including folded seats.

ICM instruction needs the matching ICM utility model, payouts and measured tournament utility. Chip-EV output cannot be relabeled as ICM. Explanations about range advantage, blockers, equity and frequencies must be supported by the same artifact, not inferred from generic heuristics.

Round selection must use reviewed scenarios with varied starting depths. A new holding at the same state is not a new scenario. Do not randomize solved stack sizes to manufacture variety.

Standalone authored concept and exact-arithmetic questions can be reviewed without a fictitious hand, stacks or ante. They still need four distinct answers, a bound correct answer and explanation, a real source/rationale, the curated source authority seal, and an individual approval. They must not claim solver-exact GTO authority.

## Revocation

Run:
node scripts/training-question-review.mjs revoke completed-review.json --reason "Describe the exact defect"

Complete the revoking reviewer identity and timestamp, then append the resulting revoked record through protected source review. Retain the original approval. Never remove the old record or replace its fingerprint in place. Corrected content needs a new exact fingerprint and a new individual review.

## Verification

Focused tests are in __tests__/training-question-review.test.mjs. Existing receipt cryptography and persistence protocol tests use explicitly bound fixture services, isolated from the runtime static ledger. Runtime exports always bind the actual reviewer. There is no test mode or request-controlled bypass.

## Suit comparison source scope

Only the 38 ordered pairs in suitComparison.mjs are eligible for the adv-002
comparison lesson. Their 76 holdings use the M1 dataset above on 34 boards.
The comparison asks which holding checks back more frequently after a check.
Both positive frequencies being equal and both being zero are separate answers.
The authored preflop ranges and fixed no-rake model limit each observation to
that solve. A change in frequency alone cannot establish its cause.

The phase 6 authority test pins the projection to the replay digest. To verify
the original inputs on a machine with the licensed archive, run
`node __tests__/training-suit-comparisons.test.mjs --m1-archive PATH`.
This scope permits no action grading, new model use or holdout access.
Every comparison still requires its own reviewed prompt, choices and feedback.

[Suit & Blocker Lab](reviews/2026-12-13-suit-comparisons.json) uses 30 pairs
with a difference of at least 48 percentage points, four pairs that always
check and four pairs that never check in the recorded solution. The two
hands are alternatives. They may share a card with each other, never with
the flop. Each answer compares the recorded rates before display rounding.
The signed level uses the same reviewed bank at each unlocked level.
The cache stores conceptual answer keys separately from the evidence used
to derive them. The UI labels the holdings A and B and numbers the shuffled
answers to avoid confusing an answer shortcut with a holding.

## December 13 catalog expansion

The remaining thirteen mental-game banks contain thirty questions apiece.
The [mental skills records](reviews/2026-12-13-mental-skills.json) bind the
scenario, four responses, answer and coaching. An aligned one-hot answer
key is a grading representation. Its percentages do not describe poker
strategy. The cache preserves the original reconciliation metadata.

Eighty former drills now teach calculation skills under explicit assumptions.
They contain thirty exercises each in the [tournament](reviews/2026-12-13-catalog-mtt.json),
[cash](reviews/2026-12-13-catalog-cash.json), [Spin](reviews/2026-12-13-catalog-spins.json)
and [advanced](reviews/2026-12-13-catalog-adv.json) packets. An exercise's
PIO cache kind is a legacy storage discriminator. Its source classification
is CURATED. Neither the given fold rates nor assumed equities are estimates
of an optimal policy. Standard ICM exercises calculate finishing probabilities
and payouts from the stated stacks and prizes. They do not recommend actions.

AI review covered the templates, game rules and option construction. Each
record includes the exact presented alternatives and an independent numerical
check from the displayed inputs. The process includes programmatic checks and
does not constitute human certification. The trusted server ledger reads
these individual reviews from catalogExerciseReviews.json through catalogExerciseReviews.mjs. Source order and
slots identify fixed questions. Never reshuffle the lesson registry or edit
an approved example without reviewing its replacement.

Run `node --test __tests__/training-catalog-exercises.test.mjs` for independent
recalculation, grading and tampering checks. The standalone delivery tests
exercise both endpoints with signed receipts and enforce the requested level.
For these finite libraries, earlier attempts inform rotation only. Within
a live attempt its allocated questions remain excluded.
