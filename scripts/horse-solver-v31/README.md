# Certified Horse V31 NLH Solver Pipeline

This directory is the source-artifact producer for Horse Brain Phase 4. It is
offline infrastructure. Nothing here is imported by the horse action clock,
and it has no OpenClaw dependency.

## Security and release boundary

- M1 and M2 receive different 32-byte HMAC keys. They never receive a
  Supabase service-role key.
- Signed ingress rejects duplicate keys, non-finite numbers, and integers that
  JavaScript cannot preserve exactly. Contract-side JSON failures, excessive
  nesting, and numeric overflow stop as controlled validation errors.
- The compactor receives a third key. It can register, build, and seal a
  dataset, but it cannot mark a candidate or promote one.
- PostgreSQL validates each raw Pio node, derives compact cells, computes all
  seals, scores M2 as the independent holdout, and rejects incomplete
  coverage.
- The Club Arena offline evaluator owns paired replay and league evidence.
  Promotion remains a separate, explicit `--promote` operation after review.
- `manifest.disabled.example.json` is intentionally non-runnable. Zero
  checksums, missing scenarios, or `enabled: false` always stop the pipeline.

## Required approved inputs

Use `compile_inputs.py --recipe <recipe.json> --source-root <supplied-sources>
--output-root <new-input-directory>` to compile supplied ranges and ICM
snapshots. The recipe records the original range ordering, exact spot context,
source reference, reviewer, and file checksums. The compiler preserves source
bytes, remaps ranges to the canonical artifact order, and writes a derivation
receipt. Its output is unapproved until the normal authenticated approval
operation succeeds. Legacy range names alone do not prove their action-line,
table-size, or stack-depth provenance.

Create one immutable input directory containing:

1. A range-bundle JSON whose file receipts cover every OOP/IP 1,326-combo
   range used by the manifest.
2. `combo-order.txt`, byte-pinned to the exact 1,326-token output of the
   approved executable's `show_hand_order`. The worker attests that live order
   at startup and remaps every range, strategy, reach, EV, and matchup vector
   to the canonical V31 artifact order. The repository deliberately does not
   ship a substitute order file: capture it from the licensed, approved binary
   and approve those exact bytes with the rest of the input bundle.
3. A reviewed ICM/payout model bundle using contract
   `smarter-poker.horse-solver-v31-icm-model.v2`. Each model names the OOP/IP
   starting stacks and monotone interpolation points for both players. Every
   ICM scenario references one model by `icm_model_id`; the worker derives
   `reset_icm_tables`, `set_icm`, and every `set_icm_point` command from those
   pinned bytes. Chip-EV and cash-EV scenarios must use `icm_model_id: null`.
   Models also require `root_pot_chips`, `source_snapshot_path` and
   `source_snapshot_checksum`. The byte-pinned snapshot has contract
   `smarter-poker.horse-solver-v31-icm-snapshot.v1`, `utility_unit: "payout"`,
   `field_stacks_chips`, descending `payouts`, distinct `oop_index`/`ip_index`,
   and `root_pot_chips`. Field stacks are every live player's chips **behind**
   at the root, so conserved field chips equal their sum plus the root pot.
   Interpolation points cover starting stack minus effective stack through
   starting stack plus effective stack plus root pot. Source snapshots must
   represent real frozen tournament inputs; their hash is bound by the model.
   The worker scales each payout utility by conserved chips / remaining prize
   pool before sending it to Pio, a positive scale that preserves preferences.
   Thus ICM `*_evs_bb` exports are **BB-equivalent payout equity**, not chip EV:
   one payout unit is converted at prize pool / conserved chips, then divided
   by chips per BB. Cash/chip EV exports retain ordinary chip EV in BB.
   Unversioned models without this normalization fail validation. Pio's
   [ICM command contract](https://piosolver.com/docs/upi/commands/#alternative-ev-models)
   takes the utility of each final stack, not a chip-denominated EV by default.
4. A complete enabled scenario manifest. Each target declares its exact Pio
   node, board, role, facing kind, size bucket, ordered child topology, and
   owning `machine_id`. M1 is the training split and M2 is the holdout split;
   every compact context must have targets on both hosts, and their board-rank
   signatures must be disjoint. Changing only suits or flop-card order produces
   the same strategic board under suit isomorphism, so it is reproducibility
   evidence rather than held-out evidence and is rejected by the compactor.
   A standalone analytic startup fixture must declare `purpose: "self_test"`
   and be the scenario referenced by the root `self_test` contract. It is
   solved and checked at startup but never harvested, counted in worker target
   totals, or declared as a serving cell. Ordinary scenarios omit `purpose`
   or use `"harvest"`; any other purpose or unreferenced self-test fixture is
   rejected. Historical self-tests referencing real harvest scenarios continue
   to use their ordinary independently assigned exports.

The input bundle approved through `ca_gto_v31_approve_input_bundle` must include
file receipts for the range bundle, combo-order file, ICM model, and the exact
scenario manifest. The dataset registration is rejected unless the approved
scenario-manifest checksum equals `APPROVED_MANIFEST_CHECKSUM`.
Identity fields and file receipts must remain real JSON strings; numeric
coercion, empty path components, dot components, and parent traversal all fail
closed on both the preparer and PostgreSQL sides.

The bundle identity uses contract
`smarter-poker.horse-solver-v31-input-bundle.v2`. It hashes the immutable
range/combo-order/ICM receipts but deliberately not the final scenario-manifest
receipt or human approval note. Its UUID is deterministically derived from
that checksum. This is required because the manifest carries the bundle UUID
and checksum; including the manifest receipt in the same checksum would create
an impossible hash cycle. PostgreSQL separately binds the exact final manifest
receipt at dataset registration, so no provenance is omitted.

`pipeline_files` must name exactly the six executable Python files in this
directory: `contract.py`, `gateway.py`, `pio_upi.py`, `prepare_bundle.py`,
`worker.py`, and `compactor.py`. Omitting a file or adding an unreviewed file
fails closed.

## Deployment order

### Opt-in recorded table source for Training

`smarter-poker.horse-solver-v31-input-recipe.v2` adds a required `scenarios`
array to the existing `contract`, `ranges`, and `models` recipe fields. Each
scenario supplies its complete existing manifest fields and all three new
records: `table_start`, `preflop_line`, and `icm_source_snapshot`. The compiler
validates supplied records against the compiled range checksums, range context,
and actual byte-pinned ICM model source. It writes
`inputs/recorded-scenarios.json` with contract
`smarter-poker.horse-solver-v31-recorded-scenarios.v1`, explicit policy export
V4, and the exact scenarios. The derivation receipt pins that file and the
complete original recipe. Omitted records are not reconstructed.

The initial recorded source contract covers only 2–7-seat single-raised pots
from an original, unforced flop-root solve. Limped, reraised, straddled,
conditional/forced, subgame, and 8–10-seat inputs are explicitly unsupported
by this version. Ordinary legacy recipes/scenarios keep their old contract.
The current exact ICM compiler still supports at most ten live field players;
the table can be a subset of that field only with an explicit unique index for
every table seat. This does not qualify an arbitrary large-field ICM solve.

`table_start` contains exactly `schema: "smarter-poker.pio-table-start.v1"`,
`chips_per_bb`, `big_blind_ante_chips`, and `seats`. Each seat contains
`position` and `starting_chips`; an ICM seat also contains `icm_field_index`.
These are actual pre-hand chips, before posting. Every seat is present, the
starting amounts are distinct, and all chip amounts and conserved totals fit
JavaScript's safe integer range. The supported position maps use SB/BB; add
BTN at three seats, CO at four, HJ at five, UTG at six, and MP at seven.
The preflop action order is early positions through BTN, SB, BB, except that
heads-up SB acts first. Postflop OOP/IP retains the existing physical-order rule.

`preflop_line` contains exactly `pot_type: "srp"`, `opener`, `open_chips`,
`caller`, and `ante_chips`. The opener precedes the caller; they are exactly the
two solved players. An opening raise is at least two BB. Every other seat folds
after posting its blind. Cash uses zero ante; Spin and tournament formats use
one full BB ante, paid by BB once as dead chips in addition to its live blind
or call. Every seat must retain chips after its recorded preflop payment.
The root pot equals all live contributions plus that ante, and the symmetric
Pio stack cap equals the smaller actual OOP/IP remaining stack. For example,
a BTN 2.25 BB raise, BB call, folded SB 0.5 BB, and BB ante 1 BB produce a
6 BB root pot. BTN 22.25 BB and BB 23.25 BB can both have 20 BB behind.
Those values must be authored real inputs for a new solve; they may never be
attached to an old 5 BB solve or randomized to create apparent variety.

`icm_source_snapshot` is null for cash/chip EV. For ICM it contains exactly
`base64` and `checksum`: canonical base64 of at most 64 KiB of the original
strict UTF-8 snapshot bytes, and their SHA-256. The decoded snapshot keeps the
existing seven-field `horse-solver-v31-icm-snapshot.v1` contract and payout units.
Duplicate JSON keys, nonfinite or unsafe numbers, unknown fields, invalid
payouts/indexes, or a mismatched compiled-model source checksum fail closed.
Every table seat's root remaining chips must equal its indexed field stack.
The model's normalization must equal remaining payout pool / (field chips
behind + root pot), within relative tolerance 1e-9 or absolute tolerance 1e-12.

For the existing preparer, give the V4 manifest draft an empty `scenarios`
array and pass `--recorded-scenarios inputs/recorded-scenarios.json`. The
preparer copies those exact compiled scenarios, validates the full manifest
and pinned inputs, and creates the ordinary unapproved immutable manifest
and approval payload. It refuses to overwrite already supplied scenarios.
The existing separately approved full-manifest receipt binds every new record;
the existing input-bundle identity deliberately still excludes that receipt
to avoid its documented hash cycle. A changed table record changes the full
manifest checksum and cannot reuse the prior approval or worker checkpoint.

The exporter emits exactly ten `line_proof` keys for these scenarios: the seven
existing keys, with `schema: "smarter-poker.pio-line-proof.v2"`, plus the three
new records. It requires explicit policy export V4. Ordinary scenarios still
emit byte-identical line-proof V1 data and the same UPI commands. Checkpoint
reuse also compares the complete recorded proof with the validated scenario.

For a recorded target, keep the local `convergence/<machine>/<target>.json`
alongside `artifacts/<machine>/<target>.json`. Both the supervised worker and
M1 presolve save the measured root `calc_results` before committing the
artifact. Resume verifies the measurement and its binding to the canonical
checkpoint. A missing or mismatched measurement stops reuse. The local file
is not sent to the gateway and its digest is an integrity check, not a
signature or the database source checksum. Verify the ingest receipt
separately. The pot fraction applies to cash and chip EV only. Pio ICM uses
its own utility units and needs separate review. Root convergence alone
establishes neither the probability of a path nor approval of an answer.

This version is an independent source prerequisite. Deploy the paired Arena
V4 admission qualification before ingesting any v2 node, then use the existing
approved input, single-writer licensed solver, convergence, materialization,
and individual review routes. No source change admits a dataset or approves a
question. Training additionally retains its trusted ICM snapshot registry:
matching embedded bytes prove integrity/accounting, but an unknown model stays
unservable until independently qualified and explicitly reviewed there.

Hermetic verification uses `test_compile_inputs.py`, `test_pipeline.py`, and
`__tests__/training-pio-recorded-source.test.mjs`, imported by the existing
required solver pipeline suite. The JS suite consumes actual Python compiler
and exporter output, with explicitly synthetic Pio transcripts. The fixture
export command is `python3 -B scripts/horse-solver-v31/test_compile_inputs.py
--export-recorded-fixtures`; it includes full source-manifest and executable
hashes. These test outputs are neither licensed solves nor content approvals.

### Explicit complete solver-state export

The optional manifest field `policy_export_schema: "smarter-poker.pio-policy.v4"`
selects complete offline source export. Omission retains the exact existing V3
payload and approval identity bytes; explicit V3, null and unknown versions are
rejected. V4 is conditionally bound into input approval identity, signed
provenance, dataset declaration and checkpoint validation, never inferred from
node contents. Matching database support is required before ingesting V4.

`complete_public_state` is exact **solver-effective** public state reconstructed
from the Pio node action path, not a claim that both actual table players have
equal stacks. `root_behind_chips` and `remaining_chips` describe the symmetric
effective-stack tree. Actual unequal ICM starting stacks and payout-normalization
inputs are separately referenced in `utility.icm_model`, bound to the approved
numerical snapshot and ICM model bundle checksum. Cash/chip utility explicitly
has no ICM model; actual scenario objective, utility context and rake are kept.
All chip quantities are integers, public history contains street/actor/position/
family/street-total target, and full-raise increments survive short all-ins.

`solver_ranges` contains both exact canonical `show_range OOP/IP` vectors at
that node, unrounded and unnormalized, with finite [0,1] weights and zero board
blockers. The acting player's vector is the same reach vector used for existing
policy validation; there is no second actor-reach field. These are privileged
offline solver labels, not a live opponent posterior or permitted hidden-hand
serving input. This source-data repair does not qualify a predictive model,
change inference, relax quality gates, or authorize promotion.

1. From a clean checkout whose exact commit is already on `origin/main`, fill
   an enabled copy of `manifest.disabled.example.json`. Keep only
   `input_bundle_id` and `input_bundle_checksum` at their documented zero
   placeholders, then prepare the immutable final files:

   ```bash
   python scripts/horse-solver-v31/prepare_bundle.py \
     --manifest-draft /approved/v31-manifest.draft.json \
     --input-root /approved/inputs \
     --manifest-output manifests/v31-manifest.json \
     --approval-output approvals/v31-input-approval.json \
     --bundle-key horse.v31.phase4.20260909 \
     --bundle-version v31.1 \
     --approval-note "Reviewed immutable Phase 4 NLH inputs"
   ```

   The command verifies every input, the complete executable bundle, a clean
   Git checkout, and that the pinned commit is present on `origin/main`. It
   writes files once, prints only non-secret checksums, and reports
   `"approved": false`.
2. A horse administrator reviews the exact bytes and submits the generated
   approval JSON unchanged to `ca_gto_v31_approve_input_bundle`. The returned
   UUID and stored checksum must equal the values printed by the preparer.
   Approval uses an existing authenticated horse-administrator session;
   generating files does not approve them. The authorized controller owns this
   operation when that session is available.
3. Deploy the World Hub gateway and configure three distinct secrets:
   `HORSE_SOLVER_V31_M1_HMAC_SECRET`,
   `HORSE_SOLVER_V31_M2_HMAC_SECRET`, and
   `HORSE_SOLVER_V31_COMPACTOR_HMAC_SECRET`.
   Never reuse one principal's key for another principal.
4. On the compactor host, set `HORSE_SOLVER_V31_HMAC_SECRET` to the compactor
   secret and register the dataset:

   ```bash
   python scripts/horse-solver-v31/compactor.py \
     --manifest /approved/v31-manifest.json \
     --input-root /approved/inputs
   ```

   An exit code of 2 means registration succeeded but both worker copies have
   not arrived yet. It does not seal or activate anything.
5. On each Windows solver host, configure the same manifest and inputs plus
   that host's unique secret, licensed console executable, and exact pins:

   Before installing or reading any gateway secret, prove that the local
   licensed binary, hand order, full input bundle, pipeline bytes, and solver
   self-test agree:

   ```powershell
   python scripts/horse-solver-v31/worker.py M1 `
     --manifest C:/approved/v31-manifest.json `
     --input-root C:/approved/inputs `
     --preflight-only
   ```

   This mode contacts no gateway and writes no database or artifact row. Run it
   independently on M1 and M2, changing only the machine argument.

   ```powershell
   python scripts/horse-solver-v31/worker.py M1 `
     --manifest C:/approved/v31-manifest.json `
     --input-root C:/approved/inputs `
     --work-directory C:/solver-state/v31
   ```

   Required environment variables are `HORSE_SOLVER_V31_GATEWAY_URL`,
   `HORSE_SOLVER_V31_HMAC_SECRET`, `APPROVED_MANIFEST_CHECKSUM`, `PIO_EXE`,
   `APPROVED_PIO_BINARY_CHECKSUM`, and `PIPELINE_COMMIT`.

   **M1 two-step procedure (solve-only presolve shards, then the worker).** One
   PioSOLVER process uses about half of M1's 16 CPUs; the 2026-11-11 M1 pilot
   measured two concurrent processes at about 1.85x the scenarios per minute,
   and a third added nothing. N = 2 is therefore the measured optimum
   (`--presolve-shard` accepts N from 1 to 4). Step 1: start both shards
   concurrently with the same manifest, inputs, work directory and
   `APPROVED_MANIFEST_CHECKSUM`, `PIO_EXE`, `APPROVED_PIO_BINARY_CHECKSUM` and
   `PIPELINE_COMMIT`; no gateway URL or HMAC secret is needed:

   ```powershell
   python scripts/horse-solver-v31/worker.py M1 `
     --manifest C:/approved/v31-manifest.json `
     --input-root C:/approved/inputs `
     --work-directory C:/solver-state/v31 `
     --presolve-shard 0/2
   # in a second console, concurrently:
   python scripts/horse-solver-v31/worker.py M1 `
     --manifest C:/approved/v31-manifest.json `
     --input-root C:/approved/inputs `
     --work-directory C:/solver-state/v31 `
     --presolve-shard 1/2
   ```

   Each shard runs the same environment, manifest, binary and solver self-test
   checks, then solves only the whole scenarios whose position in the ordered
   scenario list modulo N equals K, so the shards are disjoint and together
   cover exactly M1's owned targets. Each target is harvested and checked with
   the same code as the normal worker and written atomically to the same
   checkpoint path. A shard never constructs a gateway client, never ingests
   and never sends a heartbeat. A restarted shard skips checkpoints that match
   the manifest and refuses a foreign checkpoint. Launch each K once and keep
   N the same for both. Presolve is M1-only: it refuses `M2` and every M2
   selection input, and M2's held-out capture keeps its single worker path.

   Step 2: after both shards exit 0, run the normal M1 worker command above
   with the gateway secret. It verifies every checkpoint, solves nothing,
   ingests each target once and reconciles its heartbeat, so durable claims,
   ingest and heartbeat stay with that one worker and no target is solved
   twice. Do not start step 2 while a shard is still running.
6. Run the compactor again. It builds only declared cells and seals only when
   M1 training evidence, M2 holdout evidence, full coverage, source receipts,
   error thresholds, and all provenance checks pass.
7. On Club Arena, run:

   ```bash
   cd server
   npm run horse:gto-v31-evaluate -- --dataset=<dataset-uuid>
   ```

   This writes eight immutable paired-replay/league family receipts and leaves
   the passing dataset in `candidate`. Review the receipts, then use the same
   command with `--promote`. The database independently rechecks every gate.

## Public215 feature contracts (v1, v2 and v3)

A public215 dataset declares exactly one `feature_contract_version`; nothing is
inferred from a vector, model or template.

- `holdem-public-hist215-v1` (R7): 215 features, descriptor
  `public_hist215_feature_descriptor.json` (`0ca054f9...`). Unchanged.
- `holdem-public-hist215-v2` (R8): the same 215 features in the same order, then
  31 one-hots (`public_hist215.V2_APPENDED`, indices 215..245): the R8 ROOT range
  checksums (bundle `7de4856b`), hero/opponent positions UTG/HJ/CO and facing
  bucket `mid`. 246 features, descriptor `c37e7aa2...` = the v1 descriptor plus
  exactly that block (`feature_descriptor_v2`), so no new pipeline file exists.

- `holdem-public-hist215-v3` (cell contract v3, 2026-11-13, dormant): the same
  246 features in the same order, then `facing_size_bucket=big` and
  `node_role=donk` (`public_hist215.V3_APPENDED`, indices 246..247). 248
  features, descriptor `26d9271d...` = the v2 descriptor plus exactly that block
  (`feature_descriptor_v3`). v2 has no category for a node facing a bet of 1.1
  pot or more, so the turn/river pilot's 1.5-pot flop line could not be encoded.

`feature_contract(version)` gives the descriptor and width; models, matrices,
build receipts and training read the width from it. Club Arena
(`GtoPublicHist215Contracts.ts`) carries all three contracts; the database's SQL
encoding chain and the gateway (`src/lib/horses/solverV31IngressAuth.mjs`) carry
v1 and v2 only, so no v3 dataset can be ingested until both are extended with it.

## Cell contract v3 (2026-11-13, dormant)

A scenario that declares `"cell_contract": "v3"` (absent = v2, unchanged) is
keyed by 15 fields: the 13 v2 context fields plus `cell_contract` and
`line_class`, the public betting line before the node with every wager reduced
to its size bucket (`pio_upi.line_class_v3`: `x` check, `c` call,
`b-small|mid|big` bet, `r-small|mid|big` raise, `a` a wager that reaches the
effective stack; actions joined by `.`, streets by `/`; the flop root is the
empty line). Buckets use the facing-bucket denominators (small under 0.6 pot,
mid under 1.1, big from 1.1). Only a v3 scenario may use depth bucket 200 and
the role `donk` (`analyze_node(..., cell_contract="v3")`: an open node that leads
into the previous street's aggressor, including the flop root `r:0` when the
in-position player raised preflop; v2 still refuses it). Two different bet
sizes on one line can no longer share a cell; two sizes in the same bucket at
the same point of a line produce one cell key with two public histories, which
`build_cell_provenance` refuses ("one registered cell has one provenance"),
never merges. On the pilot tree (65 tree lines, one runout) v2 keys 86 of its
97 decision nodes into 25 cells, 13 of them shared by 74 nodes, and cannot key
the 11 leads at all; v3 gives all 97 their own cell. Four generated trees
(other pots, stacks, size menus and preflop aggressors; 5,594 decision nodes;
`test_round_registration.GeneratedTreeCollisionTests`) give the same result:
each node's v3 key is one-to-one with its bucketed line, and only two sizes in
one bucket share a key. A registration is all v2
or all v3 (`public_hist215.cell_composition`). Feature contract
`holdem-public-hist215-v3` and cell contract v3 are tied both ways
(`contract.require_feature_and_cell_contracts_agree`, checked by
`load_manifest`, `build_cell_provenance` and `verify_round_registration`):
hist215-v3 needs every scenario and registered cell to be v3, and a v3 one may
not declare hist215-v1 or v2. Matrix contracts are unaffected. Club Arena mirrors the contract
(`GtoDecisionContext.gtoV31LineClassV3` / `classifyGtoDecisionContextV3`,
`GtoPostflopV31.gtoStreetAdviceV31V3`, migration `20261113143100`, which ties
the two contracts at dataset insert too). `final_public215_training.export_scalar_head`
checks the fitted width against the declared contract (215, 246 or 248).

### Training path (2026-11-15, dormant)

The training path can emit contract v3 cells, but only when a run asks for
them; a v2 run takes the same path as before (its compiled inputs are
byte-identical to main's, pinned by `test_compile_inputs`, and v2 metadata and
line answers matched main in a differential run).

- `compile_inputs.py --cell-contract v3` also admits 200 bb range provenance
  and writes `"cell_contract": "v3"` into the derivation receipt. Without the
  flag 200 bb is refused as before and the receipt has no such field. Declaring
  an 80 bb range as the 200 bb input is a false provenance statement: a
  registrable 200 bb dataset needs real 200 bb ranges.
- `public_hist215.validate_context_metadata` (and the runtime parity protocol
  check) accept a 15-key v3 context (`context_cell_contract`, the same rule as
  `registration_cell_contract`) and tie the approved descriptor to the contexts
  both ways: the hist215-v3 descriptor only over v3 contexts, v3 contexts only
  under it. The template check derives the root actor under the scenario's cell
  contract, so a `donk` target (including the flop root) is checked, not refused.
- `final_public215_training.py` fits a v3 manifest only with
  `--cell-contract v3` (default `v2`); the request is checked right after the
  manifest loads, before any registration, capture, feature or label file is
  read, and a v3 request over a v2 manifest is refused too. The public matrix
  actor is derived under the scenario's cell contract. The fitted fragment's
  context is the 15-key v3 cell, the model is 248 wide and names the hist215-v3
  descriptor (`26d9271d...`, pinned with Club Arena).

Still v2 only (each refuses v3, fail closed): the gateway
(`src/lib/horses/solverV31IngressAuth.mjs`) and the Club Arena database's
dataset, runtime-cell (no `line_class` column), agreement-receipt and SQL
encoding checks. They open together with the Club Arena build path, so a v3
round can be registered and its models fitted here, but not built or sealed.

## Pio semantics pinned by the worker

Every Pio wager token `bN` in a node id is the actor's **total chips since the
root, across streets**, exactly like the `add_line` numbers. Pio 3.8.0 names a
250-chip turn bet after a 250-chip flop call `r:0:c:b250:c:7d:c:b500` and
`show_node` reports it as spent 250 / 500. `analyze_node`, `complete_node_state`
and `_action_spec` subtract the chips each player spent on earlier streets, so a
later-street wager's street target, pot, facing bucket and pot fraction are the
real ones (until 2026-11-07 they read the token as a street amount, which
doubled-counted earlier streets: R7's turn barrel child `b500` was exported as a
50% pot bet although Pio solved a 25% bet). The database chronology functions
(`fn_gto_v31_node_line_proof`, `fn_gto_v31_complete_public_state`) still read
the token as a street amount, so a target whose path holds a wager after
earlier-street money is refused at ingest (fail-closed) until they are aligned;
child pot fractions are not recomputed in SQL.

Dedicated authored opponent-jam response scenarios may explicitly declare
`conditional_root_action: {"action":"all_in","model":"authored_opponent_jam_response"}`.
This models the IP response conditional on an OOP root jam with the approved
range; it does not claim that the preceding jam is equilibrium play. The
scenario must be harvest-only, have exactly one root `r:0:bSTACK` all-in target
on the flop board with children `["c","f"]`, and have only `[STACK,STACK]` as
its tree line. The worker emits `force_line STACK` before `build_tree`, because
`add_line` alone retains Pio's automatic root check. The explicit assumption
is bound by the approved manifest checksum. Existing unconditioned scenarios
emit no forced action. Reach, matchup, independent-holdout and quality gates
remain unchanged; a conditional dataset still cannot serve without passing them.

Generic dedicated response studies may declare the exact singleton assumption
`conditional_history: {"model":"authored_range_preserving_response","target_node":"r:0:..."}`.
This is a **new exogenously conditioned authored response model**: every preceding
bet/check/call is fixed, while all declared target choices remain free. It is not
natural occurrence or equilibrium play in the original unconstrained game. The
history must end exactly at a non-root harvest target, have a proper continuation
in the authored tree, and cannot coexist with `conditional_root_action` or a
self-test. Each differently conditioned target requires its own reset tree.
The existing node chronology derives cumulative lifetime chip contributions for
`force_line`, omitting chance cards; it never appends a target decision.
The full approved manifest checksum and new pipeline identity bind this assumption;
artifact schemas and canonical context/action/pot/range/model definitions stay unchanged.

**Range construction is declared, and a forced line is never registered**
(2026-11-12; Club Arena migration `20261112185251`). A scenario may declare
`range_construction`: `root` (no player has yet had a choice), `natural` (the
solver's own reach ranges from a solve in which every earlier decision was
free), `subgame` (a separate solve whose inputs are natural ranges exported
from an upstream solve) or `forced`. A `conditional_history` or
`conditional_root_action` scenario is the `forced` model and may declare
nothing else; no other scenario may declare `forced`. `root` is refused for a
target after any step at which the scenario's betting tree offered more than
one action (`contract.tree_available_actions`: the distinct next values of the
`tree_lines` sharing the line so far, plus the passive action Pio always
builds, plus fold when facing a wager), the same rule the database applies. A
`subgame` must declare `subgame_inputs` (`upstream_solve_checksum` and the
non-root `upstream_node` whose ranges start it); the checksum is recorded, not
verified, and the cell is held to the same data-evidence rule as a natural
cell. Manifests written before the declaration existed (R6, R7, R8) still load
unchanged and are not relabelled; the pinned manifest files are not in this
repository, so the load test uses scenarios of their exact shape.
`public_hist215.build_cell_provenance(manifest, manifest_checksum)` generates
the registration's `cell_provenance` (public history with `available_actions`
from the tree, game assumptions, runtime mapping, upstream solve) and refuses
any harvest scenario that is forced or undeclared. `verify_round_registration`
(the trainer's `--registration` check) recomputes it and refuses a registration
whose `cell_provenance` differs in any field, so it is never written by hand.
The one input it takes from the registration is `unnarrowed_seats` (a seat
that took one action with every hand at its earlier decision), accepted only
for a seat that made a real decision; the database confirms it on the solved
data at the seal. `conditional_history` therefore remains usable for
explicitly labelled research, and only there. The database repeats the rule on
the solved data: at the seal a cell declared `natural` or `subgame` whose
deciding player holds one rescaled range on more than 10% of its source boards
is refused.

Before any conditioned artifact can be constructed or sent, actual target ranges
for **both** players must preserve the legal positive input masks and relative
weights (up to a positive per-player scale, relative floating tolerance `1e-6`).
Every legal positive actor input with a compatible positive opponent must have
strictly positive actual matchup evidence. Lost reach, altered beliefs, a changed
target child list or missing evidence refuses the export. No mass is floored,
fabricated or backfilled. Board-incompatible hands remain absent. These are
necessary model-admission invariants, not a guarantee of independent predictive
accuracy, full coverage, qualification or live readiness. Old exports cannot be
relabelled into the new approved manifest.

`native_conditional_preflight.py` is an explicitly invoked, gateway-free licensed
acceptance driver, not a worker or recurring job. Pin its exact three source
receipts, executable SHA/version and hand-order SHA. It verifies a multi-street
forced history, actual range/matchup preservation and a free river call/fold
response with independently known nuts/air choices. Run it on the actual licensed
solver before a fresh full harvest. The hermetic suite cannot substitute for
this native proof. Pio command semantics: https://piosolver.com/docs/upi/commands/ .

- Startup must acknowledge `set_end_string END` and `is_ready`; `show_version`
  and `show_hand_order` must exactly match the approved manifest and pinned
  order file. Solver and manifest identity text must already be canonical; the
  worker never trims one identity for attestation while publishing another.
  State-changing commands require their exact UPI acknowledgement, and
  asynchronous `SOLVER:` updates cannot consume a command response.
- `show_children`, `show_strategy`, `show_range`, and both vectors from
  `calc_ev` must all return complete 1,326-combo data.
- Policy EV comes from `calc_ev PLAYER node`; every action EV comes from
  `calc_ev PLAYER node:action`. Reach weighting comes from `calc_ev`'s second
  matchup vector, not the visually similar `show_range` vector.
- `c` is check or call according to the reconstructed node state. Pio wagers
  are only `bNNN` cumulative street targets.
- A bet size is target / pot-before-bet. A raise size is raise-increment /
  pot-after-call, matching Club Arena's live sizing contract.
- All-in identity is proven against remaining effective stack, not inferred
  from a large size label.
- Every tree clears inherited ICM state before a cash/chip-EV rake model is
  installed. An ICM tree explicitly uses `set_rake 0 0` to disable inherited
  rake before resetting and installing its complete pinned ICM table; Pio does
  not permit active rake and ICM at the same time.
- Install every approved interpolation point before activating `set_icm`.
  Licensed Pio 3.8 snapshots the points at activation; point acknowledgments
  afterward do not refresh the active payoff table. An independent linear-ICM
  river fixture returned zero with the old order and the expected 250 chips
  per player with activation last. This is an engine-semantics fixture only,
  never a harvested serving cell or a substitute for held-out qualification.
- Bundles containing ICM harvest scenarios also run that isolated linear-ICM
  protocol fixture at startup. Both named EVs and their actual positive-mass
  combo EVs must equal 250 chips; empty payoff activation fails before export.
  The fixture clears its ICM table on success or failure and then the ordinary
  cash self-test restores the real scenario tree. It never becomes a target,
  source artifact or serving cell; legitimate zero/negative study EVs remain
  allowed.
- Convergence is `set_accuracy <fraction> fraction`, then argument-free `go`
  and `wait_for_solver`. `go <accuracy>` would mean seconds/steps, not an
  accuracy target. `calc_results` is parsed as named fields and the approved
  non-ICM self-test independently checks achieved exploitability.
- The worker emits no node checksum. PostgreSQL canonicalizes JSON numbers and
  owns that checksum.

## Recovery

### Exact ICM table reuse within one solver process

The worker uses an explicit `PioSetupSession` for consecutive trees. Its cold
path still validates and acknowledges every approved ICM interpolation point.
An exact match of the full model, normalization, generated point commands,
stacks, root pot and manifest identity may retain that acknowledged table in
the same live solver process. Only the redundant table reset and point upload
are omitted. Every new tree still builds normally, disables rake and issues
`set_icm` after construction and before solving, because Pio 3.8 snapshots the
table when ICM is activated.

A changed model or manifest, cash/chip-EV setup, raw mutation, failed command,
invalid acknowledgement or new session requires a complete new installation.
Partially uploaded tables never receive a reusable receipt. The existing
analytic activation self-test also clears the session identity. No ordinary
UPI command is suppressed or given an invented acknowledgement.

`native_icm_session_preflight.py` is a finite licensed acceptance driver with
exact executable, hand-order and candidate source pins. It compares cold
setups against retained-table setups on different trees, a different nonlinear
table, nonzero-rake cash and return to ICM. Actual EVs, positive matchups,
ranges, strategies and point/reset/activation counts must agree. It contacts
no gateway and writes no source artifact. Its result qualifies the execution
optimization only; a new study still needs fresh immutable source pins,
approval, exports and every existing certification gate.

Artifacts are written atomically beneath `--work-directory` before upload.
Restarting a worker reuses exactly those bytes and deterministic artifact IDs;
changed manifests cannot reuse the checkpoint. Gateway retries use fresh
nonces, while database operations remain idempotent. Any malformed output,
changed topology, bad EV identity, stale provenance, or shared/invalid key
fails closed and is visible in worker/compactor liveness.

### Dataset-agnostic one-shot controllers (R8 and later)

The `*_r7_once.py` controllers hard-code the corrected R7 dataset and, for the
continuation/seal-recovery ones, the exact R7 incident evidence (PIDs, nonces,
rollback times). They stay byte-for-byte unchanged so R7 remains reproducible,
and they are not reused for a new dataset.

A new dataset uses the generic controllers, which read the dataset identity
from one SHA-256-pinned `public215_dataset_profile_v1` file
(`public215_profile.py`: dataset key/UUID, manifest and bundle checksums,
producer commit, context census, M1/M2 boards per context, task folder and the
relative manifest / model-index / M2-terminal paths and record formats):

- `freeze_public215_once.py`: per context, the two approved Linux physics
  boards, then the model freeze (the R7 forward path).
- `qualify_public215_once.py`: all cell builds, every heldout physics audit,
  the bounded per-cell preparation every seal now needs, one seal and one
  status read. With `R7_PROFILE` it issues exactly the R7 build and heldout
  calls (tested against `qualify_r7_once.py`).
- `create_public215_seed_once.ps1`: the private M2 seed and public commitment;
  `-TaskFolder mac-v31-r7-corrected-20261030-01a17e88 -CommitmentLabel corrected_r7`
  is exactly the R7 run.
- `register_public215_once.ps1` + `register_public215_once.py`: the one
  COMPACTOR registration on M2 (`register_dataset`, then `dataset_contract`,
  exclusive `registered-contract.json`). The identity R7's registration
  hard-coded comes from one SHA-256-pinned `public215_registration_pins_v1`
  file (task root, runtime pins, manifest/bundle/producer identity, dataset key,
  context census); the R7 dataset key is refused.
- `capture_public215_m1_once.ps1`: the one-shot M1 capture supervisor (host,
  launcher, Python, Pio, manifest and nine producer-file checks, registered
  readback, exclusive claim, then the unchanged canonical launcher), from one
  SHA-256-pinned `public215_m1_capture_pins_v1` file.

`final_public215_training.py` (a pinned pipeline file) takes its census from the
frozen training recipe and the approved context list instead of R7's 107 x 57 =
6,099 constants; R7's recipe states exactly that census, so R7 trains as before.

Stage-specific pins (model index, capture checksum, qualification fingerprint,
prepared map) stay in each controller's own pinned config. These files are
controller tooling, never members of the nine pinned `pipeline_files`; each
attempts once and records an unknown outcome instead of retrying.
