# M1 and M2 solver machines: state, what is recoverable, and how to get them solving again

Date: 2026-11-29 (queries run about 21:00 UTC). Database: Supabase `kuklfnapbkmacvwxktbh`,
read-only SELECTs. Nothing was written to the database, nothing was pushed, and neither
Windows host was contacted: this session has no channel to them.

## Short answer

- Both machines are idle and have been since they finished their last job: M1 on
  2026-11-08, M2 on 2026-11-09. Neither is broken as far as the database can tell; each
  ended in state `completed` with no error. Nothing is queued for either.
- They cannot be started, restarted or given new work from the database or the website.
  A solve run starts only when someone launches the worker program on the Windows
  machine itself, with an approved job file sitting on that machine's disk.
- The program is deliberately parked. The last round (R8) finished, then failed its own
  accuracy gate, and the recorded rule is that only an owner decision reopens it.
- The data the Training Games are missing (preflop line, starting ranges, achieved
  accuracy, ICM payouts and stacks) is NOT in the database for the existing 21,384 rows.
  Ranges and ICM payouts can be recovered without re-solving, but only from the input
  folders on the machines. Achieved accuracy was measured and thrown away; it cannot be
  recovered. The preflop line with sizes was never written down anywhere.
- The exporter is now changed so that every future solve carries all four. That code is
  committed on `wip/t-m` and is not live. It needs one database change that is written
  but not installed.

## A. State of the machines

### Last contact (table `solver_worker_heartbeats`, mirrored in `solver_worker_liveness`)

| Machine | Last heartbeat (UTC) | State / phase | Progress | Job | Error |
|---|---|---|---|---|---|
| M1 | 2026-11-08 07:47:48 | completed / completed | 5700 of 5700 | manifest `20261107.8.1` (R8) | none |
| M2 | 2026-11-09 23:41:44 | completed / completed | 800 of 800 | manifest `20261107.8.1` (R8) | none |

Heartbeat rows on record: M1 56,843, M2 6,692. Last solve ingested
(`solved_spots_gold.created_at`): M1 2026-11-08 07:47:47, M2 2026-11-09 23:41:41. Last
signed request of any kind from a worker (`solver_ingress_nonces`): M2 heartbeat
2026-11-09 23:41:44. The last pipeline activity at all was the compactor on 2026-11-10
15:00:19 (the R8 seal and one status read). There has been no contact from either
machine for 20 days.

The pipeline README records an M1 pilot on 2026-11-11 (two solver processes at once ran
about 1.85 times faster). That mode never contacts the gateway, so it left no database
trace; it is known only from the README.

The older Training pipeline (`scripts/preflop-deep/`, table `solver_status`): M1 last
reported 2026-10-24 05:32 (`bounded-canary-complete`, 2 rows, 10 signed heartbeats in
`training_solver_worker_receipts`); M2 last reported 2026-08-16 00:38 (`scanning`, "no
work found"). Its release gate is closed in the repository
(`scripts/preflop-deep/phases.json`: `solver_ready: false`, only a one-pair M1 canary
authorised).

### Is anything queued?

No. `solver_queue` has 0 rows. `gto_v31_round_registrations` has 0 rows. Ten old
datasets are still in state `building` (experiments from 2026-10-06 to 2026-10-29); they
are abandoned rounds, not a queue, and no machine holds their job files as current work.
There is no table from which a machine picks up tasks: the V31 worker never polls for
work.

### Why the program is parked

`gto_v31_program_state` (single row): state `parked`, decided 2026-11-10 17:04:49 UTC,
`decided_by` "claude R8 owner (session ...), recording the seal verdict under the
2026-11-07 reopen condition; Dan directed R8 to finish on 2026-11-09 22:56 CST".
Rationale as recorded: R8 completed every stage, was sealed 2026-11-10 14:59:55 UTC and
was rejected by its own registered held-out gate. Reopen condition as recorded: "Reopen
only by an owner decision for a successor round whose plan meets the registered quality
gates and the v3 breadth rule". `stall_after` is 72 hours. No code in this repository
writes that row; the function that does lives in the Club Arena migration chain.

### Why R8 was rejected

Dataset `horse-v31-public215-cash-r8-20261107` (`1dc9a1b8-...`), 6,500 source rows
(5,700 M1, 800 M2, 0 invalid). Held-out metrics against the gates:

| Metric | R8 | Maximum | Result |
|---|---|---|---|
| policy EV error (bb) | 0.0983 | 0.05 | FAILED |
| sizing error | 0.0428 | 0.05 | passed |
| frequency error | 0.0482 | 0.05 | passed |
| action regret (bb) | 0.0148 | 0.05 | passed |
| regret coverage | 1.000 | 0.95 minimum | passed |

What failed is the compressed prediction model fitted on M1's solves and tested on M2's
unseen boards: it predicted hand values about twice as far off as allowed. The 6,500
underlying solver outputs were each accepted individually (`quality_status = validated`
on every row, 0 invalid). So "R8 rejected" means "the model built from R8 is not accurate
enough for the horses", not "the R8 solves are wrong". Whether Training may use raw R8
solves is a product decision this audit does not make.

Only `...-r7-corrected-r1` (6,955 rows: 6,099 M1 + 856 M2) is validated at dataset level
(state `evaluating`, sealed 2026-11-01). R6 (382 rows) was also rejected; its cash
family missed the same metric (0.2235 bb).

### How a machine is started, and what is and is not possible remotely

From `scripts/horse-solver-v31/README.md` (Deployment order) and `worker.py`:

1. A job file (manifest) is prepared from a clean checkout whose commit is on
   `origin/main` (`prepare_bundle.py`). It pins the six pipeline programs by checksum,
   the solver binary, every range file, the ICM models and every scenario.
2. A horse administrator approves the exact input bundle in the database
   (`ca_gto_v31_approve_input_bundle`), from a signed-in administrator session.
3. The compactor registers the dataset through the gateway.
4. On each Windows machine an operator runs
   `python scripts/horse-solver-v31/worker.py M1|M2 --manifest ... --input-root ... --work-directory ...`
   with these set on that machine: `HORSE_SOLVER_V31_GATEWAY_URL`,
   `HORSE_SOLVER_V31_HMAC_SECRET` (a different secret per machine),
   `APPROVED_MANIFEST_CHECKSUM`, `PIO_EXE`, `APPROVED_PIO_BINARY_CHECKSUM`,
   `PIPELINE_COMMIT`. The manifest, the input folder, the repository checkout at the
   pinned commit and the licensed PioSOLVER executable must all be on that machine's
   disk. The worker runs once and exits.

Possible from the database or the website, with no access to the machines:
- read everything in this section;
- approve an input bundle and register a dataset (steps 2 and 3);
- refuse a machine (a dataset that is not `building` makes the worker exit without
  writing anything).

Not possible without a session on the Windows machine (physical, remote desktop, or
whatever remote controller earlier rounds used, which is not available here):
- starting or restarting the worker, in any mode;
- putting a new manifest, new range files or a new code checkout on the machine;
- setting or rotating the machine's secret or environment;
- confirming the machine is powered on, licensed and healthy. A machine that is off and
  a machine that is idle look identical in the database.

The gateway only answers requests the worker makes. It cannot call a machine. The old
Training pipeline did poll the database for its phase list (`solver_manifest`,
`solver_pipeline`, last changed 2026-08-15), but that path is closed by its release gate
and by a launcher that needs an operator-supplied manifest checksum.

## B. Can the missing data be recovered without re-solving?

| Missing field | In the database? | Recoverable without re-solving? |
|---|---|---|
| Starting (root) ranges | No. Only checksums. | Yes, from the input folder on the machines. Partly from the rows themselves (below). |
| Preflop line with sizes | No. Never authored. | No. It has to be written and reviewed; the pot it must produce is known. |
| Achieved exploitability | No. Never stored. | No. Only an upper bound for cash and chip EV. |
| ICM payouts and field stacks | No. Model id, two stacks, pot, a ratio. | Yes, from the snapshot files in the input folder. |

Evidence:

- `gto_v31_input_bundles.bundle_manifest` stores file receipts only (path + checksum; for
  the validated R7 bundle 117 files of kinds range, combo_order, icm_model,
  scenario_manifest and public215 metadata) plus the 107 public contexts. For ranges it
  holds one receipt, `ranges/range-bundle.json`; the 1,326-weight vectors are in no
  table. `gto_v31_range_evidence` has vector columns and 0 rows.
- The scenario manifest (which names each scenario's two range files, pot, accuracy
  target and ICM model) is not in the database either, only its checksum. The README
  says the pinned manifest files are not in this repository. They are on the machines
  and in the controller's task folder.
- A row's ICM block is `utility.icm_model`: `model_id`, `source_snapshot_checksum`,
  `oop_stack_chips`, `ip_stack_chips`, `root_pot_chips`, `payout_per_chip`. No payouts,
  no other players' stacks.
- Exploitability: `worker.py` checked it after every solve (a cash or chip-EV solve above
  the target was refused) and discarded the number. It is in no heartbeat, receipt or
  log table. `phase_id` holds only names like `solve:<scenario>`.
- Preflop line: scenarios have `pot_type`, positions, `table_size`, the aggressor and the
  pot. `compile_inputs.py` recipes carry a free-text `action_line` per range ("BTN raise
  BB call") with no sizes, and that receipt is on disk, not in the database.

### What `nodes[0].solver_ranges` is

It is the two exact `show_range OOP/IP` vectors AT THE DECISION NODE: each player's
range as it has been narrowed by the actions taken to reach that node, with combos that
use a board card set to zero. It is not the starting range, except:

- at the flop root (`r:0`) nobody has acted, so both vectors are the starting ranges
  with board-blocked hands zeroed;
- at any node, a player who has not yet made a choice still holds the starting range
  (for example IP at `r:0:c` and at `r:0:b250`).

For a player who has already acted, the starting range cannot be recovered from the
row: the vector is the starting weight times the frequency of the actions taken, and the
row does not carry those earlier frequencies.

Root rows are rare: 130 of 6,955 in the validated R7 dataset (65 cash, 65 tourney chip
EV; none for spin or ICM), and 0 of 6,500 in R8. So the database alone gives complete
starting ranges for very few spots.

### Why the input folder is a trustworthy source

Nothing has to be taken on faith. The manifest's SHA-256 is on every row
(`manifest_checksum`); the manifest pins the range bundle, every range file, the ICM
model file and each snapshot by checksum; and the row a context belongs to is derived,
not guessed: `uuid5(namespace, "<dataset_key>:<manifest_checksum>:<machine>:<target_id>")`
is `solved_spots_gold.id`.

## C. What was implemented (branch `wip/t-m`, not pushed, not live)

Design: the certified v4 node is not touched. A manifest that opts in makes each
artifact carry one extra top-level block, `serving_context`, next to the node. Existing
v4 rows, their checksums and all fourteen database functions that pin
`smarter-poker.pio-policy.v4` are unchanged.

| File | Change |
|---|---|
| `scripts/horse-solver-v31/contract.py` | optional manifest key `serving_context_schema` (`smarter-poker.pio-serving-context.v1`, requires v4); optional scenario key `preflop_line`, required on every harvest scenario of such a manifest and refused otherwise; `validate_preflop_line` replays the line in seat order and refuses it unless it ends with the scenario's two seats, matched money, the declared pot type and aggressor, and the pot the tree was solved for; the loaded ICM model keeps its snapshot (payouts, all stacks, seat indexes) |
| `scripts/horse-solver-v31/pio_upi.py` | `convergence_summary` (the measurement `solve_scenario` already made, now callable on a loaded tree) |
| `scripts/horse-solver-v31/worker.py` | builds and checks the context: preflop line, both root ranges (path, file checksum, seat, 1,326 weights), target and achieved exploitability read from the solver once per scenario, ICM payouts and all stacks; a checkpoint is reused only if its context is this manifest's and holds a real measurement |
| `src/lib/horses/solverV31IngressAuth.mjs` | `v31SplitServingArtifact`, `v31ServingContextIsValid`: the context must describe the node it travels with (same manifest, scenario hash, seats, pot, range bundle, ICM model; replayed preflop line; root range covers every hand the solver still holds; exploitability consistent and within target for chip utility) |
| `pages/api/internal/horse-solver-v31.js` | `ingestSourceArtifact`: check the context, record it first, then send the exact v4 artifact to the unchanged ingest call; an artifact without a context takes the old path |
| `scripts/horse-solver-v31/serving-context/20261129_gto_v31_serving_context.draft.sql` | DRAFT, not applied: two new tables (root ranges stored once per file; one context per source row), the record function, a servable view and a coverage function |
| `scripts/horse-solver-v31/backfill_serving_context.py` | rebuilds contexts for existing rows from manifest + input folder (section D) |
| tests | `scripts/horse-solver-v31/test_serving_context.py`, `__tests__/horse-solver-v31-serving-context.test.mjs` |
| `scripts/horse-solver-v31/README.md` | new section "Serving context" |

Tests run in this session:

- Python, `python3 -m pytest` on all ten solver test files: 213 passed, 223 subtests
  (202 passed, 208 subtests before the change; the 11 new tests are in
  `test_serving_context.py`).
- JavaScript, `node --test` on the six V31 gateway suites: 82 passed, 0 failed, 0
  skipped (5 new). The new suite validates artifacts produced by the real Python worker
  code against the gateway check, so the two languages are proven against each other.

Not tested, and stated as such:

- The draft SQL has never been executed. Six of its expressions were checked with a
  SELECT on the live database (jsonb path removal, the sha256 form, the null handling);
  the functions and tables as a whole were not, because this session is read-only.
- Nothing ran against a real PioSOLVER. The exploitability figure comes from the same
  `calc_results` call the worker has always made after a solve; issuing it a second time
  on a loaded tree (only needed for a legacy manifest that harvests its self-test
  scenario) should be confirmed in the machine preflight.
- The route change was checked by source assertions and by the validator tests, not by a
  live request.

### The pipeline pin

`worker.py`, `contract.py` and `pio_upi.py` are three of the six checksum-pinned pipeline
files, so this commit has a new `pipeline_bundle_checksum`. The pin was not weakened. The
consequence is the one every code change to this directory has always had: a manifest
approved for an earlier commit refuses to load from this checkout
("pipeline bundle checksum mismatch"), and the R7 and R8 manifests remain reproducible
only at their own commits. A new round needs: this change merged to `origin/main`; a new
manifest from `prepare_bundle.py`, which pins the new commit and file checksums and
prints the new input-bundle checksum; a fresh `ca_gto_v31_approve_input_bundle` approval
of those exact bytes by a horse administrator; registration by the compactor.

## D. Backfill for existing rows

`scripts/horse-solver-v31/backfill_serving_context.py --manifest ... --input-root ...
--expected-manifest-checksum ... [--preflop-lines reviewed.json] --output new.jsonl`

It solves nothing and contacts no database. For every harvested target of one approved
manifest it writes the row id, the scenario hash and a context holding both root ranges
and, for ICM, payouts and every stack. Exploitability is written as `null` with
`exploitability_recorded: false` (the accuracy target is included, and for cash and chip
EV it is a proven upper bound because the worker refused anything above it). The preflop
line is `null` unless a reviewed line is supplied, in which case it is replayed against
the solved pot like any other. Applying the output needs the draft migration installed
(`fn_gto_v31_store_serving_context` with origin `backfill`).

It was not run against real inputs: the manifests and range files are not reachable from
this session. What was proven with SELECT-only queries:

1. Row ids are reproducible from the manifest side. For three rows the uuid5 of
   `<dataset_key>:<manifest_checksum>:<machine>:<target_id>` (target id read from
   `scenario_hash`) equals `solved_spots_gold.id`:
   `000846fe-becd-5660-b420-befc62619468` (R7 corrected, M1, cash),
   `000c1b1b-137d-593f-8ec1-2e3a3699bd2b` (R7 corrected, M2, tourney ICM),
   `0020d154-3aa0-58db-a8c9-942a7656e2e6` (R8, M1, cash). 3 of 3 matched.
2. Root-node vectors are the starting ranges. Three validated R7 cash rows at `r:0`, same
   spot (limped, BB vs SB, 10 bb), boards Qs9d5c (`0d4d6c1e-...`), Ks4d3c
   (`0fb1af78-...`) and Qs9d3c: for every pair and both players, every hand that is
   non-zero on both boards has the identical weight (IP: 615, 668, 646 equal, 0
   different; OOP: 354, 379, 361 equal, 0 different). The only disagreements are hands
   one board blocks. So the same input range sits under all three, and the union across
   boards rebuilds it. This is the cross-check to run on the backfill output once the
   input folder is available: backfilled weights must equal these on every unblocked
   hand.

## E. Runbook: getting M1 and M2 solving again

Steps 1 to 3 need no machine access. Steps 4 onward cannot be done from the database.

1. Owner decision to reopen. The program row says only an owner decision for a successor
   round reopens it. Needs: Dan. Also decide scope: Training wants raw solves with a
   serving context; the horse model round (R9) is a separate question with a failed
   accuracy gate to answer.
2. Merge this branch through the normal protected route so its commit is on
   `origin/main` (the manifest must pin a commit that is). Needs: repository access. Do
   not merge before step 3 is ready, or merge knowing that the only effect until then is
   that serving-context artifacts are refused.
3. Install the draft migration through the Club Arena migration chain, dry-run first,
   outside the hourly break window and the nightly freeze. Needs: database DDL access.
   Until it is installed the gateway refuses every serving-context artifact before
   writing a row.
4. BLOCKING. Establish a session on M1 and on M2 and confirm each is on, licensed, and
   still has: the PioSOLVER executable whose SHA-256 is the approved one, the input
   folders of earlier rounds, its gateway secret. Needs: physical or remote-desktop
   access, or the remote controller earlier rounds used. Nothing in the database can
   confirm any of this.
5. From one of those sessions, copy the R7-corrected and R8 input folders and manifests
   off the machine (read only). Check each manifest's SHA-256 against
   `eb30f11bfdccf8f017270c7e808c56fcc96a47781e52c3ee6d74a6efdcb04a4c` (R7 corrected) and
   `3a0ba3efc51735c9a9cc586f3d664fc06d9588005d185cd8f8a5d77fc183bc62` (R8). This is what
   makes the backfill possible. Needs: step 4.
6. BLOCKING. Author and review the preflop lines: one per scenario for the new round, and
   one per old scenario if old rows are to be served. Sizes must reproduce each solved
   pot or the line is refused. Needs: a poker-content decision; nobody has written these
   down.
7. Run the backfill for R7 corrected (and R8 if step 1 allows it), run the cross-check in
   section D, apply. Old rows will still have no achieved exploitability.
8. Build the new round's manifest with `serving_context_schema` and `preflop_line` on
   every scenario; `prepare_bundle.py`; administrator approval of the exact bytes;
   compactor registration. Needs: a horse-administrator session and the compactor secret.
9. On each machine: update the checkout to the pinned commit, place manifest and inputs,
   run `worker.py <M1|M2> ... --preflight-only` (no gateway, no writes), then the real
   run. For M1 the two-shard presolve first, then the normal worker. Needs: step 4.
10. Watch `solver_worker_liveness` for both machines and run
    `fn_gto_v31_serving_context_coverage(<dataset>)`: `missing_context` must be 0.

What "solving any and all new spots as needed" would additionally require, and does not
exist today: a way to hand a machine new work without an operator. The V31 worker is a
one-shot program started by a person with a hand-approved job file. Making the machines
pick up work on their own is a design change (a supervised service on each host that
pulls approved manifests), not a setting, and it would need its own approval rules.
