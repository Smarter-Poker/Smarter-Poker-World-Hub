# Admin second factor and internal routes (2026-12-08)

Branch `security/h2-admin-second-factor-and-internal-routes-2026-12-08`. Private review findings
F6.1, F6.8, F1.3, F1.4, F1.5, F1.7, F1.10, F1.12, F2.4, F2.12.

## Cause

1. **The second factor on admin writes was looked at, not verified.** `middleware.ts` accepted any
   `mfa_session` or `mfa_trusted_device` cookie shaped `a.<recent number>.b` (a future number
   passed too) and its comment said the HMAC "is verified in the handler". Six admin handlers did
   that. About forty did not, including `POST /api/admin/execute-sql`, which opens a direct
   Postgres connection and runs the caller's SQL. One copied admin token plus a made-up cookie
   reached every admin write.
2. **The operator console (`/api/horses/*`) had no second factor at all.** It is outside the
   `/api/admin` prefix, so the edge gate never ran there: mint, economy, floor, fleet and player
   writes needed only a bearer token.
3. **The SQL console accepted the service-role key as a bearer password** and skipped every other
   check for it.
4. `/api/admin/health` had no check of its own; the edge passes any 21-character Authorization
   header on a GET. `/api/clawbot/status` said "No auth required" and read a service-only audit
   table. Nine debug routes under `/api/admin` were stopped only by `NODE_ENV`.
5. The cron secret helper accepted `?secret=` and compared with `===`;
   `/api/admin/purge-restricted-videos` (destructive, on GET) accepted it as `?key=`.

## Fix

- `src/lib/adminMfaProof.js` (new, Web Crypto only, no imports): the one verifier for both cookies.
  Signature (constant time), bound to the expected user, lifetime, not issued in the future, and
  no secret means refuse. It also holds `mintMfaProofToken` so the mint routes can call one
  function. The token format and the signing-secret order are unchanged, so cookies admins already
  hold keep working.
- `middleware.ts`: the shape check is replaced by that verifier, bound to the user the bearer names
  (the handler then verifies the same bearer). `x-admin-secret` and the jurisdiction bypass are
  compared in constant time and an unset secret matches nothing.
- `src/lib/adminSecondFactor.js` (new): `withAdminSecondFactor(handler, options)`. Every route file
  under `pages/api/admin` and `pages/api/clawbot` is exported through it (47 files; `exec-sql` is a 410 tombstone). A write needs a
  verified session plus a proof signed for that user, and the user's factor row must still be
  enabled. Machine callers pass with a header credential the route lists (`x-admin-secret`, and
  the cron secret where listed). `adminSession: 'always'` additionally requires a verified platform
  admin on every method.
- `src/lib/horses/operatorRoute.js`: after `requireOperator`, every method other than GET applies
  the operator rule below (`verifyOperatorSecondFactor`). All 29 `/api/horses` routes go through it.
- `pages/api/admin/execute-sql.js`: the service-role bearer path is removed; the proof is
  re-checked against the user the route itself verified, before `isAuthorized` is set.
- `adminSession: 'always'`: `health` and `clawbot/status` (admin session, or `x-admin-secret`, or
  the cron secret in a header), the nine `NODE_ENV`-only debug routes, `load-test`,
  `security-audit`.
- `src/utils/cron-auth.js`: header only, constant time, still throws when `CRON_SECRET` is unset.
  `purge-restricted-videos` uses it and asks a human caller for the second factor on GET.
- F2.12: a factor that is turned off (or missing) now refuses every outstanding cookie on these
  routes, on every device, through the existing `user_mfa_factors.enabled` column.

## Decision: the operator console is enrolment-aware until the switch is set

A count read of production on 2026-12-08 (coordinator) found 3 admin-role profiles and none with an
enabled second factor. The `/horses` console is used during live operations, so refusing every
operator write at merge was not acceptable. For `/api/horses` ONLY:

- operator has an enabled factor: a valid, user-bound, unexpired proof is required on every write;
  otherwise `403 { requiresMfa: true }`;
- operator has no enabled factor: the write is allowed as before, the response carries
  `X-Second-Factor: not-enrolled`, and one server log line names the route, request id and
  operator id;
- the factor row cannot be read: 503, never "not enrolled";
- `HORSES_OPERATOR_REQUIRE_SECOND_FACTOR` exactly `true`: an unenrolled operator is refused with
  the same `requiresMfa` signal (plus `requiresEnrollment`). Any other value is off.

`/api/admin/**`, debug, emergency and clawbot are NOT relaxed: the edge already demanded the cookie
there, so no legitimate browser flow passed without a real proof.

**To make the console strict:** each operator turns the text-code factor on and confirms it once at
`/auth/mfa` on the browser they use (the device is then remembered for 30 days); check that no
`/api/horses` response still carries `X-Second-Factor: not-enrolled` and that the log line has
stopped; then set `HORSES_OPERATOR_REQUIRE_SECOND_FACTOR=true` in the Vercel project (Production)
and redeploy. Until that step the remaining exposure is stated plainly: an operator who has not
enrolled is protected on console writes by the bearer token alone, exactly as before this change.

The console now follows the signal: `src/components/horses/useOperatorFetch.js` calls
`redirectToMfaChallenge()` (extracted in `src/lib/authUtils.ts` from the admin fetch that already
did this, so the redirect is written once) and the operator returns to the page they were on.

## Owner of record

- `/api/clawbot/status` and `src/lib/clawbot.js`: no code imports the library, all 17 tasks are
  `enabled: false`, and nothing in the tree calls the route. Until someone claims it, the owner is
  the platform admin lane (whoever holds `pages/api/admin`). It is admin-gated rather than deleted
  because the review asked for no deletion of routes; deleting the route, the library and the two
  tables is the clean end state.

## Verified

Run in the worktree, Node 22.23.5:

- `node --experimental-vm-modules --test __tests__/admin-second-factor.test.mjs`: 24 pass.
- `node --experimental-vm-modules --test __tests__/internal-routes-need-a-real-credential.test.mjs`: 12 pass.
- `node --experimental-vm-modules --test __tests__/admin-routes-verify-the-second-factor.law.test.mjs`: 8 pass.
- The same two behaviour files with `H2_SOURCE_ROOT` pointed at an untouched `origin/main`
  checkout: 4 and 5 restricted cases fail (forged cookie passes the edge, forged cookie runs SQL,
  service-role key runs SQL, missing secret passes, health and clawbot answer anyone, query secret
  accepted, list-profiles answers a stranger in development).
- Existing tests that load a touched route or the operator wrapper were re-run; see the commit
  message for the files whose loaders gained a stub for the new import.

Not verified here: a production build (`next build` is not run in the shared container; hosted CI
builds the pull request), and the edge runtime itself (the middleware is executed under Node with
the real `next/server`).

## Callers traced

- Admin UI pages use `fetchWithMfa` / `authUtils` fetch, which already route a
  `403 { requiresMfa: true }` to `/auth/mfa`.
- The operator console (`src/components/horses/useOperatorFetch.js`) redirects to `/auth/mfa` with
  a return path on `403 { requiresMfa: true }` and still throws the envelope error to the panel.
- `scripts/openclaw-cron-dispatcher.py` sends `Authorization: Bearer <CRON_SECRET>` on GET and has
  no job under `/api/admin`, `/api/horses`, `/api/debug`, `/api/emergency` or `/api/clawbot`, and
  no job that uses `?secret=`. `vercel.json` crons use Vercel's own Authorization header.
- `scripts/run_admin_sql.js` and `scripts/push-live.js` post the service-role key to the SQL
  console with no cookie and no admin route secret: the edge already refuses them. They are dead
  and now also refused by the route.

## What a live user will notice

- An operator with an enabled second factor needs a confirmed text code (or a remembered device)
  for `/horses` console writes and is sent to `/auth/mfa` and back when it is missing. An operator
  without one sees no change until the strict switch is set.
- `/api/admin/health`, `/api/clawbot/status`, `load-test` and `security-audit` no longer answer a
  junk header. `load-test` and `security-audit` in production now need the admin route secret
  header as well as their `ADMIN_API_TOKEN` bearer.

## Left

- F1.12: the edge sign-in and jurisdiction gates still do not run for `/api/rewards/*` and
  `/api/vip/*`. Every handler there verifies the session itself (now pinned). Turning the
  jurisdiction gate on would answer 451 to the native app in the restricted US states; that is a
  product decision and was not made here.
- F2.12 is partial: a password change, re-enrolment or "sign out everywhere" does not invalidate a
  cookie. That needs a per-user counter in the signed payload: a column such as
  `user_mfa_factors.proof_epoch`, the mint writing it into the token, and the verifier comparing
  it. Schema and mint side are outside this change.
- F2.11: the signing secret still falls back to the service-role key when neither
  `MFA_SESSION_SECRET` nor `SUPABASE_JWT_SECRET` is set, because the mint does. Setting
  `MFA_SESSION_SECRET` in Vercel (all environments) and then removing the fallback from the mint
  and from `resolveMfaSigningSecret` in one change closes it; removing it on one side only locks
  every admin out.
- The mint routes (`pages/api/auth/mfa/challenge.js`, `check-trusted.js`) and `src/lib/mfaGate.js`
  keep their own copies of the signing code. They can call `mintMfaProofToken` and
  `resolveMfaSigningSecret`; no mint change is required for this fix to work.
- The operator console is not strict yet: see the decision above for the one step that makes it so.
- F1.7 outside these directories: `app/api/test/route.ts`, the demo pages, `public/logo-audit.html`,
  and the 62 tombstones elsewhere were not touched.
- F1.10: the review lists ten files under `pages/api/cron` that compare the cron secret inline with `===` (not re-counted here);
  `pages/api/venue-scraper/trigger.js` accepts its own key as `?key=`; `pages/api/poker/gen-lobby-img.js`
  and `gen-lobby-bg.js` take a key in the query (constant-time compare). Not in this change.
