**Nothing in this repository waits for the poker engine (owner, December 22, 27 and 28, 2026).** Dan, December 28: "NO, THIS DOESN'T TOUCH THE POKER ENGINE! SO YOU ARE NOT REQUIRED TO WAIT". The World Hub, its pages, APIs, signup, promotions, rewards, VIP, referrals, messages and reports push, merge and publish as soon as their checks pass, at any hour. In Club Arena only two things wait for a cutover: the engine program, and a database file whose own "Migration merge window" check says "Engine DB change (name)". That one file waits, in a pull request of its own; publish everything else now, and never tell the owner that a non-engine change is waiting for a cutover.

**Non-engine delivery: push, publish, verify and finish without waiting for `:55`.** Apply the maintenance cutover only to an actual engine replacement or a specifically identified dependency on new engine behavior. A Club Arena client using existing engine APIs, an unrelated pending engine release, and a generic engine-health check do not create that dependency. Required checks and normal client publication/live proof still apply.

> **Current owner instruction (September 17):** Use [PUBLISHING.md](PUBLISHING.md) for the active push, protected merge, publication and live-verification procedure. Each authorized agent owns its delivery independently and may work and publish in parallel. There is no restoration-owner approval or numbered release queue. This later owner instruction supersedes conflicting historical release directions below. Retired local/custom publishers, autopilot, watchdog/repair release paths and external error telemetry remain inactive. Preserve required technical checks, production safeguards and other agents’ work.

# Smarter-Poker-World-Hub -- Agent Instructions

## ↗ START HERE: current operating references

Read root `AGENTS.md`, `AGENT-PLAYBOOK.md` and `docs/agent-policy/REFERENCE-INDEX.md` at task start and every resumption. They link to the current owner policy, operating law and hardening standard. Read `PUBLISHING.md` for delivery. Later owner instructions govern operating authority; the product and financial laws below remain applicable within the assigned scope. Historical programmes are not automatic assignments.

Use the task’s existing handoff for continuity. Do not assume a reset loop is present or authorize one. An inaccessible credential or provider is a specific evidence gap, not permission to bypass safeguards or claim success. The platform upgrade plan is historical scope/dependency context, not authority above the current owner policy.

## 1. DEPLOYMENT PIPELINE (read this FIRST)

There is exactly ONE deployment path. No exceptions. No alternatives.

### 1.1 Infrastructure

| Service    | Purpose                          | Project ID / URL                                   |
|------------|----------------------------------|-----------------------------------------------------|
| Vercel     | Frontend hosting (smarter.poker) | `hub-vanguard` / `prj_op66GkZyZcygXQKm76iyycfVFAQx` |
| Supabase   | Database + Auth + Realtime       | `kuklfnapbkmacvwxktbh.supabase.co`                  |
| Hetzner    | Poker engine server (Node.js)    | Club Arena repository, its own sealed release       |

**Canonical Vercel project for this repo: `hub-vanguard` ONLY.** Never re-link this
GitHub repo (`Smarter-Poker-World-Hub`) to any other Vercel project. Doing so
fires a duplicate build on every push, and the duplicate's queue starves the
real one — the symptom is "deployments queued forever, never build" in the
Vercel dashboard.

Known dead duplicates (do NOT touch, do NOT re-link):
| Project name              | Project ID                                | Why it's dead |
|---------------------------|-------------------------------------------|---------------|
| `smarter-poker`           | `prj_FNUaJmcjRnwCSh1JzblIUYuOXDGK`        | Disconnected, hooks deleted |
| `smarter-poker-world-hub` | `prj_PGNqOQZSSWwWx7p86leBf5YTOWEU`        | 2026-05-08: deleted after duplicate-builds incident — see `.agent/audits/2026-05-08-vercel-duplicate-project-incident.md` |

If you find a NEW Vercel project linked to this repo, it's a regression of
this exact bug — disconnect/delete it. Run
`scripts/check-vercel-project-uniqueness.mjs` to verify exactly one project
serves this repo at any time.

### 1.1.1 No new infra, ever — write to the canonical place (RULE 12)

Agents are FORBIDDEN from creating new GitHub repos, Vercel projects,
Supabase projects, Hetzner servers, OAuth clients, or any parallel
infrastructure. Every smarter.poker workload has exactly one canonical
home and that's where agents write. See RULE 12 in
`.agent/CLAUDE_AGENT_RULES.md` for the full canonical-homes table and
forbidden-actions list.

Quick rule: if you're about to run `gh repo create`, click Vercel
"Import Project", create a second Supabase project "for X", or make a
second OAuth client in any provider's console — STOP. The existing
canonical thing is what you write into. Resolve the assigned requirement in its canonical home; do not create parallel infrastructure as a delivery workaround.

### 1.2 Assigned database changes and maintenance

Only assigned database changes require migrations. Follow `.agent/workflows/migration-safety.md`, use the maintained naming/installation path, qualify compatibility, and verify the exact installed history and readback. Neither SQL-first nor SQL-last is a universal rule. Never replay an installed migration. The database safety requirements remain:

**NO DDL IN THE HOURLY BREAK WINDOW, :50-:03 UTC (2026-09-10, BINDING).**
   The database is shared with Club Arena, so this window binds here every
   hour. The hourly engine restart it was built for ended 2026-10-20 (the
   engine now cuts over every three hours, Club Arena CLAUDE.md section 13);
   the refusal of schema changes stays. A migration at 23:52 UTC on 2026-09-09
   cancelled the 00:00 break, so the database now enforces the window
   itself. Event triggers `ca_break_window_refuses_ddl` (ddl_command_end)
   and `ca_break_window_refuses_drops` (sql_drop) roll back the whole
   transaction of any non-temporary DDL run in the window from a `postgres`
   login or a member of it - the Supabase MCP's `apply_migration` and
   `execute_sql`, the CLI, psql, the dashboard. The window test is
   `fn_ca_break_window_refuses_migrations(p_at)` (NULL outside it), the
   session test `fn_ca_break_window_governs(role, app)`. pg_cron,
   `supabase_admin` and Supabase's other internal roles, PostgREST
   (`authenticator`/`service_role`) and temporary objects are not covered.
   A refused migration applied nothing and wrote no history row: check
   `date -u` and apply it ONCE after :03, never in a retry loop. An
   emergency fix that cannot wait puts
   `SET LOCAL ca.break_window_migration_override = '<why this cannot wait>';`
   right after its `BEGIN;` - a reason, not a switch (blank, on/off,
   true/false and the like are refused), honoured for that one transaction
   and logged in `public.ca_break_window_migration_overrides`. Never disable
   the triggers. Every MCP `list_migrations` and `apply_migration` call
   first runs no-op `ALTER TABLE ... ADD COLUMN IF NOT EXISTS` on the
   history table, which reloads PostgREST (~28 s) and is refused inside the
   window. To see what is applied, at any minute, run this through
   `execute_sql` instead:
   `SELECT version, name FROM supabase_migrations.schema_migrations ORDER BY version DESC`.
   A refusal's HINT cites Club Arena CLAUDE.md, Production DDL policy rule
   8: it is this rule. Reasoning: Club Arena
   `docs/changelog/2026-09-10-the-database-refuses-migrations-inside-the-break-window.md`.

**AND NO DDL IN THE NIGHTLY RELEASE SCHEMA FREEZE, 23:45-04:15 America/Chicago.**
   A second guard sits beside the hourly one. Every night from 23:45 to 04:15
   Central (05:45-10:15 UTC under CST, 04:45-09:15 UTC under CDT) the 04:00
   Club Arena cutover serves a Backup copy of the schema, so a migration
   installed in that window would be missing from the copy. Event triggers
   `ca_release_freeze_refuses_ddl` (ddl_command_end),
   `ca_release_freeze_refuses_drops` (sql_drop) and
   `ca_release_freeze_refuses_mgmt_api_ddl` (ddl_command_start), function
   `smarter_private.fn_ca_release_freeze_ddl_guard`, refuse the whole
   transaction with `55000 migration refused: ... inside the nightly release
   schema freeze`. GRANT/REVOKE and temporary objects pass. Same rules as the
   hourly window: a refusal applied nothing and wrote no history row; apply it
   ONCE after 04:15 Central, never in a retry loop. The same
   `SET LOCAL ca.break_window_migration_override = '<the outage>';` reason
   (not a switch) is the only exception, it is logged in
   `public.ca_break_window_migration_overrides`, and it makes that night's
   Backup copy stale, so it is for an outage only.
   **Plan around it:** a change whose code needs a new function must not
   merge before the function is installed. When the freeze blocks the
   install, ship the independent parts first and push the dependent PR only
   after the install has been read back (2026-11-28: the Training leaderboard
   minimum was held from 01:15 to 04:17 Central this way, while the emblem
   and title fixes shipped). Check the clock in Central before every DDL:
   `TZ=America/Chicago date`.

**RUN THE LAWS ON A MIGRATION BEFORE IT IS INSTALLED, NOT AFTER (2026-12-25).**
   Save the file under `supabase/migrations/` first and run
   `node --test __tests__/a-replaced-function-pins-its-installed-body.law.test.mjs`.
   A `CREATE OR REPLACE FUNCTION` must compare `md5(pg_get_functiondef(...))` with
   the body you read, or declare the function new. Installed bytes cannot be
   corrected, and six authors in December met this law only when the push refused
   a migration already in production.

**PUSH THE FILE, THEN INSTALL IT (2026-12-28).** An install through the migration
   endpoint (MCP `apply_migration`) starts with one line naming the pushed file:
   `-- @file: world-hub <40-character commit> supabase/migrations/<file>.sql`, then
   the file's exact text. Pushed is enough; it need not be merged. Once Club Arena's
   `a_direct_install_names_its_saved_file` migration is installed the database reads that
   file from GitHub first and refuses the install when it is missing or different.
   On December 27 twelve changes reached production with no saved file, six of
   them named as probes: a trial uses temporary objects or a copy, never production. An
   outage uses `SET LOCAL ca.break_window_migration_override = '<why>';` (recorded).

**A FUNCTION CLUB ARENA OWNS IS NEVER INSTALLED FROM HERE (2026-12-24, BINDING).**
   The migration endpoint (MCP `apply_migration`) is this repository's install
   route for the objects this repository's migrations define. It is not a route
   for a function a Club Arena migration defines (`fn_ca_*`, the terms, money,
   seat and engine functions): those install only from Club Arena's protected
   main. Before changing any function, find the newest migration that defines
   it, in both repositories, and read both repositories' open pull requests and
   Club Arena's refused `Apply Merged Migration` runs for a fix already merged
   and waiting. On 2026-12-24 a session fixing a live login lock-out installed
   `fn_ca_accept_terms_revision` directly (version 20261224141724) while Club
   Arena's own fix (20261224105002) sat merged behind a refused older file. The
   direct install ended the lock-out, and then made 20261224105002 fail its
   `@replaces-md5` check, which held every newer Club Arena migration until
   Club Arena #14259 recorded it. Only an active outage justifies it, and then
   the same session records the byte-exact statement on Club Arena's main as
   its next step (Club Arena CLAUDE.md, Production DDL policy rule 11) and says
   so on the pull request that owns the queued fix.

### 1.3 Push, merge and publication

Use normal Git in an owned worktree and the configured authenticated GitHub
CLI/API, following [PUBLISHING.md](PUBLISHING.md). Preserve hooks and required
checks. Find the existing PR before creating one; the authorized agent completes
the protected squash merge without waiting for another workstream.

The protected main merge triggers Vercel's Git integration on `hub-vanguard`.
Vercel builds from source and automatically publishes production. Do not use
retired shared-clone scripts, a local/prebuilt deployment, a deploy hook or a
second Vercel project. Club Arena publishes through its own GitHub/Hetzner route.

### 1.4 Verify the actual publication

Record the Vercel production deployment ID, READY result and selected Git
revision. Confirm `https://smarter.poker/api/health` reports that revision and
verify the affected behavior. If concurrent merges supersede a deployment,
prove the actual live revision contains your change. A push, merge or healthy
endpoint alone does not prove the assigned behavior is delivered.

### 1.5 Handle an actual failure

Read the owning GitHub/Vercel failure, compare with the last successful
same-category result, and make the smallest correct fix. Preserve valid evidence;
do not repeatedly rerun unchanged failures or duplicate successful checks.
Record pending run/revision identities and continue other authorized work while
providers run. No deploy-autofix endpoint, watchdog, scheduled repair or
background push service may repair, advance or certify a release.

---

## 2. PRE-PUSH CHECKS (enforced automatically)

### 2.0 Not every change is the same (Dan, 2026-12-27, BINDING)

No test runs before a push. On GitHub `scripts/ci/change-tier.mjs` decides what
runs: money, sign-in, the database, the frame of every page and the checks
themselves are **full**; everything else is **simple** (one build, one job).
No merge has zero checks: every one is
compiled with no TypeScript errors, and every changed file must open.
Before adding a check, say which changes can break it and run it only for
those. Never add one that every change waits for. Law:
`__tests__/not-every-change-is-the-same.law.test.mjs`; why:
`docs/ops/delivery-speed.md` section 14.

### 2.1 Required checks and source builds

Keep ordinary hooks and the applicable existing required GitHub checks. Vercel
performs the production source build through its Git integration. The retired
shared-clone local-build script and its skip flags are not the active route.

### 2.2 GitHub Actions Safety Gate

`.github/workflows/build-safety-gate.yml` tests a pull request or merge group.
It also wakes on a push to main, but its test job does not run there:
- CHECK 1: No `.single()` calls (must use `.maybeSingle()`)
- CHECK 2: No unused React hook imports
- CHECK 3: No raw `@supabase/supabase-js` imports in API routes
- CHECK 4: moved 2026-12-24 to the required `No Conflict Markers`, its only home
- CHECK 5: TypeScript compilation (advisory, does not block)
- CHECK 15 (commit author) and the advisory clobber warning were removed 2026-12-24.
  Both ran only on a push, inside a job that never runs on a push, so neither had
  run since. Main takes only GitHub's squash merges, whose author is always a real
  account. Commits must still be authored
  `Smarter-Poker <254329056+Smarter-Poker@users.noreply.github.com>` (RULE 3):
  a commit Vercel cannot attribute goes to **BLOCKED** with no build logs;
  `scripts/guard-commit-identity.sh` refuses it before the push.

Has `cancel-in-progress: true` so rapid pushes don't queue 15 stale builds.

### 2.3 Secret Scanning (Phase 0)

Blocks push if any file contains `ghp_` or `github_pat_` patterns.
GitHub auto-revokes leaked tokens. This gate prevents that.

### 2.4 Protected Zone Enforcement (Phase 0.5)

`public/hub/club-arena/` was a protected zone. It is now something stronger:
**the directory is DELETED and must never come back.** Club Arena moved to its
own origin on 2026-09-02 and is reached from here by a single Next.js rewrite
(see the Club Arena section below). Next serves `public/` BEFORE `afterFiles`
rewrites, so a file re-vendored there does not merely duplicate the bundle - it
silently SHADOWS the live one, and the site keeps serving whatever was last
committed. `tests/club-arena-is-a-rewrite.test.mjs` fails CI if the directory
or its retired sync scripts return.

---

## 3. CODE SAFETY RULES (8 Immutable Rules)

Preserve these code-safety rules and verify applicable enforcement. A violation requires diagnosis and correction through the protected route; do not infer that an automatic rollback occurred.

1. **No `.single()`** -- Always `.maybeSingle()`. `.single()` throws PGRST116 on 0 rows.

2. **No unused hook imports** -- If you `import { useXxx }`, you MUST call `useXxx()`.
   Unused hooks cause ReferenceError during SSG, crashing the entire build.

3. **No module-scope `createClient()`** without `typeof window` guard.
   Module-scope runs during SSG where browser APIs don't exist.

4. **No raw `@supabase/supabase-js` in API routes** -- Use `src/lib/supabaseServerClient`.
   The patched client has JWT decode fallback. Raw imports bypass GoTrue resilience.

5. **No trusting `req.query.userId`** for identity -- Use JWT via `supabase.auth.getUser(token)`.
   Query params are an IDOR attack vector.

6. **No `.limit()` on JavaScript arrays** -- `.limit()` is a Supabase query builder method.

7. **No emoji in source files** -- No emoji in JSX, string literals, props, toast messages,
   admin panels, or any user-facing string. Use plain text or Unicode symbols.
   Bare emoji break the SWC compiler and cause Vercel build failures.

8. **Verify every change** before claiming done (see Section 5: Verification Protocol).

---

## 4. TASK CLASSIFICATION

Classify your task BEFORE starting. This determines your workflow.

### Tier 1: Quick Fix (5-10 min)
CSS bugs, text changes, single-file edits where you know the file.
Workflow: Fix it. Follow [PUBLISHING.md](PUBLISHING.md). Report what changed.

### Tier 2: Feature Work (15-30 min)
Multi-file edits, new UI elements, logic bug fixes.
Workflow: State approach in 3 lines. Execute. Follow [PUBLISHING.md](PUBLISHING.md). Report.

### Tier 3: Architecture (30+ min)
Database migrations, new API routes, cross-component refactors, auth/payment changes.
Workflow: Record a scoped implementation plan. Execute work already authorized; ask only for a material decision outside that authority. Verify and follow PUBLISHING.md through delivery.

For Tier 1-2: Do NOT read Knowledge Items, skills, or workflows.
For Tier 3: Read the current owner policy, operating law, hardening standard and scoped references in `docs/agent-policy/REFERENCE-INDEX.md`. Historical memory notes do not override those maintained instructions.

---

## 5. VERIFICATION PROTOCOL

### Tier 1 (CSS/Layout)
1. Make the fix
2. Follow [PUBLISHING.md](PUBLISHING.md) through required checks, protected merge and verified Vercel publication
3. Report what changed

### Tier 2 (Logic Changes)
1. Follow [PUBLISHING.md](PUBLISHING.md)
2. Run the relevant checks and verify the affected behavior with evidence.
3. Use configured authorized test access when browser verification is required, then report the actual result.

### Tier 3 (Architecture)
1. Run `npm run build` locally first
2. Browser-test all affected features
3. Run the 8 Immutable Rules grep checks
4. Follow [PUBLISHING.md](PUBLISHING.md)
5. Verify deployment via Vercel MCP or dashboard

### Test Account
Use the configured authorized service/test identity through its owning client. Never assume Dan's personal account is a test account, read environment-file values or print credentials. Necessary assigned secret repairs follow the current owner policy. Establish actual access before a required signed-in check.

---

## 6. FILE MAP

### World Hub (Next.js)
```
pages/hub/              World Hub pages
pages/api/              API routes (300+)
pages/commander/        Club Commander staff UI
pages/hub/commander/    Club Commander player UI
src/components/         Shared React components
src/lib/                Shared libraries
src/stores/             Zustand stores
```

### Club Arena (Vite SPA -- separate repo)
```
Source:     Smarter-Poker-Club-Arena repo (~/Documents/club-arena/src/)
Output:     https://ca-static.smarter.poker  -- its OWN origin, NOT this repo.
            /srv/club-arena on the Hetzner box: releases/<ca_sha>/, an
            atomically swapped `current` symlink, an additive pool/.
Serving:    ONE rewrite in next.config.js afterFiles:
              /hub/club-arena/:path*  ->  https://ca-static.smarter.poker/:path*
            The browser never sees the origin hostname, so the shared
            smarter-poker-auth session is untouched. Nothing to sync here.
API:        pages/api/club-arena/   (still lives in this repo)
Rebuild:    You do not. Push a branch in the Club Arena repo; its
            publish-club-arena.yml rsyncs the bundle to the origin.
Auth:       Same-origin Supabase session via smarter-poker-auth localStorage key
```

### Club Commander
```
Staff UI:       pages/commander/
Player UI:      pages/hub/commander/
API:            pages/api/commander/
Components:     src/components/commander/
State:          src/stores/commanderStore.js
Schema:         .agent/skills/club-commander/DATABASE_SCHEMA.sql
```

Stay in your scoped area. If your task is Commander, don't touch Club Arena files.

---

## 7. AGENT ISOLATION (concurrent work)

### File-Level Ownership
- Identify the specific files you will modify at task start
- Do not modify files another agent is likely editing
- Report any shared-file edits

### Protected Zones
`public/hub/club-arena/` -- DELETED 2026-09-02, never re-create it (see 2.4)
`pages/api/club-arena/` -- Club Arena agents only

How to know if you're a Club Arena agent: your task mentions "Club Arena", "poker table",
"club-arena", or references `~/Documents/club-arena/`.

### Shared Resources -- Do Not Touch
- `rm -rf .next` in a shared checkout -- kills all agents' compilations
- `npm run build` -- blocks dev server for minutes
- `npm install` -- modifies node_modules mid-compilation
- Dev server restart -- wait 10s, another agent may be restarting

### Git Conflict Safety
After protected merge and provider publication, verify your changes survived.
If the script reports "Accepting remote changes" during rebase, your changes
may have been overwritten. Re-apply them and re-run the script.

---

## 8. COMMON BUG PATTERNS

| Symptom | Cause | Fix |
|---------|-------|-----|
| `.single()` crash (PGRST116) | Query returned 0 rows | Replace with `.maybeSingle()` |
| Build fails with "Unexpected character" | Bare emoji in JSX | Wrap in `{'emoji'}` or remove |
| "Loading..." hangs forever | Query param mismatch (`?club` vs `?club_id`) | Align URL params |
| Server 500 on page load | Corrupted `.next` cache | In your own worktree only: `rm -rf .next && npm run dev` |
| "Cannot find module vendor-chunks" | `.next` corruption | In your own worktree only: `rm -rf .next && npm run dev` |
| Page works for admin only | Hardcoded user ID | Check role/ID conditionals |
| Styles not updating | Browser cache / Vercel CDN | Hard refresh, check incognito |
| Unused hook ReferenceError | Hook imported but not called | Remove unused import or call it |
| Merge conflict markers in source | Bad rebase resolution | `grep -rn "^<<<<<<< " src/ pages/` and fix |

---

## 9. PROJECT DETAILS

**Stack:** Next.js 16 (Pages Router), React 18, Supabase (PostgreSQL + Auth + Realtime),
Tailwind CSS + DaisyUI, Zustand.

**Auth:** Same-origin Supabase via `smarter-poker-auth` localStorage key.
User logs into smarter.poker, all sub-apps share the session.

**Production URL:** `https://smarter.poker`
**Club Arena URL:** `https://smarter.poker/hub/club-arena/`

### Club Commander Rules
- No emoji. Clean professional UI.
- Facebook color scheme: Primary #1877F2, Background #F9FAFB
- Inter font for all text
- Check DATABASE_SCHEMA.sql before creating/modifying tables
- Check API_REFERENCE.md before creating/modifying endpoints

---

## 10. WORKING RULES (set by Dan, binding on all agents)

1. One step at a time. Finish and verify before starting the next.
2. Do it right, not fast. No band-aids. No polyfills over broken foundations.
3. However long it takes. Scope honestly.
4. Plan before you code (Tier 3 only).
5. Verify on real hardware. "It compiles" is not verification.
6. No forbidden language: never say "looks good". Never call AI players "bots" (they are horses). No emoji in code.
7. Mobile-first. 375px width first, then scale up.
8. Never stop to ask for permission to do obvious work.
9. When corrected, change course immediately. Do not defend the rejected path.
10. Retain the current task checkpoint and evidence. Read relevant prior context; update persistent memory only when explicitly authorized.
11. No exceptions. Every rule, every task, every session.
12. Never ask "should I?" -- just do it. Only stop for genuine forks.
13. **Preserve work in an owned checkout.** Commit explicit paths with normal hooks and follow `PUBLISHING.md`. Do not rely on or restart any reset loop or shared-clone push service.
14. **Never hand Dan a job you can do (Dan, 2026-10-12, BINDING).** Dan, verbatim: "DON'T EVER ASK THE HUMAN TO DO A JOB YOU CAN DO AND SHOULD DO." That includes merging your own PR, waiting on its checks, and verifying the change live. Finish the delivery yourself through PUBLISHING.md. If a tool genuinely refuses an action, say exactly what refused and what you did about it - never end with "you can merge it here".
15. **The footer is locked to the bottom (Dan, 2026-10-12, BINDING).** The bottom navigation bar is `position: fixed` at `bottom: 0` on every page and width, never floating mid-page. Its hide-while-scrolling-down behaviour (section on `useHideOnScroll` in `src/components/ui/BottomNavBar.jsx`) slides it off the bottom edge and back; it never moves anywhere else. Note: a full-page screenshot paints a fixed bar wherever the viewport was, which looks like a mid-page footer - check footer position with a viewport screenshot or `getBoundingClientRect()`, never a full-page capture.

---

---

## 10.44 A PAGE IS NOT REBUILT BY ITS OWN ADDRESS (2026-12-22)

A page that changes its own URL uses `{ shallow: true }`, and a shallow change
never remounts it. The page key in `_app.js` comes from `usePageInstanceKey`
(`PageErrorBoundary.jsx`), never from `router.asPath`: that key destroyed the
social page while a player typed. Do not exempt routes one at a time. Checks
sign in with `e2e/fixtures/signedInSession.mjs`, never through the form, whose
front door refuses automated browsers by design. Why each broke:
`.agent/audits/2026-12-22-why-the-hub-check-the-composer-and-the-vip-proof-broke.md`.
Pinned by `__tests__/a-page-is-not-rebuilt-by-its-own-address.law.test.mjs` and
`__tests__/no-test-report-carries-a-password.law.test.mjs`.

## 10.45 NO WORLD HUB CARD IS HIDDEN (Dan, 2026-12-02, BINDING)

Dan, verbatim: "UNHIDE TRIVIA GAMES, AND MAKE IT PUBLICALLY AVAILABLE TO EVERY
ONE, UNHIDE ANY AND ALL WORLD HUB CARDS NOW PLEASE... NOTHING SHOULD BE HIDDEN
ANYMORE" and "UNHIDE THE PERSONAL ASSISTANT AND ANYTHING ELSE THATS HIDDEN FROM
THE WORLD HUB PAGES".

Every World Hub card (carousel, recent row, Customize My Hub, search) is shown
to every account, signed in or not. `OWNER_ONLY_HUB_CARD_IDS` in
`src/config/ownerOnlyHubCards.js` stays empty, and Club Commander is injected
for everyone (an account without a Commander login lands on its sign-in page).
The only thing that may remove a card is the player's own Customize My Hub
choice. Do not add owner, admin, account, VIP or rollout gates to hub card
visibility, and do not read older audits or plans that say a card "stays
owner-only" as current instructions: the October 11 owner-only list and the
November 24 Trivia rollout note were both superseded by this rule. A feature
that is not ready belongs behind its own in-page release control (as Trivia PvP
and Tournaments are), never behind a hidden hub card.

Why it broke: cards were hidden on 2026-10-11 and stayed hidden through later
audits that repeated "stays owner-only", and Commander was injected only for
accounts with a Commander login. Pinned by
`__tests__/owner-only-hub-cards.test.mjs` and
`__tests__/world-hub-cards-are-never-hidden.law.test.mjs`.

## 10.46 VIP ACCESS IS NOT A VIP SIGNUP (Dan, 2026-12-17, BINDING)

Dan, verbatim: "make sure if they have never signed up for the $1 vip it is
never hidden." A member on a free VIP month (phone verification, a promotional
grant) may still take the $1 first month (500 Diamonds and 25 chips). It adds
no VIP time: their VIP end is the later of the two terms and the $20 renewal
falls one month after the signup. Before paying they are told the next month
is $20 and that every $20 charge includes 25 promo chips, 500 Diamonds and a
month of VIP (`VIP_SIGNUP_PROMO_COPY.renewalDisclosure`).

Never decide a $1 offer, a sign-up row or a "you are already a member" banner
from `isVip` / `is_vip`. Read the server's first-month answer
(`resolveVipIntroOffer`, through `/api/store/vip-membership-status`), which
asks exactly what Card checkout asks: the running-term rule is ONE database
function, `public.vip_running_term_blocks_card_checkout(uuid)`, called by
`claim_vip_subscription_checkout`, `admit_vip_subscription_checkout` and (via
`readVipRunningTermBlocksCard`) every display. Never copy it into JavaScript.
A running term (free month, Diamonds, gift, unknown) never blocks a member who
has not subscribed by Card; only Lifetime, Lifetime provenance, or an account
that already holds or held a Card or in-app subscription is refused. No
reversal may take back a live Card month: gift refund/dispute and the
test-funding void floor at `public.vip_live_card_term(uuid)` (migration
20261218023611).

Why it broke: checkout only admitted a term it could prove free, so a
Diamond-paid or gifted member who never subscribed was refused; the menu rows used "not VIP", the store
showed "You Are Already A VIP Member" to every VIP, and the status route called
every non-card term a Diamond pass, so Manage and Settings told free-month
members their VIP was paid with Diamonds. Player Capalot reported it. Pinned by
`__tests__/sign-up-for-vip-is-the-top-menu-setting.law.test.mjs`,
`__tests__/vip-free-month-is-not-a-diamond-pass.law.test.mjs`,
`__tests__/vip-first-month-hardening.test.mjs`, `vip-purchase-wiring.test.mjs`
and `__tests__/vip-card-signup-over-any-running-term.test.mjs` (real PostgreSQL);
Club Arena: `tests/vip-access-is-not-a-vip-signup.law.test.ts`.

## 10.47 VIP IS ONLY EVER BOUGHT (Dan, 2026-12-17, BINDING)

Dan, verbatim: "$1 VIP ONLY COVERS EVERYTHING". VIP is held only by buying
it with money: the $1 first month and the $20 monthly Card subscription,
card-paid gift terms and Lifetime by card. The $10 comeback price was removed
on 2026-12-25 by the owner's ruling ("THERE IS NO $10 VIP PRICE", then
"THEY PAY $20 OR DON'T GET IT, THEY CAN QUIT ANYTIME THEY WANT, BUT WE AREN'T REDUCING THE PRICE EVER."):
a returning or lapsed member is offered the regular $20 month and nothing
cheaper. Pinned by `__tests__/vip-has-no-ten-dollar-price.law.test.mjs`. **Diamonds do not buy
VIP (2026-12-22):** `/api/store/purchase-vip-with-diamonds` answers 410, no
plan is `diamondCheckoutReady`, a gift is paid by card only, and the database
refuses on its own (Club Arena migration 20261223045248). The first version
of this section listed "paid Diamond terms" as a purchase, which is how a
Diamond route outlived it; audit
`.agent/audits/2026-12-22-vip-is-bought-with-money-only.md`. No promotion,
signup or Reddit bonus, welcome-back offer, referral, promo code, trial or
giveaway grants VIP time, and no copy advertises free VIP; their Diamonds and
promo chips stay. Nobody who already holds VIP loses any of it (the "free
month" in 10.46 now means only terms granted before this ruling).

App code never writes `is_vip` / `vip_tier` / `vip_expires_at` onto a profile
except the non-VIP birth state; every grant is a database purchase function
named only by its purchase file. Promo codes refuse VIP reward types
(`promoRewardGrantsVip`, `src/lib/promo/promoRedemption.js`).

Why it broke: "every signup gets a 30-Day VIP Card" was copied into the Reddit
/start bonus, the welcome-back offer, promo codes (VIP30, and the welcome-back
claim row was a typeable unlimited 30-day code) and the profile seed/heal SQL,
while funnel copy kept promising it. Audit:
`.agent/audits/2026-12-18-vip-is-only-bought.md`; migration
`20261218045322`. Pinned by `__tests__/vip-is-only-ever-bought.law.test.mjs`
and `__tests__/phone-verification-pays-diamonds-not-vip.law.test.mjs`.

## 10.48 THE SERVER DECIDES EVERY GATE (2026-12-22, BINDING)

A VIP feature opens on the server's answer and on nothing else. Every browser
gate (`useFeatureGate`, `useVIPGate`, `checkFeatureAccess`) asks
`GET /api/gates/feature-access` through `src/hooks/useServerFeatureAccess.js`;
that route runs `checkServerFeatureAccess`, which asks ONE database function,
`fn_vip_entitlement_report` (Lifetime, VIP, the free first week, All-Access), then
an unexpired pass for the feature. No route works VIP out from `profiles.is_vip`
again; a decision for members only (Diamond charges waived) reads
`readVipEntitlement(...).isVip`, which the free week and a pass never carry.
There are three answers,
never two: **granted**, **denied**, **unknown**. Only granted opens anything;
only denied shows a paywall; unknown (slow or failed read) is Try Again, so a
paying VIP is never told to pay and nobody gets in on a failed read.

Never read VIP from `localStorage` (`sp-vip-status`, `sp-vip-proof`,
`readVipProof`), from `user_metadata`, or from a window event to open a
feature, skip a charge or settle `isVip`. `vipHint` (AvatarContext, `useVIP`)
is the device's memory and is for drawing a badge a moment early, nothing more.
A screen gate is not enforcement: a route that returns paid data or performs a
paid action calls `checkServerFeatureAccess` itself.

A pass is bought the same way: the browser sends a pass key and a request id to
`POST /api/gates/purchase-pass`; the buyer comes from the session, the price from
the database (`fn_premium_pass_catalog`), and the debit and the pass are one
transaction (`fn_purchase_premium_pass`). No browser code debits Diamonds, writes
`premium_feature_access` or holds a copy of a pass price. Pinned by
`__tests__/a-pass-is-bought-on-the-server.law.test.mjs`.

Why it broke: the 2026-03-05/06 gates (`useVIP`, `useFeatureGate`) seeded VIP
from localStorage and let actions through while loading; the 2026-08-05 fix
(3c81ea6c) kept the cache as a "degraded" grant when requests failed; #3735
(2026-12-06) let a proof under five minutes old skip the server call. Record:
`docs/changelog/2026-12-22-the-server-decides-every-gate-and-watching-lives-is-free.md`.
Pinned by `__tests__/one-answer-decides-every-gate.law.test.mjs`,
`__tests__/no-gate-grants-from-the-device.law.test.mjs` and
`__tests__/no-api-route-uses-the-browser-gate.law.test.mjs`.

## 10.49 WATCHING LIVES IS FREE (Dan, 2026-12-22, BINDING)

Watching a stream is free for everyone, signed in or not. Going live and live
chat need VIP or a pass (`lives`, or `daily_unlock_all`). The gate sits on those
two actions and is enforced on the server by `refuseWithoutLivesAccess`
(`src/lib/gates/livesAccess.js`) in `/api/live/token` (broadcaster branch only),
`/api/live/start-stream` and `/api/live/comment`. No viewer route, the Lives
page, the stream list or the player may ask the gate. Liking and sharing are
free. Pinned by `__tests__/watching-lives-is-free.law.test.mjs`.
A Lives read never joins `profiles`: a signed-out visitor may not read it, so the
page said "No Lives Yet" over 11 recordings and joining said "Stream not found".
Names come from `/api/live/broadcasters` through `attachBroadcasters`. Pinned by
`__tests__/lives-show-broadcasters-to-every-visitor.law.test.mjs`.

## 10.4 THE HEADER PORTRAIT HAS ONE 1px CHROME RIM (Dan, 2026-11-29, BINDING)

Full current rule and history: `GLOBAL_HEADER_PROFILE_FRAME_LAW.md`. Tests:
`__tests__/global-header-profile-frame-law.test.mjs` and the real presenter
cases in `__tests__/global-header-approved.test.mjs`.

The owner explicitly approved a thin 1px matching chrome frame around the
live profile photo with the new black diamond-leather global header. This
supersedes the September 0.5px black rim and opaque masking disc. Both headers
this repository ships (`src/components/ui/UniversalHeader.js` and the vendored
`CommanderLayout.jsx`) use `ApprovedHeaderSurface.jsx` and its shared skin.

The avatar slot declares its 1px chrome border exactly once. It remains a
circle through its own aspect ratio, independent of the button's touch-target
height. The live photo is borderless, round and `object-fit: cover`. No baked
profile ornament, duplicate frame, shadow or old percentage-based mask may
return. Preserve real profile-photo selection and the existing explicit
Arena-avatar preference. Membership changes must keep the live portrait in
place while switching between five right controls and four without VIP.

**Historical regression:** in September the old whole-header artwork contained
a silver ring and blue glow. Removing its black masking disc exposed the
“thick broken frame” the owner had rejected; tests then wrongly forbade that
disc. The owner repeatedly requested a 0.5px black edge that “appears invisible.”
That was the correct repair for the old artwork. The November 29 direction
explicitly replaces that design. Keep the regression protection for one
circular, correctly centered live portrait; do not use stale tests to restore
either the old ring or the old mask.

## 10.5 HORSES ARE PLAYERS (Dan, 2026-08-27, BINDING — NO EXCEPTIONS)

**Dan, verbatim: "HORSES ARE NEVER EVER DISCLUDED BY DESIGN ON ANYTHING! THEY
MUST ALWAYS BE TREATED LIKE REAL LIVE PLAYERS!"**

This is a HARD LAW. It outranks any optimisation, any convenience, and any
assumption you arrive with. If you are writing a filter, a report, a payout, a
rule, a limit, a stat, a sweep or a guard, and you find yourself typing
`is_horse` in order to leave horses OUT of something a human would get — stop.
You are writing a bug.

### The rule

A horse pays the same buy-in, out of the same club wallet, through the same
RPCs, and sits in the same seat as anybody else. Therefore a horse:

- **EARNS** everything a human earns from the same action — VIP points, agent
  and super-agent commissions, `player_stats`, rakeback basis, leaderboard
  position, achievements, anything downstream of play or of rake;
- **IS PAID** everything a human is paid — prizes, bounties, refunds,
  shortfall back-pay, jackpots. Never "skip the horses" on a repayment;
- **IS SUBJECT TO** every rule a human is subject to — nit/VPIP eviction,
  limits, guards, integrity checks;
- **COUNTS** everywhere a human counts — player counts, engine provisioning,
  table liveness, conservation and reconciliation totals;
- **IS NEVER** silently filtered out of a report, a total, or a ledger.

### What is still allowed

`is_horse` remains legitimate for exactly two things:

1. **Identification** — surfacing the flag as DATA (a badge, a column, a
   roster field), or the horse-specific plumbing that creates, seats, funds
   and steers the fleet (`fn_register_horse_for_tournament`,
   `fn_seed_horses_to_floor`, `autoRebuyHorse`, HorseLogic, and so on). Those
   spawn and drive horses; they do not deny horses anything.
2. **The horse's input device.** A horse has no browser, so the engine
   supplies what a browser would: HorseLogic chooses its actions,
   `scheduleHorseAction` submits them inside the SAME turn timer a human
   gets, a synthetic heartbeat keeps its seat alive, and `autoRebuyHorse`
   funds its rebuy. Those exist to make a horse EQUAL to a human, not to
   give it a different deal. They are the only legitimate horse branch.

**THERE IS NO "EQUAL OUTCOME BY A DIFFERENT MECHANISM" EXEMPTION.** I proposed
one on 2026-08-27 — arguing a horse did not need the five-second rebuy pause
because `autoRebuyHorse` got it back another way — and Dan rejected it
outright:

> "TABLES ARE DESIGNED TO BE USED BY EVERYONE, EVERY HORSE OR HUMAN PLAYER
> NEEDS TO BE TREATED 100% EXACTLY THE SAME ALL ACROSS THE BOARD IN EVERYTHING
> FOR THE CLUB ARENA. YES IT STILL NEEDS TO THE SAME 5 SECOND PAUSE TO REBUY.
> NOT EVERY HORSE ALWAYS REBUYS IN THE CASH GAMES, AND IF YOU DIDN'T GIVE THEM
> THE SAME EXACT FEATURES AND FUNCTIONALITY, PEOPLE WOULD NOTICE!"

**TIMING IS PART OF THE TREATMENT.** The tell is never one hand, it is the
RHYTHM: a table that stops for five seconds when one seat busts and rolls
straight on when another has just told every watching player which seats are
horses. And the pause is not ceremonial for a horse either — the stop-loss
(two rebuys) and an empty club treasury both mean it genuinely may not come
back, so the window it gets to decide has to be the same window.

The test is therefore **"is it identical"**, not "is it equivalent". Same
features, same functionality, same pauses, same timers, same rules.

Anything where horses would be reported as opt-in (a `p_include_horses`
parameter) MUST default to **true**.

### Why this rule exists

On 2026-08-27 I wrote `AND NOT COALESCE(p.is_horse, false)` into
`fn_settle_tournament_rake` on my own assumption that horses are "house
players" who should not earn. Nobody asked for it. Every tournament on this
platform is horse-heavy, so the effect was that tournament rake attribution
earned **nothing for anyone** — 39 settled events, zero VIP points, zero agent
commissions — and I then reported that zero as "correct behaviour". It was my
invention presented as a design decision, which is worse than a plain bug.

Fixed and backfilled in `20260827_horses_are_players_law.sql`, along with two
others found in the same sweep: horses were exempt from nit eviction, and a
lone horse was denied a dealing engine that a lone human would have received.

### Decided retention exception

The owner set eight-day horse-only hand history (September 17, 2026; it was seven) and indefinite human-hand history, as recorded in Club Arena CLAUDE.md section 10.5. This is an approved storage exception, not an unresolved permission request or unequal gameplay treatment. Preserve the configured retention policy; a new change remains the owner's decision.

---

## 10.6 YOU DECIDE THE MONEY (Dan, 2026-09-02, BINDING)

**Dan, verbatim: "YOU HAVE FULL CONTROL TO MAKE ANY AND ALL DECISIONS ON WHAT
SHOULD BE DONE WITH REAL MONEY AND REAL CHIP SCENARIOS. ALL CLAUDE AGENTS CAN
CHOOSE THE BEST OPTION THATS RECOMMENDED AND MAKE ALL CHANGES WITHOUT ASKING
ME, IF THEY HAVE A CLEAR PATH OF CORRECTION AND RECONCILIATION."**

Identical text lives in the Club Arena CLAUDE.md as section 10.9. The database
is shared, so the rule has to be, or an agent reading the wrong repo reaches
the wrong conclusion about the same wallet.

This ends the holding pattern where an agent finds a broken payout, writes a
careful paragraph explaining it, files it "for Dan", and leaves the money
frozen. That pattern has a cost and players pay it: on 2026-09-02 three
tournaments sat frozen at once and the oldest had been unpaid for fifteen
hours, entirely because the last agent to look decided the money was somebody
else's call. It was not. It is yours.

### What the grant covers

Unpaid prizes, wrong finishing positions, refunds owed, shortfall back-pay,
stranded stacks, commissions and VIP points never attributed, a ledger that
does not balance because of a platform defect. Find it, decide it, ship it,
and say plainly what you did. You do not open with a question.

### A path is CLEAR only when all five of these hold

1. **The outcome is READ, not assumed.** You can state what happened from rows
   in this database. The invented `is_horse` filter in section 10.5 is what an
   assumption dressed as a decision looks like, and it cost 39 events their
   whole rake attribution.
2. **Nobody is paid twice.** The credit goes through the platform's own
   idempotent path (`fn_tournament_payout_reconcile`, `fn_credit_and_log`, the
   per-user prize keys). Never hand-write a wallet row.
3. **Nothing is taken back from a player for our mistake.** Overpay our defect
   caused is absorbed, reported, and left alone.
4. **You proved it in a transaction you rolled back first.** The numbers you
   commit are the numbers the probe returned, and the migration asserts them so
   it aborts if the board moved underneath you. This is also RULE 2 and
   `.agent/workflows/migration-safety.md`: a money migration is Tier 3.
5. **You can write the paragraph.** One paragraph naming every affected player
   and why they got what they got. If you cannot write it, you do not
   understand the case well enough to settle it.

If any invariant lacks proof, investigate and repair it before the financial write. Continue independent assigned work and report a genuinely unavailable input precisely; no renewed approval gate is required.

### When the evidence disagrees with itself, prefer the witness that was there

Settling the 12:00 AM freeroll on 2026-09-02, re-deriving all 215 finishing
places from `eliminated_at` moved players by up to three places and would have
paid 168.51 in top-ups on a pool with 282.06 already out the door. The live
engine had watched each player bust and recorded the order as it happened; the
timestamps had not. The recorded order was kept and ONE player inserted into it.

### The record is part of the fix

A settlement is finished when all four exist: the migration with its reasoning
in the header, the audit note under `.agent/audits/`, the `financial_alerts`
row resolved with a `resolution` note saying what was accepted and why, and the
code fix that stops it recurring.

### Financial scope and immutable records

Apply the current owner policy: assigned work needs no additional human
approval. Preserve established business rules, authorized scope and financial
invariants. Do not add unrelated future-event pricing or external payments to
a repair. Never rewrite or delete settled history to make a number look tidy;
use the existing traceable correction path.

---

## 10.7 MERGED IS NOT LANDED

After a PR merges, later branch commits need an owned follow-up branch and PR. Inspect the actual PR and merged files; a successful push into a closed PR proves no integration. Follow `PUBLISHING.md` through live verification. Use ordinary hooks and inspect their supported behavior; never rely on disabled autopilot or undocumented override variables.

## 10.71 A POKER AVATAR IS FIRST-PARTY ART (Dan, 2026-12-22, BINDING)

Dan, verbatim: "the user 'robin9719' somehow did not get an avatar picked or
randomly assigned. That can never happen". Every new player holds a Poker
Avatar (`profiles.arena_avatar_url`) that was picked from, or assigned from,
our own library. A Google or Facebook sign-in picture is never a Poker Avatar:
it stays the social profile photo (`avatar_url`) only. A player who wants their
own photo at the table uploads it in Club Arena, which stores it with us.

Three layers, do not loosen one alone: `isValidSignupAvatarUrl`
(`src/lib/signupAvatars.mjs`) accepts `/avatars/free/*` only; Step 2 of
`pages/auth/signup.js` offers library portraits only; and
`fn_profiles_default_ninja_avatar` (trigger on `profiles`) replaces any Poker
Avatar that is not a same-origin path or https on smarter.poker, a subdomain
or this project's storage with a library portrait. A migration that redefines
that function must carry the rule forward.

Why it broke: Step 2 of social signup (#4373, 2026-12-20) added a "My Photo"
choice that saved the raw sign-in picture URL as the table portrait when a
player tapped it (the page itself starts on a library portrait), the
validator accepted any https URL, and the database guard kept every https URL
it did not think unsafe. Google's picture for an account with no photo is a
letter on a coloured disc and Facebook's URL expires, so five players sat with
an initial or a dead link (repaired 2026-12-23). Pinned by
`__tests__/a-poker-avatar-is-first-party-art.law.test.mjs`; migration
`20261223050954`.

## 10.72 NO ADDRESS SAYS HORSES, AND A MESSAGE SHOWS A SHORT LINK (Dan, 2026-12-24, BINDING)

Dan, verbatim: "no link anywhere inside of smarter.poker should ever say horses
... If this is for the admin page, change horses to Admin, and full links
should never be shown like this in messenger, it should be displayed as a short
link." The staff console lives at `/admin` (`/admin/sql-console`,
`/admin/hg-moderation`, `/admin/hand-reviews`); `/horses/:path*` redirects there
permanently. No page is published under `pages/horses`, and no page, component,
library or database function writes a `/horses` page address. `/api/horses/*`
is an internal address nobody is shown and is unchanged. Message text draws a
web address through `shortLinkLabel` (`src/lib/messenger/shortLinkLabel.mjs`):
no scheme, no query string, a long path cut; `href` keeps the full address.

Why it broke: the console was published at `/horses` when it was built, the
Help Ticket function `fn_route_bug_report_to_owner` carried that address
(changed by migration 20261224160508), and `MessageContent` printed each
address in full. Pinned by
`__tests__/no-address-says-horses-and-message-links-are-short.law.test.mjs` and
the rendered Help Ticket case in `__tests__/messenger-media-attachments.test.mjs`.

## 10.73 THE SPADE BOOM IS FIRST (Dan, 2026-12-25, BINDING)

Dan, verbatim: "the first thing any player see's when they sign in for the
first time is the smarter poker 'spade boom animation'. thats ALWAYS THE VERY
FIRST THING ANY PLAYER MUST SEE BEFORE ANYTHING ELSE APPEARS."

After it: WITH a referral code, the offer (`/hub/verify-phone?welcome=1`), then
the tutorial. With NO referral code, `/hub/welcome`: the tutorial (watched or
skipped), the Welcome Aboard card, and after Claim is verified or skipped,
Choose Your First Stop. The owner approved both cards' artwork.

- `src/lib/firstSignInOpening.mjs` owns "has this account been shown the opening".
- `newPlayerFirstScreen` in `src/lib/firstStops.mjs` owns which lane. Signup,
  `/auth/callback`, Google One Tap and the World Hub all ask that file. A new
  sign-in door asks it too; none decides alone. A plain address the player was
  headed for is not a referral: it travels as `?next=` and Skip returns to it.
- A first screen draws nothing until `useFirstSignInOpening` has settled, and it
  is not settled until `router.isReady`. Signup draws nothing of its own once
  the account is signed in. The opening is above every header
  (`OPENING_Z_INDEX`), and `/hub/welcome` has no site chrome or prompts.

Why it broke, four ways: the opening was wired to buttons an email signup never
presses; a static page does not know its own address on the first render, so the
offer painted for 27 ms first; the header's layer was above the opening; and
each door chose its own destination. 1,752 source and component tests passed
with three of those present, because only a browser sees what is on screen.
Proof: `e2e/041-first-sign-in-flow.spec.ts` (a frame log, browser gate),
`__tests__/the-spade-boom-is-first-on-first-sign-in.law.test.mjs`,
`__tests__/a-player-with-no-referral-code-gets-the-welcome-cards.law.test.mjs`.

**The cards are shown once per ACCOUNT, and never without their words.**
`public.welcome_flow_steps` keeps the first time each account reached each step
(`src/lib/welcomeProgress.mjs`, `/api/hub/welcome-progress`; counts at
`/admin/signup-health`, New Player Screens). `hubFirstScreen` decides what the
World Hub opens: a new player with no referral gets the cards once or stays on
the Hub, never the referral offer. The Hub marks the welcome as shown only on the
line that sends the player there: marked earlier, a restarted check read "already
shown" and nobody was sent (live, 2026-12-25; only the live check saw it). A card whose art fails or takes 3 seconds is
drawn in plain text (`PlainStopsCard`), because its words are painted into the
art and the buttons over it are invisible. The line under Claim is live text,
never art: the Diamonds arrive when the phone is verified, and December 23 to 31
signups are told about their 25 chips. The published screens are opened every
four hours by the `first-sign-in` job of `hub-live-check.yml`.

**Every door asks one rule, and one phone has one spelling (2026-12-25 audit).**
A sign-in that finds an unverified phone asks `prepareSignInFirstScreen`; Google
One Tap asks the server who referred the player (`signup-details`, action
`referral`); Step 2 plays the opening when no button did; the Reddit `/start`
page plays its own copy (`public/start/lib/opening.mjs`) and pays its bonus
before anything else. A phone number is written only by `resolvePhone`
(`src/lib/smsSendGuard.mjs`), and `checkSmsDestination` refuses any other
spelling: +4407911... and +447911... were one handset and two rewards. A reward
on a card is live text and is what THIS player is paid (the art printed the
inviter's 10 chips). Why each broke:
`docs/changelog/2026-12-25-new-player-path-audit.md`. Pinned by
`__tests__/every-door-asks-one-rule.law.test.mjs`,
`__tests__/one-phone-has-one-spelling.law.test.mjs` and the browser spec.

**Step 2 never takes back a name (2026-12-26).** A player who left Step 2 may
already play under a name: `begin` returns it (`chosenIdentity`), the form starts
from it and preselects no portrait over theirs. The Hub sends a player who owes
Step 2 to it once a visit, phone verified or not, and sends any player once
(`sentToFirstScreen`). The opening is counted where it plays. Pinned by
`__tests__/a-player-keeps-the-name-they-chose.law.test.mjs`.

**A signup is held on the ACCOUNT before a door waits on anything (2026-12-25).**
Facebook may share no email. `/auth/callback` then calls `holdSocialSignup`
(`src/lib/auth/noEmailSignup.mjs`) before it asks for one, and the emailed link
returns to `/auth/callback`. It used to save nothing and return to the front
page, losing the invite and Step 2 (the age check). Storage, cookies and the
address do not reach the browser a link opens in. Why it broke:
`docs/changelog/2026-12-25-a-signup-with-no-email-keeps-its-invite.md`. Pinned by
`__tests__/a-signup-with-no-email-keeps-its-invite.law.test.mjs`.

## 10.8 A CHECK THAT NOBODY CAN SEE IS NOT A CHECK

Required checks must actually execute and their results must be readable for the candidate revision. A missing or inaccessible result is unknown, not passing. Use configured Actions run/job evidence when another interface lacks check access. Historical watchdog reporting is not release authority; those retired workflows must not be reactivated. Retain the owning run and applicable result in the task checkpoint.

## 10.85 CREDENTIAL AUTHORITY

Necessary credential/configuration repairs within the assigned work require no
additional human approval under the September 17 owner policy. Use the existing
service identity, intended permissions and canonical secret store through an
authorized supported tool. Verify the affected authentication/check result.
Check access and secret metadata early; an unavailable key must not stop
independent delivery work. Follow explicit tool handoff requirements and name
their source instead of inventing a new owner approval.

Never print secrets, read environment-file values, scrape another task's
credentials, guess a test identity or use the owner's personal account for a
probe. Keep synthetic sessions scoped locally. The prior login outage came
from assigning a probe the owner's identity; preserve the identity checks
and session safeguards that prevent that failure.


---

## 10.86 AN EMAIL IS MATCHED EXACTLY (2026-12-26)

Emails are looked up with `.ilike()` because stored case can differ. `_`, `%` and
`*` are legal in an address and mean "anything" there. Every such lookup passes
`exactEmailPattern(value)` (`src/lib/security/exactEmailPattern.mjs`); no other
escape is written by hand. The same fault was fixed in one route on 2026-08-04 and
copied into eight more, because the fix was a line and not a rule. Pinned by
`__tests__/an-email-is-matched-exactly.law.test.mjs`.

## 10.87 A SAVE THE PLAYER IS TOLD ABOUT WAS SAVED (2026-12-26)

Supabase answers a refused write with `{ error }`; it does not throw. Never log that
error and then show success: `if (error) throw error`, then the message. An UPDATE no
row rule allows is worse: it changes 0 rows and returns no error. A browser never
inserts into `notifications`; the database or a server route writes the notice.
Column and table names in `pages`, `src` and `lib` are checked against
`scripts/ci/world-hub-schema-manifest.json`, a copy of the LIVE schema, never built
from migration files. Refresh it as the header of
`scripts/ci/check-world-hub-schema-contract.mjs` says. Why each broke:
`docs/changelog/2026-12-26-a-save-the-player-is-told-about-was-saved.md`. Pinned by
`__tests__/a-save-the-player-is-told-about-was-saved.law.test.mjs` and
`scripts/ci/test-world-hub-schema-contract.mjs`.

## 10.88 ONE BLOCK COVERS EVERYTHING, AND A REPORT REACHES A PERSON (2026-12-26)

Three block lists exist (`blocked_users`, `user_blocks`, `messenger_blocked`), each read
by different features, and a player blocked on a profile could still message and call.
Triggers now copy every block and unblock to all three and refuse a friend request or a
follow between a blocked pair. Never add a fourth list, or drop a copy trigger. A new
kind of report calls `fn_tell_staff_about_report()`: a report saved where nobody reads it
is not a report. Every one of these is done for real every four hours by
`scripts/ci/player-actions-live.mjs`; a new thing a player can save joins it. Pinned by
`__tests__/what-players-save-is-tried-for-real.law.test.mjs`.

## 10.9 NEVER SCHEDULE ANYTHING ON THE CLAUDE SCHEDULER (Dan, 2026-09-04, BINDING)

**Dan, verbatim: "IF YOU ARE SCHEDULING ANYTHING TO 'RUN ON CLAUDE SCHEDULER'
IT WON'T WORK OR SAVE, BECAUSE IM NEVER ON THE SAME ACCOUNT LONG ENOUGH" and
"MAKE IT A HARD LAW THAT NO OTHER AGENT SCHEDULES ANY CRITICAL TASK, WATCH DOG
OR ANYTHING ELSE THERE ... ALWAYS CREATE A REAL CRON USING OPEN CLAW".**

An agent MUST NOT create a scheduled task with the Claude scheduled-tasks tool
(`mcp__scheduled-tasks__create_scheduled_task`, the "Scheduled" panel). Not a
watchdog, not a verification timer, not a follow-up check, not "I will look at
this again in an hour". Section 11 below already says every scheduled
application trigger goes through Open Claw; this closes the one loophole it did
not name.

### Why it fails silently

Those tasks belong to ONE Claude account. Dan works across several, so a task
installed from this session is unreachable from the next. It does not error and
does not warn - it keeps reporting `enabled: true` and never fires again.

Measured, not theoretical: `smarter-poker-cron-health` was scheduled every six
hours, read `enabled: true`, and its `lastRunAt` was **2026-06-17** - dead for
two and a half months while looking healthy. It also duplicated
`.github/workflows/cron-health.yml`, which had been doing the job correctly the
whole time. Deleted 2026-09-04.

A scheduler that lies about running is worse than none, because somebody stops
watching the thing it claimed to watch.

### Scheduled business work

Preserve unrelated existing business schedules. New scheduled functionality requires explicit task-specific owner instruction and the approved owning platform described in section 11. No watcher, timer, scheduled agent or repair job may initiate, advance, retry or certify a release. Follow the operating law for provider waits.

### What this does NOT forbid

Dan installs tasks there himself, on every account at once, on purpose.
`horse-daily-audit-analysis` is his: deliberately present on multiple accounts
for redundancy, claiming a row in `horse_job_runs` so exactly one account runs
it per day. That is his design, it works, and it stays.

The ban is on AGENTS putting platform-critical work somewhere it will quietly
vanish - not on Dan's own tooling.

---

## 11. SCHEDULED JOBS / CRONS (existing business behavior)

This section does not authorize new scheduled work. The operating law and hardening standard prohibit scheduled release or repair mechanisms. New business schedules require explicit task-specific owner instruction; preserve unrelated existing ones.

**All new scheduled jobs go to Open Claw on Hetzner. Never to `vercel.json`.**

The platform is mid-migration (Phase 2 of `smarter-poker-optimization-plan.md`).
Until Phase 2A.4 closes, the 16 jobs currently in `vercel.json` stay there,
but NO new entries are permitted. The 16 overflow jobs are already on Hetzner.

### 11.1 Where scheduled jobs live

| Layer              | Path / URL                                               | Purpose                                  |
|--------------------|----------------------------------------------------------|------------------------------------------|
| **Scheduler**      | `scripts/openclaw-cron-dispatcher.py` (deployed to Hetzner `openclaw-dispatcher` VM — systemd `openclaw.service`) | Decides when a job fires |
| **Handler (now)**  | `pages/api/cron/<name>.js` in this repo                  | Does the work (will move to `workers` repo in Phase 2B) |
| **Handler (later)**| `smarter-poker-workers` repo (Phase 2B, not yet created) | Will replace monolith cron routes        |
| **Auth**           | `Authorization: Bearer $CRON_SECRET` on every call       | Same secret, all tiers                   |

### 11.2 How to add a new scheduled job

1. Add the handler under `pages/api/cron/<name>.js` following the existing
   pattern (check `Authorization` header against `process.env.CRON_SECRET`,
   use `src/lib/supabaseServerClient.js`).
2. Add the explicitly authorized schedule entry to `scripts/openclaw-cron-dispatcher.py` with its expression, URL and name. Deliver through an owned branch and protected merge under PUBLISHING.md.
3. Deploy the dispatcher to Hetzner: `bash scripts/deploy-openclaw.sh`
   (script scp's the updated Python file, restarts systemd, and tails
   `journalctl -u openclaw` to verify the new job registered).
4. Watch one fire-cycle in production before considering the job shipped.
5. If the job's FAILURE is itself an incident (a probe, a watchdog, a
   settlement), add it to `CRITICAL_JOBS` in the dispatcher with a
   consecutive-failure threshold. The dispatcher then pages (SMS via the
   existing `_alert()` path) after that many non-200s in a row and sends one
   recovery when it is 200 again. A journal line nobody reads is not an
   alert. Added 2026-09-04 with the Club Commander login-bridge probe as the
   first entry; `__tests__/openclaw-critical-jobs.test.mjs` proves the
   counting.

   **A still-failing job keeps paging (2026-09-19).** The first page used to
   be the only one: after it, the dispatcher logged and nothing else. The
   login-bridge probe failed hourly from 2026-09-12 to 2026-09-18 - Commander's
   Supabase service-role key had stopped being registered for the project -
   and that produced ONE SMS, on the second hour, then six days of silence.
   One missed message was the entire warning. `CRITICAL_REPAGE_LADDER_S` now
   re-pages a still-broken episode an hour after the first page, four hours
   after that, then daily, each one carrying how long the fault has run. The
   ladder escalates rather than repeating a fixed interval, because a job that
   flaps for twenty minutes must not become a pager storm and a job that has
   been down for a week must not be silent. The ladder position survives a
   restart (`pages_sent`, `last_page_at`, `failing_since` in the alert state),
   and state written before the upgrade starts the ladder rather than paging
   instantly on the next tick.

### 11.3 What is BANNED

- **Adding entries to `vercel.json`'s `crons` array.** CI will fail.
- **Creating files in `pages/api/cron/`** that don't correspond to an
  existing job being moved from Mac-LaunchAgent or Vercel. CI will fail on
  net-new file count growth.
- **Scheduling jobs from any other source** — no raw cron on other servers,
  no GitHub Actions on a `schedule:` trigger for application logic, no
  Supabase `pg_cron`, no Vercel deploy hooks acting as scheduled triggers.
  Every scheduled application trigger goes through Open Claw.
- **Deploying `openclaw-cron-dispatcher.py` changes without running
  `bash scripts/deploy-openclaw.sh`.** The repo file and the production
  file on Hetzner must never drift.

### 11.4 Existing schedule inventory

The following `.github/workflows/*.yml` files DO have legitimate `schedule:`
triggers because they run CI-side work (not application logic) and need
GitHub's environment to execute:

- `charity-scraper-v5.yml`
- `daily-scraper.yml`
- `hendonmob-auto-sync.yml`
- `jsonld-scraper.yml`
- `poker-series-auto-pilot.yml`
- `venue-scraper.yml`
- `weekly-schedule-scraper.yml`
- `stale.yml`
- ~~`club-arena-scheduled-deploy.yml`~~ — **RETIRED 2026-09-03**, together
  with the Club Arena sync it was the daily deploy-hook safety net for. Club
  Arena publishes to its own origin now and this repo is not rebuilt for a Club
  Arena merge. `scripts/ci/check-no-vercel-deploy.mjs` allows NO deploy-hook
  caller. Do not re-add it.
- `vercel-uniqueness-check.yml`
- **Historical, inactive release entry:** `branch-protection-watchdog.yml` — daily 09:00 UTC, auto-corrects `main` branch protection (added 2026-05-10 with PR #302)
- **Historical, inactive release entry:** `push-velocity-watchdog.yml` — hourly during work hours, alerts via GitHub Issue if no commits land on main for >4h (added 2026-05-10 after the 3h CHECK 6c stall)
- **Historical, inactive release entry:** `vercel-deploy-retry.yml` — already present in the CHECK 6c allowlist but previously missing from this list; recorded here to remove the doc/CI drift.
- ~~`agent-autopilot.yml`~~ — **DELETED 2026-12-24.** The owner retired autopilot on
  September 17: the agent that owns a pull request merges it (PUBLISHING.md).
  Nothing in this repository merges by itself. The file had also been dead
  since 2026-12-02, when GitHub began refusing `pull_request_target` in public
  repositories by default: every run ended `startup_failure`, with no job and
  no log. Do not use that event here. `agent-branch-proposal.yml` and
  `agent-open-pr.yml` still open a PR for a pushed agent branch, unless
  `.github/scripts/unfinished-work-guard.sh` holds it: a branch with a
  `bookmark`, `handoff` or `wip` path segment, or a head commit subject that
  starts with `wip`, `[wip]`, `bookmark:`, `bookmark(`, `handoff:`, `handoff(`
  or `do-not-ship:`, or contains `[do-not-ship]`. That guard exists because on
  2026-11-27 a handoff bookmark (PR #3170) was opened and auto-merged into
  production. Pinned by `tests/unfinished-work-is-never-auto-merged.test.mjs`.
- **Historical, inactive release entry:** `publish-watchdog.yml` — formerly every 15 minutes, compared `main`'s HEAD against the
  short sha `/api/health` reports and raises a self-closing issue when they
  diverge past a 20-minute budget. It cannot live in Open Claw: it asks GitHub
  what `main` is and asks the Vercel API what happened to that commit's
  deployment, and it exists precisely to catch the case where the deploy
  pipeline is not running. A watchdog that shares a failure domain with the
  thing it watches is not a watchdog. It never deploys anything — section 1.3
  forbids that, and it diagnoses instead.
  Since 2026-08-31 it carries two further checks on the same schedule rather
  than new `schedule:` triggers: the root service-worker precache, and
  **`check-cron-fleet-alive.mjs`**, which asks Supabase directly how long it
  has been since ANY Open Claw job recorded a run. That one must never become
  an Open Claw cron for the reason stated above — on 2026-08-31 the production
  `CRON_SECRET` was rotated without the Hetzner VM being updated, all 85 jobs
  returned 401, and nothing noticed, because a 401 is refused before
  `withCronHealth` records anything: the log does not fill with errors, it
  STOPS. `check-cron-liveness.mjs` asks for failures over 7 days in CI and is
  structurally unable to see that. Silence is the only observable, so silence
  is what is measured — threshold 25 minutes, against a worst observed gap of
  11 minutes across 21,095 runs in a normal week.
- ~~`news-digest.yml`~~ — **RETIRED 2026-08-16.** Migrated to Open Claw and
  removed from this list and from the CHECK 6c allowlist together, as this
  entry required. The stated blocker ("Open Claw replacement cannot deploy,
  SSH failures since 2026-05-17") had a concrete cause: `deploy-openclaw.sh`
  was hardcoded to `$HOME/.ssh/openclaw_ed25519`, a key that was never
  created, so it aborted at its prereq check every run — no deploy had ever
  succeeded, which is also why the dispatcher drifted 6 jobs behind the repo.
  The dispatcher additionally crashed on boot with `ConflictingIdError`
  because one path was registered 3x and job ids came from the
  path alone. Both fixed; deployed with 85 jobs, 0 errors. The digest now
  runs solely from Open Claw at tue 14:00 UTC. Do not re-add a GitHub
  `schedule:` for it — two schedulers at the same instant mail the real
  subscriber list twice.

- `academy-nightly-live-check.yml` — daily 09:17 UTC (added 2026-12-10 on
  Dan's instruction to build a nightly check of the live Poker Academy). It
  drives a real browser (Playwright) against production as the isolated
  Academy test learner and opens or closes one `academy-nightly` GitHub issue,
  which is CI-side work with no application logic, the same reason
  `publish-watchdog` (switched off since September) lived here and not in Open
  Claw. It never deploys,
  retries, repairs or certifies a release. Since 2026-12-11 the same run, with
  no second schedule, also checks that every recorded voice manifest and a
  sample of its audio files answer from production (no sign-in needed, so it
  runs before the learner exists), and names one outcome (site-down,
  voice-broken, voice-unknown, learner-missing, sign-in-refused, auth-unknown,
  learner-unmarked, academy-defect) whose plain-words fix it writes into the
  issue body; "could not tell" is never a pass. Pinned by
  `__tests__/academy-nightly-live-check.law.test.mjs` and
  `__tests__/academy-nightly-diagnosis.test.mjs`.

- `hub-live-check.yml` — every four hours at :41 UTC, opens the published World
  Hub signed in as the isolated player `vip-menu@probe.smarter.poker` (no
  password; one minted session), read-only, and raises one GitHub issue
  labelled `hub-live` while it fails. It needs a browser and issue access,
  which Open Claw does not hold. Added 2026-12-22 (owner:
  alert if the Hub, search or the tour breaks). Pinned by
  `__tests__/hub-my-games.test.mjs`. Since 2026-12-25 the same run, with no
  second schedule, has a second job, `first-sign-in`: it opens the new-player
  screens (CLAUDE.md 10.73) with every account, API and tracker request answered
  or refused in the browser, so it signs nobody up and writes nothing, and opens
  or closes one `first-sign-in-live` GitHub issue.
  A third job since 2026-12-26, `live-schema`, reads production's tables and columns
  and fails when the app asks for one that is not there (issue label `live-schema`).
  Read only. Pinned by `__tests__/the-app-is-compared-with-the-live-schema.law.test.mjs`.
  A fourth job, `player-actions` (2026-12-26), does what players save as two test
  players and only between them, then undoes it (issue label `player-actions-live`).
  Since 2026-12-31 it also asks, read only, that only the account that issued the newest
  invoices may mark them paid, that every document has its numbers, and that an outsider
  is refused on the published site. Pinned by `__tests__/invoice-week.test.mjs`.
  A fifth job, `favorite-reminders` (2026-12-31), reads the last two days of Club Arena's
  `fn_tournament_favorite_reminder_report` and fails when reminders are stuck, failed or
  were queued late (issue label `favorite-reminders-live`). Read only; a missing function
  or an unreachable database is could-not-tell (exit 3), never a pass. Pinned by
  `__tests__/favorite-reminders-live-check.law.test.mjs`.
- `home-games-live-check.yml` — daily 19:23 UTC (13:23 Central standard),
  added 2026-12-18 as the backup run of the Home Games signed-in live check
  (owner approval 2026-12-17: "YES APPROVED" to the test accounts; the
  check runs mainly after each World Hub and Commander Production
  deployment). It plays one game night as the isolated, password-less QA
  fixtures `home-games-host@probe.smarter.poker` and
  `home-games-player@probe.smarter.poker` in a private, unlisted group, and
  raises the `home-games-live` issue when no run has passed in 30 hours.
  Pinned by `__tests__/home-games-live-check-uses-isolated-fixtures.law.test.mjs`.

- `trivia-pvp-nightly-live-check.yml` — daily 13:17 UTC (07:17 Central
  standard, 08:17 daylight), added 2026-12-17 on Dan's instruction "Build the
  nightly PvP live test". It plays one real 10-diamond Trivia 1v1 on
  production at phone width (`scripts/qualification/triviaLive.mjs`, plain
  match, no runback) as the isolated Trivia PvP fixture
  `trivia-pvp@probe.smarter.poker` (`scripts/ci/trivia-pvp-qa-identity.mjs`:
  app_metadata marker, ordinary non-admin, not a horse, no password, signed in
  password-less by a separate mint step that alone holds the service
  credential), never the brand account, the owner or an admin. It opens or
  closes one `trivia-pvp-nightly` GitHub issue. Its own time because the
  Academy's 09:17 UTC slot is inside the 23:45-04:15 Central release freeze;
  13:17 UTC also avoids the 4-6 AM Central games-closed window and the
  :50-:03 UTC break. CI-side browser work with no application logic, the same
  reason as the Academy check. It never deploys, retries, repairs or certifies
  a release. Its manual `identity_setup` input creates the fixture if absent
  and tops it up to 500 diamonds through `add_diamonds_to_balance` (type
  `adjustment`, per-month reference) only while it holds under 100; a
  scheduled run never sets up or funds anything. Since 2026-12-17 the same
  run, with no second schedule, also plays a second 10-diamond match, answers
  three questions and leaves, proves through the server that it stays open
  with the stake held, and the next night (reading that match id from the
  previous run's artifact, `actions: read`) proves the hourly sweep settled it
  on the committed answers, never as a win for the leaver. Pinned by
  `__tests__/trivia-pvp-proof-uses-an-isolated-player.law.test.mjs`.

- `vip-menu-nightly-live-check.yml` — daily 14:23 UTC (08:23 Central
  standard, 09:23 daylight), added 2026-12-17 on Dan's instruction "BUILD ALL
  OF THESE" (item: a live check that keeps running). It opens both hamburger
  menus (World Hub at /hub, Poker Arena at /hub/club-arena/) at 375px as the
  isolated non-member fixture `vip-menu@probe.smarter.poker`
  (`scripts/ci/vip-menu-qa-identity.mjs`: app_metadata marker, ordinary
  non-admin, not a horse, never VIP, no password, signed in password-less by a
  separate mint step that alone holds the service credential), and checks the
  Sign Up For VIP row's place, words and destination against the server's
  `menuOffer` (`scripts/qualification/vipMenuLive.mjs`). Every checkout,
  billing-portal and other non-GET `/api/store/` request is aborted in the
  browser, so it never pays. It opens or closes one `vip-menu-nightly` GitHub
  issue naming one outcome (pass, row-missing, wrong-copy, wrong-destination,
  site-down, secret-missing, sign-in-refused, could-not-tell; "could not tell"
  is never a pass). Its time avoids the 23:45-04:15 Central freeze, the 4-6 AM
  Central games-closed window, the :50-:03 UTC break, the 07:00 and 10:00
  Central engine cutovers and the other two nightly checks. CI-side browser
  work with no application logic, the same reason as the Academy check. It
  never deploys, retries, repairs or certifies a release. Its manual
  `identity_setup` input only creates the fixture if absent; it never funds,
  credits or subscribes anything. The only write a run makes is the one a
  player makes: if Poker Arena's age gate has no date of birth for the
  fixture, the mint step states one adult date through the fixture's own
  session (`fn_set_my_birthday`), once (2026-12-18). Pinned
  by `__tests__/vip-menu-check-uses-an-isolated-non-member.law.test.mjs`.
  Since 2026-12-25 the same run, with no second schedule, has a second job,
  `promotions`: after the menu job, pass or fail, it opens the fixture's club
  Promotions page and Micro Tasks at 393px and 375px
  (`scripts/qualification/promotionsLive.mjs`) and checks that the counts,
  words, width, tasks and one task's details are what a player should see and
  that the feed answers within 10 seconds (and refuses a signed-out caller
  with a JSON 401). On that visit it never presses Launch Task: every `/api/offerwall/`
  address but the feed, and every host that is not ours, is aborted in the
  browser, and the page's own counters are answered there, so it changes
  nothing. The club is the one `/api/hub/my-games` names for the fixture; with
  none the outcome is could-not-tell, never a pass. Since 2026-12-31 a
  visit of its own (`promotionsLaunchLive.mjs`) presses Launch Task once for
  each way a task opens (frame, own tab, app store), with the launch, start and
  consent answered inside the browser, so no partner sees a click. It opens or closes one
  `promotions-phone-check` GitHub issue. Pinned by
  `__tests__/promotions-phone-check-changes-nothing.law.test.mjs`.

These are the ONLY permitted GitHub Actions `schedule:` cron triggers. Any
net-new workflow with a `schedule:` trigger is blocked by CI. To add one:
put the logic in a `pages/api/cron/` handler and schedule it via Open Claw
instead. If there's a genuine reason it must run GitHub-side (e.g., needs
the `github.token`), update section 11.4 above in the same PR and document
why Open Claw won't work.

### 11.5 CI enforcement

`.github/workflows/build-safety-gate.yml` has a dedicated check
(CHECK 6: Cron governance) that fails the build if:

- `vercel.json` crons array grows beyond its limit (16)
- `pages/api/cron/` file count grows beyond its limit (45)
- Any workflow file gets a new `schedule:` trigger that's not on the
  allowlist in section 11.4

Bypass = not allowed. If you legitimately need to move a job OUT of one of
these (e.g., retire a Vercel cron), shrink the baseline in the same PR.
The CI check compares to current-state, not a hard-coded number.

## Live Cash Games / scrapers — read before touching

`Cash Games Running` is published from MODELLED history, not a live scrape. The
Bravo live scraper is intentionally off. Before changing anything that reads or
writes `venue_live_tables`, `game_live_history`, `/api/poker/live-tables`, or the
PNM cash-games surface, read:

    .agent/workflows/live-cash-games-policy.md

It also records the Supabase key setup (Vercel is the source of truth — the keys
are correct), how the launchd daemons start, and the sandbox limits that make
`git push`, `playwright install` and `next build` impossible from a remote shell.

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
