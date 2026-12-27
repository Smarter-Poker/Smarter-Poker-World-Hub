# A database call is checked before it merges

**What broke.** Two routes sent a database function a parameter name it does not take, and failed on every call for a week (Club Arena issue #13720, fixed in #4751).

**Why nothing said so.** PostgREST finds a function by the names it is sent. CHECK 26 only asked whether the function's own name exists. The check that reads the parameter names lives in Club Arena, runs after release, and reads calls with a text pattern, so it could not read 75 of 663.

**What changed.**

- CHECK 26b (`scripts/ci/check-rpc-contract.mjs`) reads every database call in `pages/api`, `src/lib` and `lib` from the syntax tree and asks the live database three things: does the function exist, does it take these names, may this role execute it. A pull request that adds a refused call fails.
- It follows payloads held in variables, built by helpers, chosen in branches, or sent straight to the REST address. Three generic transports remain unreadable; the job summary lists them, and a law test fails if a fourth appears.
- `live-drift.yml` runs it after every merge, so a function dropped from the other repository is raised too.
- The Stripe refund handler no longer falls back to `reconcile_diamond_purchase_refund`, which was dropped. The fallback could only have hidden the real error.
- The creator video route keeps its own list of actions, so a moderator's function name cannot be looked up from it.

**Proof.** Run on the code before #4751, the check names both broken routes. Run on this change, it names none.
