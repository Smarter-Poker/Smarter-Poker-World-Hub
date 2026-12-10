# Training Games: Question Review And Interface Repair

## Scope And Delivery

Checkout: `/workspace/scratch/8fbc104a1516/training-release`.
Branch: `codex/training-vetting-release-20261209`.
Initial base: `4d6117f2ab09a4bc60e2316c3053cc6e81b2116c`.
Integrated protected main: `acba882c25ba39e136ca321c93f69a0347609eed`.
This is World Hub application work with a bounded correction of twenty existing
authored question-cache records. It changes no database schema, solver worker,
engine release, financial record, historical attempt, or Poker Academy page.
Poker Academy remains a separate workstream.

The December 9 request covers the Training lobby, table, question presentation,
results, guided hand continuation, and individual question approval. Publication
uses the existing protected World Hub route and hub-vanguard project.

## Requested Behavior And Maintained Repairs

| Request | Implementation |
| --- | --- |
| Category artwork opens every game in its category | Full-tile Cash Games, Tournaments, Spins, and Mental Game links use the existing category routes, live catalog counts, pagination, search, and return navigation. |
| One readable question | The duplicated subtitle is removed. Context, preflop with hero cards, board/action, and decision are separate paragraphs. Payout details are omitted unless the question concerns a pay jump. |
| Actual cards | Prompt, results, and guided practice use the original Arena four-color card art with a same-art PNG fallback. Redundant suited/offsuit shorthand is removed. |
| Round percentage | Progress counts completed opening hands. A retry or later signed street retains the already-completed percentage and cannot add an extra round slot. |
| Compact toolbar | Settings, the current game summary, and Units fit the available width. Advanced controls are inside Settings. Thumb Mode and the Next Question Enter badge are removed. |
| Clean table | Card glow is removed; pot/readout surfaces are opaque. Seat balances use recorded remaining chips, including folded seats. Actions sit above avatars. |
| Distinct truthful stacks | The review contract requires a complete distinct starting-stack vector. The V31 materializer requires checksum-bound table-start records and replays actual contributions; it never fills missing seats from a shared maximum or randomizes solved stacks. |
| Four choices | Only four distinct evidence-matched legal actions qualify. No choices are invented to pad a two- or three-action node. |
| Tournament ante | Every tournament hand must include a recorded 1 BB big blind ante in stack, action, pot, and source evidence. Old solves are not relabeled. |
| Scenario variety | Opening rounds reject repeated scenario identities and hero starting depths, including saved-manifest recovery. Changing only the holding does not create a new scenario. |
| Premium results | One chrome/cobalt dialog presents the result, selected play, reviewed answer, and explanation. Advanced evidence is behind Study Details; Next Question is the primary action. |
| Understandable hand practice | Play Through This Hand uses the current signed question and the normal answer API. It offers only an actual reviewed continuation of that hand, with explicit completion/unavailable states and idempotent Retry Save. |
| Individual vetting | The trusted source ledger approves the exact question, choices, answer, explanation, and evidence fingerprint. Delivery, grading receipts, saved sessions, cache reissue, daily challenges, and continuation recheck it. |

## Root Causes And Hardening

The displayed prompt repeated its source text as a subtitle. The progress strip
presented EV instead of completion. Legacy result tools filled the main feedback
view, while the old full-hand popup supplied local heuristic actions and default
holdings under a PioSOLVER label. Those local strategy substitutes are removed.

The old V31 materializer reconstructed missing seat stacks from a symmetric solver
cap. An effective cap is not a player's actual starting or remaining stack. The
replacement requires `line_proof.table_start`, validates its artifact checksum,
checks the complete seat map and ICM field mapping, and reconciles blind, ante,
preflop, and current-street contributions. A capped bet is not called all-in when
the recorded player still has chips.

The existing Bubble Pressure question model used no ante and repeated 22.25 BB
starts. The 1 BB ante changes the pot, balances, ranges, and solve inputs. For the
owner's example, 2.25 + 2.25 + 0.5 + 1 is a 6 BB flop pot. After a 2.5 BB bet and
raise to 7.5 BB, calling 5 BB costs 5/21 of the final pot in chip terms. That
arithmetic alone does not establish the correct ICM action.

Source validation and signed receipts previously did not establish individual
editorial approval. The new ledger is independent of both. Revocations override
old approvals and saved receipts. Runtime requests, browser caches, database
quality flags, and environment switches cannot supply an approval.

Additional connected defects fixed during verification: cached packs now require
server reissue even within the same session; review-required errors never fall
back to an old pack; guided continuation cannot advance to a new hand or pending
configuration; retry practice requires an acknowledged reviewed answer; modal
answers synchronize with the underlying table; and the table timer pauses while
the guided dialog is open, including an already-queued expiry callback.

## Review Workflow And Content Status

The workflow and CLI are documented in [QUESTION-REVIEW.md](training/QUESTION-REVIEW.md).
Candidate packets remain pending until their named reviewer has inspected every
choice, answer, explanation, full action path, recorded balances, pot, utility
model, artifact/node identity, convergence evidence, and path reachability.
Changing the reviewed content or source requires a new review. Authored concept
and exact-arithmetic questions have a separate honest evidence classification.

**The ledger contains twenty individually reviewed, rewritten Cooler Cage
concepts. This release does not certify the legacy solver catalog.** Complete
canonical evidence and each question's actual review rationale are retained in
[the December 9 review record](training/reviews/2026-12-09-cooler-cage.json).
The review was performed by an independent AI agent and checked again against
the exact stored canonical payload; it is not a human or licensed solver
certificate. An unreviewed launch receives HTTP 422 /
TRAINING_QUESTION_REVIEW_REQUIRED and the Questions Under Review screen.
This implements the owner's requirement that no unvetted question reach a
player; it does not establish a new playable bank for every game.

A read-only December 9 production audit counted 54,684 active materialized rows:
42,000 SOLVER_EXACT, 5,757 CHART_AUDITED, 6,829 CURATED, and 98
SOLVER_DERIVED_RESPONSE. Of the exact rows, 766 had four choices and 1,200 recorded
a 1 BB ante; none had the required complete distinct starting stacks. No existing
materialized hand met the combined prerequisites. Standalone concepts require
individual review separately. This audit does not prove that every underlying
raw artifact is invalid.

The serving consumer now understands bound full-table records. Today's V31
producer/export/admission chain does not yet emit those records or the required
ante inputs for these scenarios. Completing the new banks requires coordinated
upstream support, a genuinely admitted input bundle, licensed solver execution,
materialization, and individual review. No executable connection to the licensed
M1/M2 solver host was established in this session. Historical completed worker
heartbeats and the GitHub qualification workflow are not solver execution access.
No legacy custom-solve shortcut or wider canary admission was activated.

The existing JS/PostgreSQL difficulty contract is retained. Any difficulty that
renames/groups the reviewed choices is refused. Broadening this later requires
paired JS/SQL grading and receipt parity; forcing a different receipt difficulty
is prohibited.

## Verification

Actual component browser checks passed at 375, 768, and 1280 CSS pixels. They
covered four choices, the four-paragraph prompt, readable distinct balances,
action positioning, opaque pot, no glow, correct and incorrect results,
card-image fallback, keyboard dismissal, modal return, timer pause, save retry,
and same-hand continuation. Category navigation was checked at 375 and 1280,
including all pages and return paths. These used isolated interface fixtures,
not approved production strategy and not a signed-in production session.

After the selection fixes and clean integration of protected main, the Training
authority command passed its 2 + 79 prerequisite tests and 1,096 main tests
with zero failures or skips, including the ICM-wording and reviewed-subset
regressions. The integrated source was tested at
`5e7c3d18c56530da41dd69b4312c042f83ab0cc3`; this documentation-only evidence
update follows that run. The earlier submitted candidate passed 1,087 main tests.
Materializer, existing Pio serving, and runtime-supervisor checks passed 43/43.
Scoped ESLint and whitespace checks passed. Initial Vercel packaging parity passed with
234 build entries, 498 transitive dependencies, 4,514 application modules, and
13,763 uploaded files below its 14,000-file limit.

The first full application build's test stages passed, but its Next.js server
webpack worker was killed by SIGKILL in the local runtime. A second compiler attempt used the existing production 4 GB heap ceiling,
BUILD_CPUS=1, and supported local-cache compression, and was also killed by
SIGKILL. No local full compilation success is claimed. Hosted build and browser
gates must establish compilation before integration; the unresolved local compiler termination is distinct from the
passing scoped tests. The SIGKILL signal alone does not prove an out-of-memory
cause. Earlier environment failures were resolved by restoring
committed sparse-checkout inputs and using the repository's required Python
3.14 numerical dependencies; no source gate or dependency lock was weakened.
The four new transitive test helpers are explicitly retained in .vercelignore.

## Policy And Operation Record

Policy 2.9 was freshly read again at 2026-12-09T18:40:17.304Z, together with AGENTS.md,
CLAUDE.md, AGENT-PLAYBOOK.md, PUBLISHING.md, and the design standard/skill. Manifest:
`e78254a8d7b401b5e9f8fdcefa1f6f36088fa1a7128e1c2d18622c2a952ac2cb`.
The initial candidate was submitted as draft PR #3820, head
`bace3557849eabc33e14cc27d5e31d72d7be7cdf`, tree
`953fad2c2408973b1da11390edb687695c26e45d`. Its normal pre-push checks passed,
including TypeScript, source/merge-tree checks, UI copy, and packaging parity.
Authenticated GitHub object transfer preserved the local tree byte for byte;
the actual remote commit was fetched and checked through the normal pre-push
hook before the branch ref moved. No hook or protected check was bypassed.
Concurrent protected main advanced to
`3a0054b1f5928e35849c06b2b63a7a33572451e0` with separate reward integrity work.
Protected merge, production READY, health revision, and live behavior remain
pending observations; this checkpoint does not claim them.

The initial commit hook refused the standalone clone. Its 71 reviewed file hashes
were preserved while creating a genuine linked release worktree; the task-owned
dependencies moved with it without duplication or installation through a symlink.
Normal hooks remain enabled. The common Git object store remains in the original
clone, and the source checkpoint remains retained.

The required PR browser job checks the Training lobby/footer/mobile budget and
does not require a playable question. The separate manual full-hand and public
Training certificates require real approved questions; the twenty standalone
concepts do not qualify a solver full-hand certificate. The manual gameplay checks now require four distinct visible choices matching
the actual signed response, and compare each seat with the recorded state.
Duplicate/padded choices, absent signed data, inferred jams, equal invented
stacks, and hidden folded balances fail. Helper and directly affected parity
checks passed 21/21; helper and importing chart contracts passed 33/33. Both
TypeScript specs parsed and the five-file ESLint check passed. These are local
contract results, not a live gameplay certificate.

## Hosted Checks And Connected Corrections

On the initial candidate, hosted TypeScript and Vercel webpack build parity
passed in Build Safety Gate run 48371957462. This establishes a hosted compiler
result separately from the two local SIGKILL attempts. Required browser job
148546279911 in run 48371957257 failed its News mobile LCP budget on all three
attempts (3508, 3568, 3844 ms against 3500 ms). Training and Video Library
passed their existing retries, so those results are recorded as timing
fluctuations, not clean initial passes. The News implementation and browser
configuration match successful PR #3818 exactly; its News LCP was 2240 ms.
The successful runner was AWS/us-east-1 and this runner was Azure/eastus.
That measured environment difference does not isolate the cause. The check
now records bounded navigation, resource, and render timing evidence, labels
unavailable cross-origin fields, and omits URL credentials/query values from
logs. Failed mobile-budget reports are uploaded before the following browser
invocation can overwrite them. The 58 applicable existing workflow contracts,
TypeScript parsing, YAML parsing, ESLint, and whitespace checks pass. No
performance budget, retry policy, wait, page content, or fixture is changed.

Audit Marker Guard run 48371957483 correctly found two removed comments. The
plain-language result explanation retains TRAIN-FB-COPY-1. The old
TRAIN-ACTIONS-COUNT-1 deliberately padded choices and allowed binary exceptions,
contrary to the owner's December 9 requirements; its registry entry is replaced
by TRAIN-REVIEWED-ACTIONS-1 at the immutable reviewed-choice rendering. The
workflow is unchanged. Its exact local scan passes all 123 registered markers.

Pre-Deploy Safety Checks failed the unchanged unbatched-query ratchet on the
new full-manifest snapshot read. All three snapshot-key reads now use the
maintained selectInBatches helper, with the existing persistence wrapper
inside every batch. Deadline, retry, error, and manifest checks remain intact.
The unchanged query ratchet and 45 focused delivery/recovery/helper tests pass.

The admission review also reproduced an approved-subset selection gap in the
actual batch route: unreviewed rows could consume its pre-review candidate cap,
preventing a complete reviewed subset later in the pool from being tried.
Candidate selection now uses trusted nonrevoked review IDs in bounded 50-ID
queries before database limits and sampling, while retaining exact
review/source/round validation at delivery. Signed duels cannot fill an
unavailable original question from an unrelated result. The focused real-route
selection/review suite passes 101/101, including partial-query failure,
revocation, warm-cache filtering, retained game/level limits, and final review
refusal. This is a wiring correction for incremental individual approval, not
approval of any existing production question.

The coding executor briefly disconnected during these follow-ups. Reconnection
was verified against the same branch, HEAD, eleven pending files, and normal
hooks before work resumed; no remote publication or duplicate operation was
attempted during the unknown local state.

## December 9 Final Delivery Follow-Up

After context resumption, the direct policy reader emitted policy 2.9 at
2026-12-09T19:34:16.990Z with the same manifest hash recorded above. The full
portable policies, AGENTS.md, CLAUDE.md, AGENT-PLAYBOOK.md,
.agents/rules/00-agent-playbook.md, PUBLISHING.md, this checkpoint,
training/QUESTION-REVIEW.md, SMARTERDESIGN.md and its skill, and the database
migration-safety reference were freshly read. The current PR head is
`caef460ce6e0f00b2fcbc0acd89760fe07d35687`; PR #3820 remains a draft while
the connected fixes and exact-content approvals are being qualified.

Initial cache admission omitted the persisted `policy_checksum` column, while
final delivery added it. Since the review binds that checksum, the two forms
had different fingerprints. `cacheQuestionFromRow` now hydrates the authoritative
database column before the initial review, preserving all checksum and source
checks. The regression failed first in both real batch and single routes;
110 scoped tests passed after the repair. Mutated explanations, sources,
policies and checksums remain refused.

The Psychology presenter also supplied an invented table, equal 100 BB stacks,
a 6.5 BB pot and default cards for standalone concepts. It now presents only
the recorded vignette and four answers. Actual hand fields remain available
when supplied. Pending answers disable the choices, and completion uses the
shared completed-hand contract. Actual components passed phone, tablet and
desktop checks at 375, 768 and 1280 pixels, including answer/reveal/retry/next,
exit, empty states, recorded hand fields, 44-pixel targets and no overflow.

The initial content review rejected eighteen of twenty sampled lessons for
unsupported or ambiguous claims. All twenty were rewritten, individually
reviewed again, and accepted after one ambiguous distractor was corrected.
The independent review completed at 2026-12-09T19:28:40.452Z. The proposed
canonical payload SHA-256 is
`086d53902b859990e91ac2917a2481cc9f65c9100f5e216e6ab3fb6e1124da93`.

A bounded twenty-row normal-trigger transaction was rehearsed and rolled back
at 2026-12-09T19:36:37Z. Its exact SQL SHA-256 is
`a21d2235d9de18d8796a8b8108a822d4bc0a4b1de7dcd88f6d9afd9c69cd0c33`.
All source checks, actual trigger-derived checksums, three difficulty
presentations and 240 PostgreSQL answer/difficulty combinations passed with no
solver or measured-EV claims. Independent readback proved that the twenty old
rows, forty snapshots, 192 attempt hands and 458 history events were unchanged
after rollback. No schema or historical score was modified. Final installation
and production publication are separate observations recorded below when proven.

The real authored-bank regressions reconstruct the maintained source, match
every actual review fingerprint, verify initial and persisted forms, and issue
and verify all twenty receipts at all three difficulties using the runtime
ledger. They also refuse altered choices, answer keys, explanations, sources,
policies and checksums, and all ten remaining unreviewed Cooler Cage entries.
Together with the bank contracts, this focused command passed 35/35 tests.

Hosted caef checks passed TypeScript, webpack build parity and the required
browser gate. CHECK 8 exposed stale layout expectations and an actual test
isolation defect: its aggregate statically imports tests into a shared ESM
graph, so a real review module loaded before the legacy geometry harness was
cached ahead of the fixture hook. Explicitly bound fixture services now keep
protocol tests isolated without changing runtime approval. Both real receipt
and attempt modules were preloaded in the reproducer; the five affected full
files passed 78/78 in the same graph. The real review rejection cases remain.

The full shared CHECK 8 aggregate subsequently passed with 6,630 passes,
zero failures and four existing unrelated PostgreSQL-version qualification
skips (6,634 tests total); no Training tests were skipped. The actual command
used the pinned Python 3.14.2 interpreter and
`node --experimental-vm-modules --test __tests__/_test-guards-exist.test.mjs __tests__/training-question-review.test.mjs`.

The twenty-row content correction committed exactly once at
2026-12-09T19:47:49.760165Z. Its
[executed SQL](../.agent/audits/2026-12-09-training-cooler-cage-content-repair.sql)
retains the qualified function pins, old-row guards, normal triggers and bounded
timeouts; the only executable difference from the rehearsal was COMMIT.
[Independent installation evidence](training/reviews/2026-12-09-cooler-cage-installation.json)
records twenty exact stored canonical matches, all twenty actual ledger
admissions, all three presentations and 240 successful PostgreSQL grades.
UUIDs, counters, usage timestamps, snapshots, attempts and event hashes were
preserved. This data correction is already installed and must not be replayed.

The ordinary source commit was `7590e9ba9383b1e03af28966b468c4a47b08614b`;
protected main `acba882c25ba39e136ca321c93f69a0347609eed` then merged cleanly as
`caef6b015ec147db75e57a37162a0b5bb7f7ab58`. The integrated Training authority
command passed its prerequisites and all 1,106 main tests, zero failures or
skips. Packaging parity passed with 237 build entries, 507 transitive
dependencies, 4,517 application modules and 13,776 of 14,000 permitted upload
files. Scoped ESLint and whitespace checks passed. Production application
publication is still separate from the installed question data.

The installed records were then exercised through both actual handlers with
the real static ledger, source checks, receipt verifier and attempt logic,
using only in-memory infrastructure and an ephemeral local signing key.
[The retained handler evidence](training/reviews/2026-12-09-cooler-cage-handler-verification.json)
records HTTP 200 with twenty unique questions from batch-preload and one from
get-question for each of simple/grouped/exact. All 63 receipts, reviewed
wording/choices, immutable snapshots and manifest ordinals verified. Responses
exposed no answer, explanation, policy, frequency or EV evidence before grading.
Both handlers refused an unreviewed mtt-001 request with HTTP 422 before any
write or RPC. This proves connected handler behavior against installed content;
it does not claim a signed-in production browser or production HTTP test.

The existing manual `training-pushfold-live` workflow now has an explicit
`training_concepts_only` input for one published Cooler Cage answer and Next.
It retains the configured service identity, exact deployed-SHA checks, existing
workflow/permissions and request guard, with completion, continuation and a
second answer blocked in this mode. All twenty delivered IDs and choices are
compared with the exact reviewed packets; acknowledgment, authored feedback,
5% completion and the next four choices are checked. Its 31 local contracts,
twenty packet-to-public-delivery guard checks, TypeScript/YAML parsing, ESLint
and mode discovery passed. No signed-in production run is claimed from those
local results. The available GitHub connector exposes job reads/reruns but no
workflow-dispatch operation; no trigger, credential or permission workaround
was introduced to manufacture that proof.

The final resumed policy read completed at 2026-12-09T20:09:13.251Z on
`e11cbd1062dd927be0bd7881081f425da06372ac`, with the same policy 2.9
manifest and file hashes. All applicable references above were freshly read.
The final inventory check found two stale test-coverage references after the
manual concept test was added. The maintained generator refreshed only those
references; no inventory counts or coverage requirements changed. The inventory
and manual live-suite contracts then passed 32/32, with zero failures or skips.
The corrected inventory SHA-256 is
`e3e718443825091e9e89719c1268a1c664b8ebf0b721e8dc78f232e3a59fafb2`.
The full shared CHECK 8 aggregate is being rerun on this final generated state;
the prior interrupted/failing inventory attempt is not counted as a pass.

## Protected Publication And Public Verification

PR #3820 passed all nine required checks on the actual submitted commit
`edc7da6b9681e851657d11410b0add9d375df347`. The hosted Pre-Deploy Safety
Checks job 148631711597 in run 48395793661 completed the broad aggregate with
8,125 passes, zero failures and zero skips, and Training authority with 1,106
passes, zero failures and zero skips. PostgreSQL 17 behavioral qualification,
TypeScript and the additional Vercel webpack build parity also passed. The
required browser job 148631709436 in run 48395793763 passed; its security
scan reported no High alert. One Training mobile LCP observation was 2,888 ms
against the 2,500 ms limit and passed on the existing configured retry.
Neither the limit nor retry policy was changed. The final local shared-suite
worker terminated by SIGKILL without a diagnostic OS cause; that local
attempt is not counted as a pass. The ordinary pre-push hook passed on the
actual submitted commit with clean tracked bytes.

The protected squash merge completed at 2026-12-09T20:38:30Z as
`c305aa7356c13f4d5d925bf360b6e443f6c4559d`. Its tree
`998974c12e9172fb602ba37d46c9a5b630e1a769` exactly matches the checked
candidate. The existing hub-vanguard Git integration built production
deployment `dpl_6zVWiL9J2NCPEAnUt1QSKn2Kg7uw`, hostname
`hub-vanguard-503x1fs96-smarter-poker.vercel.app`. Vercel READY and the public
health endpoint's matching SHA/deployment were observed at 20:47:55Z and
verified again at 21:02:50Z. No alternate publisher or prebuilt upload was used.

The anonymous published-browser check passed from 20:55:24.768Z through
20:56:15.982Z, with that exact SHA/deployment before and after. At both 375
and 1280 pixels it clicked all four category images, traversed category
pagination and return paths, and matched the full catalog's 107 exact IDs
across fourteen pages: 25 Cash, 27 Tournaments, 10 Spins/SNGs, 20 Mental Game
and 25 Advanced entries. Both widths had zero horizontal overflow and no
page errors. These are catalog entries, not 107 approved playable banks.

The initial final-page category screenshots were taken before image decode.
A bounded follow-up checked the exact Table Image card at both widths,
awaited load and decode, and visually confirmed its artwork and controls.
All twenty observed Psychology artwork responses returned HTTP 200. This
follow-up passed at 21:04:18.745Z with the same deployed identity and no page
errors. It does not claim a visual review of every individual game artwork.

Both public probes allowed only first-party Smarter.Poker and the canonical
Supabase origin, blocking unrelated third-party traffic, mutation requests,
service workers and WebSockets before transport. No signed-in gameplay
certificate follows from those anonymous results.

## Signed-In Verification Follow-Up

GitHub CLI authentication became available in this workspace and was verified
at 2026-12-09T21:02Z. The existing manual workflow can therefore be dispatched
through its normal route. Its configured service/test identity remains the
only identity permitted for the one-answer concept proof; no credentials are
copied from environment files or supplied in chat.

Before dispatch, follow-up branch
`codex/training-live-proof-network-20261209`, based on the protected merge,
tightens the concepts-only test network boundary during both authentication
and gameplay. The prior guard treated all GET requests as reads, including
unrelated tracking hosts. The most recent comparable hosted run 47704254682
also authenticated successfully but failed after the global shell attempted
the blocked daily-login reward endpoint. That known shell side effect must
remain blocked and recorded, including during authentication; it is not an
allowed reward claim. Exact deployed-SHA checks, one answer, one Next action,
zero retries and refusal of other writes remain required. No trigger,
permission, production application behavior or infrastructure change is part
of this test-only correction. Dispatch and result remain pending observations.

Policy 2.9 and all applicable repository/design references were freshly read
after the 2026-12-09T21:01:31.469Z reader emission, with unchanged manifest
`e78254a8d7b401b5e9f8fdcefa1f6f36088fa1a7128e1c2d18622c2a952ac2cb`.
The source/solver-bank limitations recorded above remain unresolved by either
public navigation or the prepared authored-concept proof.

The follow-up's ordinary pre-push passed and PR #3823 retains the test-only
change in draft while verification runs. Manual run 48407637832, job
148674197336, failed at 21:20:36Z before navigation or authentication:
Playwright transformed the dynamically imported `.mjs` guard as CommonJS
and native ESM loading rejected `exports`. No answer or account write was
attempted. The auth setup now uses the same static module boundary as the
existing live spec. All 54 affected contracts then passed with zero failures
or skips, and actual Playwright discovery loaded both the auth setup and the
one selected concept test. This is a verification-harness correction; the
published application revision remains unchanged.

The next manual run, 48409229667/job 148679911201, signed in successfully
but its auth guard refused the shell's POST to `fn_club_invite_pending`.
Read-only production catalog inspection established that this function and
its `fn_club_invite_join_path` dependency are STABLE and execute only SELECTs.
The concepts-only guard now permits precisely that RPC on the canonical
Supabase origin. Invite claims, reward claims, direct mutations and unknown
RPCs remain blocked. The failed run reached no Training answer submission.

The next run, 48410930788/job 148686013211, passed authentication but stopped
before gameplay because a concurrent protected release advanced production to
`ee7c1b0991c95c170a80c22ff98c9666a12ba3e1`. This revision contains the Training
merge and changed no Training application files. It was integrated normally as
`a0af893cd0fd6fbcea9b3d60619b9dea0211d492`; the published-version assertion
was not weakened. Run 48412913018/job 148693078125 then authenticated and
reached the real arena, but its final screenshot showed Questions Under
Review. Its sanitized receipt records zero Training submissions and no page
errors. No answer retry or session-completion write occurred.

The exact production runtime request at 21:48:00Z generated thirty fallback
concepts and rejected all thirty during individual review. Read-only inspection
confirmed that the twenty installed reviewed rows remain active. A local
reproduction using the actual reviewed packets, runtime ledger and browser
launch defaults returned the same 422 in both delivery routes: the generic
preset supplied NLH cards and a Button position to a cardless standalone
concept. The cache filters then excluded the installed concepts before review.
The correction is being made in the owning launch and cache contracts;
individual approval and real hand-data requirements remain mandatory.

The concept verification now preserves bounded API path, HTTP status, review
code and question-count diagnostics, excluding URL parameters, tokens,
receipts, answer keys and response bodies. It fails immediately on the visible
review-unavailable state and evaluates the current page for a timeout message.
The focused live-suite contracts passed 36/36, scoped TypeScript and ESLint
passed after correcting their initially detected type errors. These are local
verification changes, not a passing signed-in production result.

After resumption, the policy reader emitted version 2.9 at
2026-12-09T21:53:24.675Z with unchanged manifest
`e78254a8d7b401b5e9f8fdcefa1f6f36088fa1a7128e1c2d18622c2a952ac2cb`.
The full portable policies, AGENTS.md, CLAUDE.md, AGENT-PLAYBOOK.md,
PUBLISHING.md, .agents/rules/00-agent-playbook.md, this checkpoint,
QUESTION-REVIEW.md, and the design standard and skill were freshly read.
PR #3823 remains open and draft; the live concept correction must pass the
normal checks and publish before its signed-in proof is retried. The separate
producer/admission changes remain source prerequisites, not new approved
solver content.

## Connected Concept Launch Correction

The default-launch regression reproduced HTTP 422 in both actual handlers
before the source correction. Mental-game catalog launches now omit invented
variant, seat, stack and blind fields. Both cache paths recognize only a
strictly classified standalone authored Psychology question when accommodating
historical NLH/Button defaults; hand, source, exact-review and explicit
hand-sensitive selection checks remain. The post-signing variant adapter also
preserves the reviewed concept instead of adding sample Ace-King cards.

Eight new cases exercise both handlers with the actual twenty-question review
packet, runtime approval ledger, receipt verification and attempt logic. They
cover current and historical launch defaults, exact public content and choices,
unchanged immutable configuration, recovery, and refusals for changed content,
partial hand context and incompatible selections. The four affected existing
fixture/source contracts and these cases passed 53/53. An independent source
review found no blocking defect. The new file is required by the maintained
Training authority command and its explicit command-manifest assertion.

The first broad authority run passed 1,113/1,114; its sole failure correctly
identified that the command-manifest assertion did not yet list the new test.
That assertion was updated without removing any existing file. After normal
source commit `84198b5f` and clean integration of Magazine PR #3824, exact
revision `e51f1b575d3f30a07aac6f711e992a71f50c5a1f` passed all 1,114 authority
tests, zero failures or skips. Both inventory contracts passed, scoped ESLint
reported zero errors, and the policy integrity check retained version 2.9.
The source integration changed no Training application or test bytes. The
mistaken invocation of the browser runtime collector with an unsupported
check flag could not launch the missing local Chromium; no runtime-browser
result is claimed from it. The maintained inventory contract tests above are
the intended checks and passed.

The live concept proof also checks the actual Bubble Pressure refusal after
one concept answer and one Next action. It permits no answer to that unreviewed
bank and requires HTTP 422, the review-required code and zero displayed answer
buttons. Deployment and the new signed-in result remain separate pending
observations until the corrected application is published.

## Packaged Build Follow-Up

After the next resumption, the direct policy reader emitted version 2.9 at
2026-12-09T22:22:18.271Z with the unchanged manifest and file hashes recorded
above. All applicable portable policies, repository and publishing references,
this checkpoint, question-review contract and design references were freshly
read before changes. PR #3823's submitted head was
`ce835549fee3899e453fa34bc9acfcecbd79368b`.

Hosted webpack parity job 148711411400 in run 48418047235 failed before
compilation: the deployment upload omitted the exact review JSON used by the
new connected concept regression. The other 1,106 Training tests passed;
the new file could not load because of that ENOENT. The maintained
`.vercelignore` now retains that one packet file with its parent directories,
while all other documentation remains excluded. The existing packaging law
also checks this input and continued exclusion of unrelated review records.

The actual regression then passed 8/8 inside the maintained filtered Vercel
shadow, zero failures or skips. Both packaging law files passed 11/11, including
their independent omission and directory-pruning negative proofs. Full static
parity passed with 238 build entries, 508 transitive dependencies, 4,517 app
modules and 13,779/14,000 uploaded files. No production question, review ledger,
test assertion, workflow requirement or build limit was relaxed. The corrected
hosted build and signed-in publication check remain distinct pending results.

The corrected candidate `4ac7c15c83775e5e9747903c939db6b56a9c8ec7` passed
the ordinary pre-push hook and hosted webpack parity job 148719138713 in run
48420164343. Its packaged Training gate passed 1,114/1,114, zero failures or
skips, and Next.js compiled successfully. The broad safety aggregate then
passed 8,146/8,147 with zero skips; its sole failure was the older progressive
grid source assertion still naming `resolvePresetForGame`. That assertion now
names `resolveArenaPresetForGame` and continues enforcing the exact order of
the custom configuration override. No application code or other assertion
changed. All 22 tests across that full grid file, session configuration and the
real concept-delivery regression passed afterward, zero failures or skips.
Current protected Magazine revision `7cf8ceeca4f63d1369e7bc4b1984f17e2e06b4b0`
also passed both simulated source-merge and packaging-merge checks with this
Training candidate; its six unrelated Magazine files remain preserved.

## Signed Concept Proof And Hand-Practice Visibility Follow-Up

The combined correction passed the required protected route in PR #3826 and
merged at 2026-12-09T23:19:58Z as
`87b3f6e43be08aaf5146c123e9b5d573d1e85456`, tree
`4792fbfa0b060bbe83bb4623358d2998ec50f6ea`. The production owner verified
hub-vanguard deployment `dpl_6KEEw9Jb9nDtmFAhNVmP6hFNj8AB` READY at
23:27:01.858Z and the same protected revision before and after the signed-in
proof. Run 48430768302, job 148756467761, passed both Playwright tests with
zero skips or retries, starting 23:29:31.089Z and taking 16.031 seconds.
All twenty delivered concepts matched the exact reviewed source, with four
choices, 0% then 5% completion, a different next question, no page errors or
overflow, and no choices for unreviewed Bubble Pressure (mtt-003422).
Exactly one record-question POST returned HTTP 200. The production owner's
bounded independent readback established one answer, twenty unique immutable
snapshots, one scored and nineteen allocated hands, and exact answer/snapshot
binding. Both solver_verified and ev_loss_measured were false.
Receipts are retained at
`/workspace/scratch/8fbc104a1516/training-signed-proof-48430768302`.

The retained `screenshots/cooler-cage-result.png` exposed a connected UI gap:
an enabled Play Through This Hand control appeared below a cardless concept's
result. That was outside the original proof's assertions; its bounded pass
did not establish the absence of the control. The modal already refused
missing hand data, but its owning arena always supplied open callbacks and
rendered the outer result action whenever feedback existed.

The narrow follow-up branch is
`codex/training-concept-practice-visibility-20261209`, based on the protected
revision above in the same owned training-release checkout. GodModeArena now
uses the existing reviewedHandPresentation playable decision for the current
question. Both router callbacks, the outer result action, the open handler and
both modal render paths use that eligibility. A retained callback reads current
eligibility; an ineligible question clears a stale open request and immediately
releases the table timer. Supported signed hand answers and same-hand
continuation retain their existing handlers and explicit unavailable state.
No question, approval, database, workflow, authentication or dependency changes
are part of this follow-up. The production owner retains protected merge,
Vercel publication and the next signed-in proof.

Four new real React component regressions initially failed against the
unchanged arena and passed after the repair. They exercise both arena layouts,
cardless question/result/next states, opening and closing an actual guided
modal, normal answer forwarding, reviewed continuation, unavailable branches,
missing or unsigned hand data, stale callbacks and timer release. The maintained
published concept test now asserts zero hand-practice controls at question,
result and next, retaining exactly one answer and the existing request guard.
The actual GodModeArena and guided modal are mounted in isolation; these tests
do not certify production solver content or replace the next live proof.

Final scoped commands passed on the corrected working bytes:

- `node --test __tests__/training-reviewed-hand-flow.test.mjs __tests__/training-pushfold-live-suite.test.mjs`: 47 passed, zero failures or skips.
- `node --experimental-vm-modules --test __tests__/training-guided-hand-boundaries.test.mjs __tests__/training-simplification-mtt-design.test.mjs __tests__/training-hub-progressive-grid.test.mjs __tests__/training-surface-inventory.test.mjs __tests__/training-surface-inventory-classifier.test.mjs`: 35 passed, zero failures or skips.
- Scoped ESLint on the five changed source/test files passed with zero errors and five unchanged GodModeArena warnings. Its initial fixture-hook naming error was corrected with a named useTrainerFixture function; behavior tests passed again afterward.
- Scoped TypeScript on e2e/training-pushfold-live.spec.ts passed with no diagnostics.
- The maintained inventory generator completed with exit 0 in session 43283 using a 768 MB Node heap limit. It records the added owning helper dependency, actual test references and shifted source locations. Inventory-current passed again after the fixture naming correction.

The generated inventory SHA-256 is
`7ec494fd3cd7f8b063c40ab0259489886ce74e797ac4b78eeeb19e6c9ccc2ea3`.
The final reviewed-hand-flow test SHA-256 is
`f71ff2f96f584e74a4ff4c76dbd0a017d54abf2d9954f7b71b417e1dc39c81ff`.
The interrupted earlier inventory session 52669 could not be reattached after
executor recovery and has an unknown terminal result; it is not counted as
passing. All five source/test hashes matched the retained recovery packet
before changes resumed. The subsequent named fixture-hook correction is the
only change to those recovered bytes. No hooks or protected gates were bypassed.

After recovery and context resumption, the direct reader emitted policy 2.9 at
2026-12-10T00:00:42.217Z with the same manifest and policy hashes recorded above.
Its full four portable references, AGENTS.md, CLAUDE.md, AGENT-PLAYBOOK.md,
PUBLISHING.md, .agents/rules/00-agent-playbook.md, this checkpoint,
QUESTION-REVIEW.md, SMARTERDESIGN.md and its skill, and the installed Next.js
Playwright guide were freshly read. Ordinary Git readback still reports
protected main at 87b3f6e4 and no remote follow-up branch. The normal commit,
hooked push, current required hosted checks and new published assertions remain
separate pending observations. The twenty reviewed authored concepts remain
the only approved bank; this UI correction does not certify legacy solver hands.
