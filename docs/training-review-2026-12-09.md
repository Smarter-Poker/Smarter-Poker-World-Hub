# Training Games: Question Review And Interface Repair

## Scope And Delivery

Checkout: `/workspace/scratch/8fbc104a1516/training-release`.
Branch: `codex/training-vetting-release-20261209`.
Base: `4d6117f2ab09a4bc60e2316c3053cc6e81b2116c`.
This is World Hub application work. It changes no database schema, solver worker,
engine release, financial record, or Poker Academy page. Poker Academy remains a
separate workstream.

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

**The initial ledger is empty. This release does not certify the legacy catalog.**
An unreviewed launch receives HTTP 422 / TRAINING_QUESTION_REVIEW_REQUIRED and the
Questions Under Review screen. This is a deliberate implementation of the owner's
requirement that no unvetted question reach a player, not a claim that every game
has a new playable bank.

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

The final Training authority command passed its 2 + 79 prerequisite tests and
1,087 main tests with zero failures or skips, including the ICM-wording regression.
Materializer, existing Pio serving, and runtime-supervisor checks passed 43/43.
Scoped ESLint and whitespace checks passed. Vercel packaging parity passed with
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

Policy 2.9 was freshly read at 2026-12-09T17:46:08.559Z, together with AGENTS.md,
CLAUDE.md, AGENT-PLAYBOOK.md, PUBLISHING.md, and the design standard/skill. Manifest:
`e78254a8d7b401b5e9f8fdcefa1f6f36088fa1a7128e1c2d18622c2a952ac2cb`.
The remote main still matched the recorded base and no PR existed for this branch
when checked. Push, protected merge, production READY, health revision, and live
behavior remain separate pending observations; this checkpoint does not claim them.

The initial commit hook refused the standalone clone. Its 71 reviewed file hashes
were preserved while creating a genuine linked release worktree; the task-owned
dependencies moved with it without duplication or installation through a symlink.
Normal hooks remain enabled. The common Git object store remains in the original
clone, and the source checkpoint remains retained.

The required PR browser job checks the Training lobby/footer/mobile budget and
does not require a playable question. The separate manual full-hand and public
Training certificates require real approved questions; none can be reported as
passing while the ledger is empty. The manual gameplay checks now require four distinct visible choices matching
the actual signed response, and compare each seat with the recorded state.
Duplicate/padded choices, absent signed data, inferred jams, equal invented
stacks, and hidden folded balances fail. Helper and directly affected parity
checks passed 21/21; helper and importing chart contracts passed 33/33. Both
TypeScript specs parsed and the five-file ESLint check passed. These are local
contract results, not a live gameplay certificate.
