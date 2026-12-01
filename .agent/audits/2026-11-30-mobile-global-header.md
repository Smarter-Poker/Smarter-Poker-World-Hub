# Mobile global header: one row and larger action artwork

## Ownership and acceptance

Daniel requested correction of the global header shown in his November 30
screenshots: keep every control and the wordmark on one horizontal row on
phones, and enlarge the right-side artwork on wider screens. This is a World
Hub CSS delivery through protected main and the existing `hub-vanguard`
Vercel Git integration. No engine or database change is required.

The owning agent is the current ChatGPT task. The linked worktree is
`header-worktree`, branch `fix/mobile-header-single-row-20261130`, based on
`b150a21b87e361efa06c9ab7a485125975801233`. The seven implementation/test files
are the shared header skin, UniversalHeader, their two source regression
files, the existing mobile browser suite and the affected Poker Near Me and
Trivia header contracts. The original assets, handlers,
identity resolution, membership logic, safe-area ownership and 1px circular
avatar rim remain intact. The shared presenter also supplies the vendored
Commander header and Diamond Store loading shell. The separate Club Arena
application is outside this change.

Acceptance: one row from 320px through desktop, four or five action slots
according to membership, larger original action artwork, no overlap or
horizontal overflow, matching fixed-header clearance, and functioning action
callbacks. Required hosted checks and production identity/behavior proof are
separate from local verification.

## Cause and correction

The previous `max-width: 840px` rule explicitly created two 48px grid rows
inside a 110px frame, putting actions on row 2. UniversalHeader independently
reserved the same 110px. The desktop action atlas also rendered substantial
transparent padding around its four icons.

All three groups now explicitly occupy row 1. Responsive tracks allocate
more space to the right actions. A shared `clamp(58px, 10.2vw, 168px)` value
drives both the painted frame and server-rendered clearance. Phone targets
retain 44px height and at least 24px width; from 600px targets retain 44px in
both dimensions. The 600px five-action boundary was measured and its gap
corrected before release.

The original 512px atlas uses verified 192px windows wholly within its 256px
cells: wallet (42,32), VIP (282,31), messages (33,290), notifications (282,288).
The tighter windows enlarge the visible artwork by one third at the same
element size, with additional space supplied by the right-group allocation.
The live avatar scales with those icons and keeps its single 1px rim.

## Verification

- Reproduced the previous stacked layout with the base revision's actual
  React presenter and skin, beside the changed actual presenter.
- Focused header, portrait, visibility, safe-area, single-slot, SSR shell,
  hamburger and command-menu source checks: 45 applicable tests passed across
  the initial run and the corrected obsolete mobile-width assertion rerun.
- Final affected source test rerun: `node --test
  __tests__/global-header-approved.test.mjs
  __tests__/world-command-menu-law.test.mjs`, 17 passed, zero failures/skips.
- Browser geometry: 28 cases, four/five actions at 320, 360, 375, 390, 430,
  498, 599, 600, 768, 840, 841, 896, 1280 and 1440px; zero failed cases.
  Checked one center line, target/art containment, brand separation,
  independent avatar circle, minimum hit sizes, exact clearance and overflow.
- Browser clicks exercised all eight real presenter callbacks. Toggling
  membership removed only the VIP slot and left four actions. These were
  local fixture callbacks, not production account mutations.
- Inspected unread badges and before/after renderings at phone and wide
  dimensions. Evidence is in
  `../evidence/2026-11-30-mobile-global-header/`.
- Independent source review approved the five-file candidate with no
  additional changes. `git diff --check` passed.
- The legacy article-reader script could not run because its Puppeteer
  browser executable is absent in this environment. No article-reader,
  messaging backend or social-feed source changed. The required hosted
  browser suite subsequently passed as recorded below.

The expanded cases are in the existing `e2e/mobile-budget.spec.ts` workflow,
including its real React fixture and live-route row/overlap assertions.
The live-route cases now explicitly select their documented 375px viewport;
the inherited iPhone 13 preset supplies 390px and previously disagreed with
the existing 375px right-edge assertion. This setup mismatch was corrected
before submission. No budget or geometry assertion was weakened.

### Hosted build correction

PR #3466's first head, `45def6b4cc26a10c78121b50e4b9322305ff7d20`, reached the
required hosted build in run `46477781748`, job `142056510140`. It failed two
source contracts before browser execution: Poker Near Me still pinned the
old 840px/44px layout, and the new static height import increased the app
shell from its 100-module limit to 101.

The height now reaches the wrapper and sibling clearance through the actual
presenter's server-rendered global CSS. UniversalHeader has no additional
static module dependency and no independent height declaration. The existing
shell limit remains 100. Focused header and shell tests passed 16/16, and an
independent SSR/Commander/safe-area review approved this correction.

The Poker Near Me and Trivia contracts now assert the authorized single-row
geometry and shared height. Their existing protections against overlapping
extensions, artwork replacement and asset/performance growth remain intact.
The 28-case browser matrix was repeated after the shared CSS correction:
zero failed cases, including exact frame/clearance height agreement. The
retained before/after images still show the unchanged final appearance.

### Hosted browser result and inventory correction

For head `f44df2e0556d9f3534669f29eafec9ac3bcc7a49`, Global Footer E2E run
`46480035934`, required job `142064548524`, passed the production build,
footer positioning, Bankroll/Toke and all 14 mobile-budget tests. The latter
includes the actual header presenter across all 28 width/membership cases.

Pre-Deploy Safety Checks job `142064549418` found a stale Training inventory.
Integrated current main `1d0b03c7f36154c6de09c4f46caced5becfad78e` with a
normal merge before regenerating. The complete generated delta came from
the inventory's lexical classifier reading the word `empty` in the new icon
padding comment as an empty UI state, falsely affecting 19 route records.
Clarified that comment to `transparent` padding without changing any CSS.
The maintained generator now reproduces main's inventory byte-for-byte,
including its concurrent Training changes; no generated file change remains.
`node --test __tests__/training-surface-inventory.test.mjs` passed 1/1, with
zero failures or skips. `git diff --check` passed. Existing UI evidence
remains valid because this correction changes only a comment and the record.

## Reference receipt and release state

Freshly read root AGENTS, CLAUDE, AGENT-PLAYBOOK, PUBLISHING, the four portable
policies, `.agent/CLAUDE_AGENT_RULES.md`, the global profile-frame law and the
applicable social protection references. Policy reader emitted November 30,
2026 at 18:17:03 UTC, version 2.9; manifest SHA-256
`e78254a8d7b401b5e9f8fdcefa1f6f36088fa1a7128e1c2d18622c2a952ac2cb`.

Implementation and scoped verification are complete. Normal commit and full
pre-push hooks passed for both submitted candidates. The integration and
comment correction retains a fresh full pre-push requirement. The shell Git transport
reported missing authentication, so the connected GitHub account is used to
submit the same verified tree only after hooks pass. Exact-head required
hosted checks, protected squash merge, Vercel
production READY and live `/api/health` plus affected behavior proof are
pending. The owning PR will retain exact hook, run, commit and deployment
identities as these stages complete. No alternate publisher or recurring
release mechanism is authorized or used.

## Follow-up: frame shine centered on the wordmark

The original mobile correction is on protected main at
`e77c676dce95a6a88446fed4f2d0a53019099def` (PR #3466). Daniel subsequently
requested that both frame highlights align with the center of Smarter.Poker.
This follow-up is owned by `header-shine`, branch
`agent/header-shine/centered-frame-glow`, in its isolated linked worktree.
It remains a World Hub presentation-only delivery with no engine or schema
prerequisite.

The highlights were centered at 50% of the entire frame while the wordmark
occupies the second responsive grid track. At a 1363px production viewport,
the wordmark center measured 628.47px and the highlight center approximately
681.49px. The existing pseudo-elements now use that same second grid column,
50% positioning and a half-width translation. Their width is 40% of the
wordmark track, preserving the narrow existing shine. Top and bottom offsets,
artwork, controls, profile rim and shared responsive row are unchanged.

The 15 existing focused header/presenter/profile-law tests pass, including
actual action callbacks and four/five-control membership transitions.
`git diff --check` passes. No cosmetic-only test or runtime measurement was
added. The existing required hosted responsive suite and production geometry
verification remain required before this follow-up is called delivered.
The live public header was accessible through the cloud browser. The cloud
browser could not reach the task's localhost preview; its error-page
inspection was refused by URL policy, so that route was stopped.

Read the full current root AGENTS, CLAUDE, AGENT-PLAYBOOK, PUBLISHING, four
portable policy files, `.agent/CLAUDE_AGENT_RULES.md`, this task audit and
GLOBAL_HEADER_PROFILE_FRAME_LAW.md. The policy reader emitted at
2026-11-30T22:34:52.296Z, version 2.9, manifest SHA-256
`e78254a8d7b401b5e9f8fdcefa1f6f36088fa1a7128e1c2d18622c2a952ac2cb`.
The follow-up PR records the exact final hook, check, merge, Vercel and live
verification results without treating a pending stage as success.
