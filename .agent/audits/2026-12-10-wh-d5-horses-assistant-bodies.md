# Route Audit WH-D5: Operator Console Bodies, Assistant, Remaining Admin And Static Routes (2026-12-10)

Branch `wip/security-wh-d5-horses-assistant-bodies-2026-12-10`, from main 524e778e (which holds
lanes WH-D1, WH-D2, WH-D3 and WH-C). Continuation of WH-D3, whose coverage table left these
files unread.

Nothing here is deployed or live-verified. Results are from local tests that run the real route
files against stand-in clients.

## Coverage, Stated Plainly

| How it was read | Files | What that means |
|---|---|---|
| L: every code line | 66 | Read in a view that dropped blank lines and comment-only lines and kept everything else, log lines included. Some views cut lines at 260 to 900 characters; every code line longer than its cut was listed afterwards and read in full (`assistant/leaks/detect.js:745`, a 756 character column list, was the only one). |
| I: every input, data access and response line; static text not read | 31 | `datasets/catalog.js`, `feeds/research.js` and 29 static `ai/*` answer routes. Listed by pattern: every `req.query` / `req.body` / `req.headers` use, every `.from(` / `.rpc(` / `fetch(` / `createClient` / `process.env`, and the handler. None of the 31 opens a database client, fetches, or reads the environment. Their long literal answer text was not read line by line. |
| Not read | libraries | `src/lib/horses/emergencyStops.js`, `tournamentOperations.js`, `engineOperatorControl.js`, `hgOperator.js`, `fleetPolicy.js`, `platformAdmin.js`, `floorAdmin.js` (only its permission map), `playerRestrictions.js`, `src/lib/store/printful*.js`, `src/lib/personal-assistant/*` except `handAuditRouteCore.mjs` (identity and data access lines only), `src/lib/training/handAuditEngine`. |

Read line by line by this lane (L):

- `pages/api/horses` (27): `operator-admin`, `stable-admin`, `fleet-admin`, `integrity-admin`,
  `platform-admin`, `merch-catalog-admin`, `admin-reviews`, `grinder-stats`, `generate-avatars`,
  `export-artifacts`, `analytics`, `anti-abuse`, `economy-stats`, `roster`, `trigger-pipeline`,
  `printful-status`, `printful-webhook-setup`, `hg-appeals`, `hg-reports`, `hg-gdpr-erase`,
  `hg-onboarding-status`, `emergency-stops`, `engine-control`, `tournament-admin` (the last three
  are five to fourteen line wrappers), all of `floor-admin`, all of `club-arena-admin`, and the
  parts of `player-admin` WH-D3 did not read (lines 1 to 100 and 316 to 851). `mint.js` and
  `economy-admin.js` were read by WH-D3 and not re-read.
- Export path libraries (3): `exportArtifactRegistry.js`, `exportArtifactWorker.js`,
  `exportArtifactSource.js`; plus `operatorRoute.js`, `permissions.js`.
- `pages/api/assistant` (18): every file.
- `pages/api/admin` (9): `venue-integrity`, `cron-health`, `trivia-bootstrap`,
  `trivia-bootstrap-strategy` (lines 1 to 180; WH-D3 read 180 to 325), `trivia-pool-curate`
  (lines 140 to 528; WH-D3 read 1 to 152), `academy-analytics`, `scraper-health`, `load-test`,
  `emergency-cleanup`.
- Others (7, plus four handlers): `gto/generate-scenario.js`, `messenger/bug-reports.js` and `src/lib/bugReportInbox.mjs`,
  `datasets/notebook.js`, `datasets/citation.js`, `club-arena/table-chat.js`, `ai/icm.js`,
  the handlers of `ai/odds.js`, `ai/batch-solve.js`, `ai/solve-question.js`, `ai/freerolls.js`.

Database: catalog reads only (function source of `fn_ca_fund_club`, `fn_ca_mint` (the part that
reads the policy), `fn_ca_operator_grant`, `fn_ca_operator_permissions`,
`fn_table_chat_is_silenced`, `fn_ca_can_read_table_chat`; policies and triggers on `table_chat`;
column lists of `tables`, `active_tables`, `ca_mint_policy`). No user rows, no writes.

No Critical or High finding was confirmed in this scope.

## Findings Fixed

### 1. Medium: table chat was written at anonymous tables (`pages/api/club-arena/table-chat.js`)

Cause. The route inserts into `table_chat` with the service role, which no row policy binds, and
it never read `tables.is_anonymous` (old line 49 went from `tableId required` straight to the
action). A chat row carries `user_id`, `display_name` and `avatar_url`, so one line names its
author at a table where every seat is shown as "Player <seat>". `history` returned whole rows
(`select('*')`) the same way.

Fix. Before any `send`, `dealer_msg` or `history`, the route reads `tables(id, is_anonymous)` by
id. Anonymous: `send` and `dealer_msg` answer 403 `anonymous_table_chat_refused` and write
nothing; `history` answers an empty list and reads no chat row. A table that cannot be read is
503, a missing one 404, a `tableId` that is not a table id 400.

Callers traced. `src/components/club-arena/TableChatHUD.js` (two `send` calls: a refusal removes
the optimistic line, as any failure already did), `src/hooks/useTableConnection.js` (`history`:
an empty list is handled). No server caller.

What a player notices. Nothing at an ordinary table. At an anonymous table a typed line does not
appear.

### 2. Medium: funding a club had no single-operation ceiling (`pages/api/horses/floor-admin.js`)

Cause. `fund_club` took `money2dp(body.amount)` (old line 606), whose only bound is 15 digits.
The mint route refuses over `CAPS.chips` before it calls the database.

Same kind of operation: yes. `fn_ca_fund_club` (read from the catalog) declares a `mint` /
`system_mint` journal leg, adds the amount to `clubs.chip_treasury` and writes a `mint` row in
`ca_mint_ledger`. It is the mint to a club treasury under another name.

Fix. The mint's ceiling moved to `src/lib/horses/mintCaps.js` (`MINT_SINGLE_OPERATION_CAPS`,
same numbers); `mint.js` reads it (`const CAPS = MINT_SINGLE_OPERATION_CAPS`), `fund_club`
refuses over `chips` (1,000,000,000) before it reads the club or raises an approval, and the
approval executor (`fundClubValidator` in `src/lib/horses/approvals.js`) refuses a stored direct
funding request over it. The chip-request branch of that validator is unchanged: its amount comes
from the stored request and `fn_ca_operator_decide_chip_request` decides it.

Callers traced. `mint.js` (`CAPS`), `floor-admin.js` `fundClub`, `approvals.js` `payloadFor('fund_club')`
used by `operator-admin.js` `executeApproval`. Idempotency was already in place: `opId` must be a
UUID and `fn_ca_fund_club` replays an identical key.

Not closed here: see "Confirmed, Not Fixed" (the database policy cap).

### 3. Medium: one email rule in the Club Arena console (`pages/api/horses/club-arena-admin.js`)

Cause. `user_search` masked addresses for an operator without `players.write`, and the `club`
section (old line 446), the `user` section (old line 650) and `nameOf` (the address is the
display name of an account with no other name) returned them in full to anyone with
`clubs.read`. The ids needed for `section=user` come from the masked search.

Fix. `resolveProfiles` masks the address unless the operator holds `players.write`, so every
section that names a player follows the rule; the `user` section's profile is masked the same
way and carries `emailMasked`.

### 4. Low to Medium: money and audit reads behind the wrong permission

- `club-arena-admin.js` `ledger` and `revenue`: now need `money.read` (they needed `clubs.read`).
- `anti-abuse.js`: the `audit` section (the whole admin audit log) now needs `audit.read` and the
  `economy` section (diamond ledger totals, the twenty largest balances) needs `money.read`. Asked
  for by name without the permission: 403. Under `section=all` they are left out and named in
  `withheldSections`; the panel already renders a missing block as empty.
- `fleet-admin.js` `horse` section: `club_members.chip_balance` is selected only with
  `money.read`, like `diamonds` and `total_profit` in the same section. The section answers for
  any account id, so `fleet.read` alone showed every club balance of any player.

What an operator notices. With the code role matrix only the `support` role changes: it has no
`money.read`, so it no longer sees the ledger, revenue and diamond economy blocks or club chip
balances on the horse page. Legacy admins and every other named role see what they saw.

### 5. Low: a role grant could exceed the grantor's own permissions (`pages/api/horses/operator-admin.js`)

Cause. `grant_role` required `admin.manage` and compared nothing else (old lines 713 to 741).
`fn_ca_operator_permissions` keeps `admin.manage` on a legacy profile role that enforcement has
narrowed to its grants (the recovery hatch, review finding H-4), so an admin narrowed to
`read_only` could grant itself or anyone `owner`: `money.write`, `gdpr.erase`, `sql.execute`.

Fix. Before the grant, the role's permissions are read from `ca_operator_role_permissions` (the
table the grant confers from; the code vocabulary answers only when it holds no row for the
role) and the grant is refused with 403 `grant_above_own_permissions` if any is missing from the
grantor's own set. An unreadable table refuses the grant (503).

Honest limit. The recovery hatch itself is unchanged and is by design: the same narrowed legacy
admin can still switch `enforce_named_roles` off with `set_policy` and get the legacy set back.
That is the database's documented way back in, and it is audited. This fix closes the grant door
and holds for any future matrix that gives `admin.manage` to a lesser role.

### 6. Low: the admin load test could be aimed anywhere (`pages/api/admin/load-test.js`, `src/lib/loadTest.js`)

Cause. `url` went from the body to `runLoadTest` (old lines 46 to 61): up to 500 requests from
our servers to any address. Fix. The target must resolve to this deployment: `https://smarter.poker`,
`https://www.smarter.poker`, the hosts in `VERCEL_URL` / `VERCEL_BRANCH_URL`, and outside
production the local dev server. A path such as `/api/health` is read against the canonical
origin. Redirects are not followed (`redirect: 'manual'`, a new optional argument the library
defaults to its old behaviour). Concurrency and total are whole numbers of at least 1 (a zero
concurrency never finished); the method is one of six; a failure returns a fixed sentence.

### 7. Low: `admin/emergency-cleanup.js` retired

Nothing calls it (no page, script, workflow or scheduled job in the repository). It is now a 410
tombstone with no import, as `admin/exec-sql.js` is. Pins updated: the two tombstone lists, the
constant-time secret test, the wrapper law's counts (46 wrapped routes, 33 strict), and the
stale `unbatched-in-baseline.json` entry.

### 8. Low: the anonymous calculators took unbounded lists (`pages/api/ai/icm.js`, `pages/api/ai/odds.js`)

ICM: at most 500 stacks and 500 payouts (past 12 stacks the engine runs 4,000 simulated finishes
over every stack, and a POST body could carry hundreds of thousands). Odds: at most 10 hands.
The ICM 500 answer no longer returns the exception text.

## Checked And Found Sound

- Every POST the wrapper admits with a read permission checks its own write permission inside:
  `stable-admin` (`ACTION_PERMISSIONS`, every action), `operator-admin` (`admin.manage` for
  grant, revoke, policy; the approval's own kind permission for decide and execute),
  `floor-admin` (`clubs.write`, `money.write`, `cashier.write`, section permission for the export
  receipt), `export-artifacts` (the report's permission, re-read fresh from the database),
  `emergency-stops`, `engine-control`, `tournament-admin` (WH-D3). The others name the write
  permission in the spec: `fleet-admin`, `integrity-admin`, `merch-catalog-admin`,
  `admin-reviews`, `hg-*`, `platform-admin`, `club-arena-admin`, `grinder-stats`.
- Second factor: `withOperatorRoute` asks for the operator proof on every non-GET, so money,
  role and fleet writes are covered by the wrapper (WH-D3 read the rule itself).
- `export-artifacts`: the report is one of 26 registry entries, each bound to a console section
  and a permission; filters are validated per key against fixed vocabularies; the object path is
  `<requester>/<op id>.csv` built by the server and read back from the job row; a job is read
  only by its requester; the bytes are checked against the recorded hash; cells that start with
  `=`, `+`, `-`, `@` are neutralised. No table name, column or path comes from the caller.
- `integrity-admin`: a confiscation needs `money.write`, a recorded human decision and a second
  operator; it moves no chips. `fleet-admin` `set_policy`: material changes go to approval.
- Caller text in filters: `admin-reviews`, `club-arena-admin`, `stable-admin` build `.or()`
  filters only from `searchTerm` / `cleanPrefixes` output (filter grammar stripped) or UUIDs.
- No `is_horse` exclusion was added. Existing reads that tell horses from people are display
  figures (`humansSeated`, table composition, the include-horses toggles defaulting to on).
- `assistant/*`: identity is the verified token (or the sealed audit-worker token bound to a
  running job of that user) in every route; every read and write is `.eq('user_id', <that id>)`
  or an ownership check first (`leaks/examples`, `leaks/review`); the two maintenance routes
  need the cron secret; `setup-database` and `sandbox/analyze` are tombstones. There is no model
  call anywhere in `assistant/`: the audit is deterministic, and `leaks/detect` has a durable
  per-account limit. Hand examples store the player's own cards and the board, no other seat.
  Deletion needs a sealed, account-bound challenge and the typed phrase.
- `admin/trivia-bootstrap*`: the prompts are built from fixed category and topic lists; no caller
  text reaches the model; the run is bounded by the per-category target and a time budget.
- `gto/generate-scenario.js`: signed in, VIP checked for levels 4 to 10, every option validated
  against fixed pools. `messenger/bug-reports.js`: only the configured recipient gets the inbox.
- `datasets/*`, `feeds/research.js`, static `ai/*`: no database client, no fetch, no environment
  read; caller input selects among fixed answers.

## Confirmed, Not Fixed

- `pages/api/club-arena/table-chat.js` (Club Arena agents' zone; only the anonymous-table change
  was assigned). (a) `send` selects `status` from `active_tables` and then reads
  `tableData.table_state.seats`; `table_state` is not a column (catalog), so every player `send`
  ends in the 500 branch today. (b) `dealer_msg` and `mute` check that the caller is staff of the
  club named in the body, never that the table belongs to that club: the owner of any club can
  post a Dealer line at, or mute a player for 30 minutes at, any table. (c) `history` returns
  whole rows to any signed-in caller with no table read rule (private tables). (d) The
  not-seated check reads `club_members` with no club filter. Medium. Needs the Club Arena owner.
- `fn_ca_fund_club` does not read `ca_mint_policy` (per-operation and rolling 24 hour caps),
  which `fn_ca_mint` enforces. The route ceiling added here is the mint route's 1,000,000,000,
  not the policy's figure. Closing it is a database change (migration) for the database lane.
- `club-arena-admin.js` `overview`, `club`, `user` and `floor-admin.js` `clubs`, `club`: chip
  treasuries, member balances, cashouts and transactions are served with `clubs.read`. They are
  woven into those sections; splitting them is a decision about the role matrix.
- `fleet-admin.js` `set_policy`: if the database judges a change material and the route's preview
  did not, the change is applied without an approval and logged (the file says so). Low.
- `admin/cron-health.js`: admits only `role === 'admin'` (not superadmin or god) and returns the
  exception text on its outer 500, to admins. `admin/scraper-health.js`: falls back to the anon
  key when the service key is unset (it then fails closed). Low.
- `ai/solve-question.js`, `ai/batch-solve.js`: a string body that is not JSON throws (500).
  `ai/odds.js` returns the engine's error text. Low.
- `assistant/leaks/review.js`: `source: 'training_arena'` accepts a reported score without a
  drill token. It changes only the caller's own review schedule and is never marked verified. Low.
- From earlier lanes, unchanged: the list in the WH-D3 note.

## Verified

Node 22. Dependencies installed once with the shared lock.

- New: `__tests__/operator-console-bounds-and-anonymous-table-chat.test.mjs`, 19 cases, 19 pass.
  With `H2_SOURCE_ROOT` at a checkout of 524e778e: 13 fail, 6 pass (the six are the "legitimate
  flow still works" cases).
- 34 existing test files that name a changed file were run one by one and all pass, among them
  `horses-phase2-server` (101), `horses-phase2-client` (104), `horses-routes-group-a` (68),
  `horses-phase4-server` (41), `horses-phase6-server` (26), `horses-export-artifacts-review` (16),
  `admin-wrapper-requires-the-admin-role.law` (5), `admin-routes-verify-the-second-factor.law` (8),
  `internal-routes-need-a-real-credential` (12), `admin-route-secrets-are-constant-time` (8),
  `aeo-ai-agent-api` (15), `a-server-route-hands-a-stranger-no-private-field.law` (6),
  `api-routes-exist` (4), `unbatched-in-lists-guard` (4).
- `scripts/ci/check-explicit-table-access.mjs` and `scripts/ci/check-unbatched-in-lists.mjs` pass.

Not run or not verified: the full suite, `_test-guards-exist.test.mjs` as a whole, a production
build, lint, any browser or live check.

## Deploy Prerequisites

None. No migration, no new environment variable. `VERCEL_URL` and `VERCEL_BRANCH_URL` are read
if present (Vercel sets them).
