# 2026-11-28 - Repo traps hygiene

Seven things in the World Hub repo that kept tripping agents and the pre-push
gate. Each is fixed where it starts, and `__tests__/repo-traps-stay-fixed.law.test.mjs`
keeps it fixed.

## 1. `tsconfig.tsbuildinfo` is no longer tracked

**What:** removed from git (`git rm --cached`) and `*.tsbuildinfo` added to
`.gitignore`.

**Why:** it is TypeScript's incremental build cache. Every `tsc` run rewrote
it, which left the checkout dirty, and the pre-push gate then refused with
"commit tracked changes before checking the candidate". Nothing depended on it
being committed: `scripts/vercel-ignore.sh` and
`scripts/ci/detect-silent-revert.mjs` only list it as noise to ignore.

## 2. PostgreSQL tests run on any machine with PG17

**What:** a shared helper, `__tests__/helpers/postgres-scratch.mjs`, gives
tests a scratch directory and the environment to start PostgreSQL with. The
PG tests now use it.

**Why:** two separate causes.

- Some tests built their scratch under `/Volumes/SmarterWork/agent-work`, or
  refused to run unless `TMPDIR` was there. That volume is now read-only and
  owned by root, so they died with `EACCES` before testing anything
  (`reels-authority-repair-postgres`, `signup-player-number-postgres`, both
  PNM PG tests, `training-production-delivery-attestation`). Four more refused
  to run without a hand-set scratch env var (`home-games-*`,
  `notification-delivery-policy`, `vip-gifts`). They now use the env var when
  it is set and writable, else `RUNNER_TEMP`, `TMPDIR`, `os.tmpdir()`, `/tmp`.
  A root too long for a Unix socket path (macOS limit 104) is skipped.
- `vip-complimentary-term-does-not-block-card` was a different problem. It
  already used the system temp directory, but on macOS PostgreSQL quits with
  "postmaster became multithreaded during startup" when it is started with no
  locale set (a tmux pane or agent shell with no `LANG`). Every test now starts
  the server with `LC_ALL=C`.

`scripts/lib/phase6AtomicManagementSql.mjs` no longer requires its scratch to
be on that volume either. It now requires a real, writable directory.

Result: all 28 PG test files pass (or skip on purpose) on the Mac with no
locale or `TMPDIR` set. Before this, 13 of them failed.

## 3. Revoked-session law passes inside the CI bundle

**What:** `__tests__/the-hub-notices-a-revoked-session.law.test.mjs` now sets
its fake `localStorage`/`sessionStorage` and removes `document` before each
test, and puts the old values back after.

**Why:** it used to set them once, when the file loaded. The bundle
(`_test-guards-exist`) loads every test file before running any test, so later
files replaced that `localStorage` and left a jsdom `document` behind. The
module then saw "no local session" (LAW 3) and took the DOM prompt path
(LAW 1). Alone it passed 5/5. In the bundle, LAW 1 and LAW 3 failed.

Its new hooks are inside a `describe()`. In `node:test`, a top-level
`beforeEach`/`afterEach` runs around every test in the process. In the bundle,
that would have stripped `document` from other files' tests (the card picker
suite failed 18 tests when it was tried that way). `auth-network-deadline` and
`footer-ignores-scroll-anchoring` had top-level hooks of this kind already.
They are now scoped the same way, and the guard rejects any new ones.

## 4. "Hook imported but NEVER CALLED" warnings were false

**What:** CHECK 1 in `scripts/hooks/pre-push-js-safety.sh` now also counts a
hook as used when it is referenced as a value outside imports and comments.

**Why:** all six flagged store pages do use `useLayoutEffect`, through the
SSR-safe alias
`const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;`.
Removing the import, as the warning said to, would have broken those pages.
The pages are unchanged. A hook that really is unused is still flagged.

## 5. Wishlist `/api/` call: not a bug, now documented

**What:** the wishlist page's only `/api/` call is `GET /api/store/merch-catalog`.
That route is public: it returns the display-only catalog and reads no user.
The fetch now has a `public-api:` note saying so, and CHECK 7 of the pre-push
gate does not count a fetch marked with that note.

**Why:** the warning said the page had an `/api/` call and no auth. The
wishlist rows themselves come from `wishlistService` under the signed-in
session. The guard test fails if the route starts reading the user, or if the
page adds another `/api/` call, so either change has to send a token.

## 6. Messenger geometry spec type error

**What:** `e2e/messenger-media-geometry.spec.ts` now gives its CommonJS module
shim a real type (`{ exports: { MessageBubble?: ComponentType<...> } }`).

**Why:** `tsc` reported TS2339 `Property 'MessageBubble' does not exist on type '{}'`.

## 7. Pre-push TypeScript baseline after merging main

**What:** CHECK 10 of the pre-push gate now compares against `PUSH_BASE`, the
merge-base with `origin/main`. It used to compare against `@{u}` or `HEAD~1`.

**Why:** after `git merge origin/main`, `HEAD~1` is the branch's own previous
commit, from before main's new commits. A type error that came in on main
(`src/lib/bankroll/calculations.ts`, `fn_bankroll_totals` missing from the
generated types) was reported as "NEW ... introduced by this push" and blocked
a branch that never touched that file. Every other check in the gate already
used `PUSH_BASE`.

Errors are also now matched by `file(line,col): error TSnnnn`, not by the full
message. On this push the same `calculations.ts` error printed its shortened
union type (`... 231 more ...`) with different members in the baseline
worktree than in the checkout. An exact-text match called it "new".
