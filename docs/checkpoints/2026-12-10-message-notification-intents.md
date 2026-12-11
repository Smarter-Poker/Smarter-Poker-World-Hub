# Message notification intent hardening

## Scope and ownership

The user reported phone notifications missing; readback and the user's later clarification establish that the notices are present in iOS Notification Center without a banner or sound. The original 19:48 UTC message has a notification, a provider-accepted outbox and a subsequent generic Apple-device receipt. This work does not attribute that presentation symptom to a missing server event or change notification tags.

The connected review reproduced a separate server durability defect: the message commits before best-effort notification fanout, while same-request retries skip fanout. Parent task `/root` authorized maintained source hardening on 2026-12-10. The API agent owns the send route, a scoped existing-row delivery helper, their tests and Safety Gate wiring. The database agent owns the additive transaction and claim migration/native qualification. Root owns protected submission, installation and publication. Signup notification changes remain an independent delivery.

Owned workspace: `/workspace/scratch/409d72320b00/message-notifications-hub`.
Local review branch: `fix/message-notification-intents-20261210`.
Upstream source: `f1acb50d757f671521e30887cc84b0cb25686297`, tree `a7c69c430cb9c56c9c350035f5c04caa81a0b64c`.
The available connector restored exact original blobs into a sparse local review checkout; `.git/original-source-manifest.json` records verified Git blob hashes. The private snapshot commit is not the upstream revision. Submission must use explicit changed paths against the recorded upstream tree, never sparse checkout deletions. Root subsequently compared current main `e6ccf6c19d6a6db1ee7715fdebba6e53ba40dfd5`: its two Academy commits do not overlap these sources or policies.

## Required reading

On 2026-12-10, read root `AGENTS.md`, `CLAUDE.md`, `AGENT-PLAYBOOK.md`, `.agent/CLAUDE_AGENT_RULES.md`, `PUBLISHING.md` and all four portable policies. The comparison from prior reviewed `f670bcd30536a22861a21ddbd4d390a2f78cc869` to this base changes only magazine CSS and its test; relevant instructions and messaging source are unchanged. No nested `AGENTS.md` exists in the relevant API, library or test ancestors.

`node docs/agent-policy/agent-policy.mjs read` passed initially at `2026-12-10T20:25:19.440Z` and on final resumption at `2026-12-10T20:46:52.497Z`; its full output was read, together with this checkpoint and the required repository references, before final verification. Policy version 2.9; manifest SHA256 `e78254a8d7b401b5e9f8fdcefa1f6f36088fa1a7128e1c2d18622c2a952ac2cb`.

| File under `docs/agent-policy` | SHA256 |
| --- | --- |
| `OWNER-POLICY.md` | `f5633d1b9e2b3d3ad7f30dea9e89691ec3044e05ff68471e7d9d8de36e079256` |
| `OPERATING-LAW.md` | `a8bc3c04dce3354ebdd51a89c0b7d715af3344edcc794d33f6b3ad64506961d5` |
| `HARDENING.md` | `d5fc451ce5caf6d6b5e64597a13883e1246581678fe53c962339d0a66136993e` |
| `REFERENCE-INDEX.md` | `adce89c3f838f2f373cd504a00329d53906404d1dd42a647f672af6c16f95555` |

The sparse checkout has no installed Next.js guide at `node_modules/next/dist/docs`. The official API Routes guide, identifying version 16.5.1, was read at `https://nextjs.org/docs/pages/building-your-application/routing/api-routes`. This change uses the existing Pages API handler contract and introduces no framework API.

## Implemented source correction

The service-only seven-argument `fn_send_message_once` overload receives the existing attachment-safe preview and calls the unchanged six-argument send function within the same PostgreSQL transaction. It creates each eligible recipient's notification and outbox before committing and records stable IDs on the immutable send receipt. Legacy receipts have NULL notification IDs and are not backfilled by retries. Actual call-receipt content suppresses message fanout. The response retains its existing fields and adds `notifications_committed` and `push_outbox_ids`.

The API computes the existing safe preview before persistence, requires a valid atomic receipt and awaits immediate delivery for new and replayed requests. Text truncation uses Unicode code points so the new RPC argument cannot split a surrogate pair. `fn_claim_message_push(sender,request)` derives its row IDs from the receipt, validates provenance and atomically claims only due pending rows within the existing one-hour/five-attempt limits. The helper also rejects claimed IDs outside the API's validated receipt, malformed claims and duplicate IDs before any provider call.

The helper uses the existing preference gate and provider delivery functions; every result and release fences ID, processing status and the exact returned claim timestamp, retaining microseconds. A silent update that affects no row is an unconfirmed result. Both preference reads and daily counts use the existing strict mode. An actual lookup failure calls no provider and releases only the helper's own unused attempt; a missing preference row keeps the established default. Every recipient finishes before the helper reports a partial failure. It never inserts another notification or outbox. Existing message response fields, sender presence, blocking, workspace/private-conversation authorization, request identity, media privacy, both push transports and conversation tags remain intact.

The owning database migration is in Club Arena: `supabase/migrations/20261210202312_messenger_send_commits_notification_intent.sql`, SHA256 `2e07291a6a63e4e422b639bf70b06d8244020613028c44f6df1781d136c20ec4`. Hub's checks are self-contained: actual route execution proves a committed empty intent calls no delivery helper, while Club Arena's native test proves actual call-receipt content suppresses the transaction's fanout. No copied or unsubmitted Club Arena migration is a Hub test input.

## Cause, correction and retained protection

| Failure mode | Owning correction | Regression evidence |
| --- | --- | --- |
| Message committed before best-effort fanout; replay skipped the failed fanout | Same-transaction notification intent, original receipt IDs, explicit retry claims the original rows | Safe fails-before reproduction; real route retry tests; native transaction failure injection |
| Two requests or the dispatcher could compete to deliver the original | Receipt-derived exclusive claim; every completion/release uses exact claim timestamp | Helper concurrency and stale-completion tests; native tests exercise both SQL claimant orders |
| Failed preference/count reads could become default permission | Strict shared reads; fenced release before any provider call, restoring only the unused attempt | Real shared gate tests for thrown and returned errors, recovery and competing claims |
| A malformed or drifted receipt could authorize the wrong delivery | Validate atomic result, unique IDs, expected claim IDs and returned claim fields; no old-RPC fallback | Malformed result/claim and missing-migration execution tests |
| Preview calculation after message commit could fail too late | Parse before the atomic send; preserve attachment privacy and valid Unicode | Actual attachment-parser tests, injected parser error and surrogate-pair boundary |
| An unconfirmed provider result or final update could authorize an immediate duplicate | Preserve the processing claim on unknown outcomes and surface the incomplete result | Provider throw, update throw/error/silent no-op and exact timestamp tests |

## Acceptance and verification

- Reproduce failed first fanout followed by same-request retry before the fix. Evidence: `notification-evidence/phone-send-postcommit-replay-proof.json` in the shared task workspace; exact current route, maintained fixture, actual attachment parser, zero network calls.
- Execute route and helper tests for malformed receipts, missing migration, original/replay behavior, failed claims, consent, provider failure, retained original identity and claim fencing.
- Preserve and run existing sender, preview, authorization, presence and message-success regression tests.
- Qualify the actual transaction and claim with PostgreSQL, including atomic failures, concurrent retries and legacy/retention boundaries; database agent owns this evidence.
- Add new tests to the existing directly triggered Safety Gate.
- Read final changed inputs and run applicable exact-candidate checks before submission.
- Install and read back the database migration before pushing the dependent Hub application, as required by `CLAUDE.md`; no fallback to the old six-argument API is permitted.
- Root completes protected integration, Vercel READY/deployed identity and affected behavior verification. No production test message or push is authorized by this checkpoint itself.

### Final local results

The final source was checked with Node 24.22.3 and the repository's TypeScript 5.9.3 in this task's private dependency directory. No shared dependency tree was modified.

| Command / scope | Actual result |
| --- | --- |
| `node --test __tests__/messenger-send-reliability.test.mjs __tests__/message-push-delivery.test.mjs __tests__/message-notification-sender.test.mjs __tests__/push-hardening.test.mjs` | 60 passed, 0 failed, 0 skipped |
| `node --test --test-name-pattern='a call receipt is never announced' __tests__/messenger-calls-work.law.test.mjs` | The one changed call-law assertion passed; other call laws were not selected in this focused run |
| `node --check` on the send route, new delivery helper and new helper test | All passed |
| `git diff --check` | Passed |
| `node docs/agent-policy/agent-policy.mjs check` | Passed with the policy hashes above |
| Club Arena real PostgreSQL qualification, database agent's frozen migration | 109 passed; exact migration SHA256 above |

The new delivery test executes in the existing `build-safety-gate.yml` step beside the existing send reliability tests. Existing sender and call laws remain in their existing required workflow. The diagnostics contribution owns two separate test additions in this same workflow; integration must preserve those additions as well.

Session logs are retained outside the checkout in `/workspace/scratch/409d72320b00/notification-evidence`: `message-hub-final.log`, `message-hub-call-law-final.log`, `message-hub-validation-final.log` and the database agent's `message-native-final.log`. The actual Next.js full application build was not run in this sparse source snapshot; complete-repository checks and provider build remain part of root's integration and publication evidence.

### PostgREST overload readiness before API publication

The independent publication review found that existing CHECK 26 reads live PostgREST RPC names only. The already installed six-argument `fn_send_message_once` could therefore satisfy that check while the required seven-argument overload was absent or missing from the schema cache. Parent task `/root` authorized a small maintained CI correction on 2026-12-10, owned by the database agent in this same workspace. The API branch remains held until Club Arena PR 13111 has been installed and its exact database contract read back.

`scripts/ci/check-message-rpc-readiness.mjs` makes exactly two sequential authenticated requests using the existing Safety Gate secret boundary. The send request supplies all seven named arguments explicitly as NULL and requires HTTP 400, SQLSTATE `22023` and the exact message `Invalid Message Notification Preview`. This refusal precedes the owning send call in the frozen database function. The claim request supplies both arguments explicitly as NULL and requires HTTP 200 with exactly `[]`; the function returns before consulting a receipt or updating an outbox. Neither probe accepts user IDs, message content, argument overrides or a retry mode. Each request has a five-second deadline covering the response body, refuses redirects and never prints credentials or server error bodies. Missing credentials, stale or ambiguous overloads, unexpected responses and timeouts fail the check.

The existing required Safety Gate now runs the focused tests followed by this probe in CHECK 26a, directly after RPC-name readiness. Its workflow preserves the exact phone diagnostics workflow at `b250f849971620a7c5dfa8f022520356e60a4341`, blob `b8fa54edb89661c8cccb3eb5cce3ad34a8040aef`, adding only the message-delivery test and this readiness step. Both diagnostics tests and the message-delivery test remain present exactly once.

The four current policies were emitted and read again through the maintained reader at `2026-12-10T21:37:13.174Z`; version and hashes remain those recorded above. Applicable repository instructions, publication procedure and this checkpoint were read before edits. `node --test __tests__/message-rpc-readiness.test.mjs` passed 29 tests, with no failure or skip, using injected responses and no network calls. Tests cover exact null-only request bodies, missing credentials, invalid destinations, missing/ambiguous/wrong overloads, HTTP/body mismatch, transport/JSON failure, request/body timeouts, no retry, CLI refusal and required workflow wiring. Syntax, whitespace, policy integrity and YAML parsing passed. The original 60 runtime tests were not repeated because runtime inputs are unchanged. Focused evidence is `notification-evidence/message-hub-rpc-readiness-tests.log`.

This qualifies the probe implementation, not production readiness. No production probe or remote write was performed by this agent. Root owns the installed-database readback, dependent branch submission, actual authenticated CI probe result and subsequent publication.

## Evidence limits and delivery state

Source implementation, focused behavioral checks and local review are complete. No changed application source has been remotely submitted, installed or published by this agent. Root owns database installation/readback before the dependent Hub push, required hosted checks, protected integration, Vercel publication and live proof.

The new immediate helper defers when consent is unknown. The existing generic dispatcher retains its current failure handling; this scoped change does not claim a global dispatcher consent correction. Known no-subscription outcomes remain terminal for that original outbox, and established quiet-hour and cap decisions remain skipped rather than scheduled anew.

A generic device receipt is not proof of a sound or visible banner. One durable event and exclusive claims do not guarantee exactly-once provider delivery if acceptance occurs immediately before a process loses its final database acknowledgment. Existing recipient-level delivery also treats at least one accepted device as a successful outbox; this work does not claim per-device exactly-once delivery. No production synthetic message or phone push was sent during qualification.

## Continuation Qualification On Current Protected Main

The owner requested continuation of the complete signup-notification assignment,
including full publication and verification. The recovered ten-file message API
package was integrated into an isolated linked worktree at
`/workspace/scratch/d79ac84ccb07/message-api-worktree`, on
`fix/message-notification-intents-20261210`, based on protected World Hub main
`467eaf0961b7ce166a60960902816f6b0fb1cdd9`. All five existing source/workflow
preimages match their previously reviewed Git blobs on this main revision.
The nine implementation, test and workflow files are byte-identical to the
qualified contribution. This checkpoint alone adds the continuation record.

The four policy files, repository instructions and publication references were
read again. The maintained policy reader emitted its full content at
`2026-12-10T22:31:48.796Z`; policy version 2.9 and manifest SHA256
`e78254a8d7b401b5e9f8fdcefa1f6f36088fa1a7128e1c2d18622c2a952ac2cb` match the
earlier record. This is a cloud checkout. Normal tracked hooks remain enabled,
and local dependencies are private copies with TypeScript 5.9.3 matching the
lockfile. No shared checkout, cache, credential, or production data was changed.

On this exact integrated source, the route, delivery, sender, push-gate and
RPC-readiness tests passed all 89 cases with zero failures or skips. The one
changed call-law assertion also passed. JavaScript syntax, whitespace, policy
integrity, Title Case and the existing UI-text scan passed. The initial local
test attempt could not import TypeScript; installing the existing lockfile
version in this worktree resolved that environment prerequisite without source
or assertion changes. Evidence is retained in the task-owned
`/workspace/scratch/d79ac84ccb07/message-api-evidence` directory.

The parent task owns external submission and all release actions. The message
database migration remains a prerequisite for production merge/publication:
exact installation and ACL/body readback, followed by the maintained required
seven-argument/null-claim PostgREST probe. This local qualification is not an
installation, hosted-check result, or publication claim. No fallback to the old
RPC, required-check exemption, synthetic production message, or phone push was
introduced.

## Hosted Presence Contract Correction

The owner-authorized draft submission is World Hub PR #3880, head
`a2cd7d29ff6d8bdf05d3edc63ba82f18002b2e96`, with the exact locally qualified
tree `ae0d002cf0805b784ea5a76880dbaf981babe9da`. It includes protected main
`48633c1dc2a07a61511a88b7331df6afc286a511` and preserves its independent
mobile waitlist change and the phone diagnostics release. The database hold
remains in place.

Hosted Safety Gate job `149579742162` failed its early presence/call/worker
step, with 39 of 40 tests passing, before reaching database readiness. The
presence law searched for the replay-type check immediately followed by the
receipt refusal. Atomic notification receipt validation added more conditions
between those two tokens. The complete receipt guard still precedes the
unchanged replay-guarded sender stamp; no application behavior correction is
needed. The original law passes against a source snapshot of protected main,
and the hosted failure reproduces on the submitted tree.

The maintained dependency-free early law now locates the complete receipt
refusal boundary. It still requires validation of the persisted message ID
and replay decision, one sender stamp, and the replay guard after the entire
receipt check. Negative fixtures reject a stamp moved before confirmation,
an unconditional stamp, and an unvalidated replay flag. The executable route
suite additionally verifies that failed persistence, malformed atomic receipts
and a missing overload never stamp presence. Existing runtime coverage retains
the authenticated new-send stamp and replay suppression. Directly related
presence and call laws were inspected and run together.

The original required step now passes all 42 tests, including the negative
fixtures, and all 89 focused route/delivery/sender/push/readiness tests pass.
Evidence in the continuation directory includes `presence-protected-base.log`,
`presence-contract-before.log`, `presence-contract-after.log` and
`presence-runtime-proof.log`. Application source, migration bytes and required
workflow behavior are unchanged by this correction. The normal tracked hooks
remain enabled; their exact candidate receipt is retained with the submission
manifest.

The hosted TypeScript job is advisory. Its successful context nevertheless
reported three TS2322 diagnostics in unchanged bankroll E2E files. The same
three diagnostics are present in protected-base PR #3877 job `149557683941`;
they are existing diagnostics, not a clean compilation result. Those unrelated
files remain outside this correction. Hosted safety, full provider build,
installed database/readiness proof and final publication remain required.

## Delivery result (December 11, 2026)

The database dependency installed with Club Arena PR #13109 (squash
`0e4287150`, December 10 22:10-22:23 Chicago) and
`scripts/ops/verify-message-notification-intent.sql` read back true on every
field. Draft #3880 was replaced by #3902 because a draft could not be marked
ready from that session; #3902 merged as `df6a1755` after all required checks
passed (Pre-Deploy Safety Checks now prove the seven-argument RPC through
PostgREST), and Vercel production deployment `dpl_Cm9ZMwrrUa3AHXjYzPmfsobfVNP2`
for that commit is READY on smarter.poker. The first player-sent message on the
new route is the remaining live observation.
