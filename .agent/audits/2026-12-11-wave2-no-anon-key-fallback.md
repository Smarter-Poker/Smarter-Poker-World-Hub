# 2026-12-11 Security wave 2: no server code falls back to the anon key

## The fault

244 server files (226 under pages/, 12 under src/, lib/god-mode-service.ts,
5 vendored commander-shared modules; 253 expressions) built their Supabase
client with

    process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

and the shared `createClient` did the same for any caller that passed no key
(dozens of routes pass a bare `process.env.SUPABASE_SERVICE_ROLE_KEY`, often at
module scope). With the server key missing, every one of them quietly ran as
the public anon role: reads came back empty or row-filtered, writes were
refused, and routes answered "not found", "0" or "invalid" instead of a server
fault. Nothing paged, because nothing looked down.

## The fix

`src/lib/server/serviceRoleKey.js` (browser-safe, no node imports):
- `requireServiceRoleKey(label)`: the server key, resolved as
  `src/lib/supabaseSecretKey.js` does (this app's own `SUPABASE_SECRET_KEY`
  first, then the legacy name), or a thrown `ServiceRoleKeyMissingError`
  (`code: SERVICE_ROLE_KEY_MISSING`, `statusCode: 503`). Never the anon key.
- `serviceRoleKeyOrNull(label)`: the same, returning null, only where the call
  site already treats "no key" as its own failure (SSR pages that answer 503 or
  an empty section, sitemaps that fall back to the checked snapshot).
- Both log one `[SERVICE_ROLE_KEY_MISSING]` error line per process naming the
  caller (the operational alert). They cannot write to the operational inbox:
  that write itself needs the missing key. `/api/health` reports
  `serverKey: missing` and answers 503, which the health watchers page on.
- `sendServiceKeyMissing(res, err)`: in an API catch, answers
  `503 { code: 'SERVICE_ROLE_KEY_MISSING' }` with Retry-After and no-store.

Applied:
- 229 files fixed (225 under pages/, src/, lib/; 4 vendored). Every API route
  that resolves the key, or imports a helper that does (apiSupabase,
  auth-middleware, home-games/rpcBridge, server/venueStats), answers 503 from
  every catch that answers the request (375 catch sites).
- `src/lib/supabaseServerClient.js` (the local override every route imports):
  a named key is passed through; no key means the server key or a client that
  refuses its first use with ServiceRoleKeyMissingError (construction never
  throws, because routes build clients at import and `next build` has no
  secrets).
- Isomorphic modules keep the publishable key in the browser and use the
  server key or nothing on the server (`brain/HorsePokerGTO`,
  `lib/god-mode-service.ts`); `brain/session-analytics` writes horse stats with
  the server key only (those tables have no browser policy). Two constants in
  `HorsePokerAdvanced`/`HorsePokerPersonality` were unused and are gone.
- Two "does the table exist" probes (`notifications/prompt-status`,
  `pwa/prompt-status`) no longer read a missing key as a missing table.
- Vendored commander-shared: audit, auth, tournamentAutoBreak and
  supabaseServerClient carry the upstream fix
  (Smarter-Poker/commander-shared#135). The vendored home-games/rpcBridge is
  deferred: no caller reaches it (the local override is fixed and
  check-vendor-drift CHECK B forbids bypassing it), and the pre-commit auth
  scan refuses any edit to it because a comment names supabase.auth.getUser.
  It returns with the next vendor refresh from upstream.

Client code is unchanged: browser modules read the publishable key directly
and never name the server key.

## Deferred (files of open pull requests)

14 files are changed by open PRs #3958, #3959, #3960, #3962 and keep the
fallback until those merge; the law lists them in a shrink-only DEFERRED map:
auth/commander-sso, auth/mfa/send-code, email/send-verification,
poker-brain/decide, poker/checkins, poker/checkins/streak,
poker/engine/tournament, poker/venue-alerts, public/venue/[id], sms/send-otp,
social/pages/games, social/upload-url, venues/[...slug], hub/social-pages/[pageId].

## Out of scope

`scripts/` (14 one-off maintenance scripts), `tmp/` (24) and 15 root-level
one-off scripts still use the fallback. They are not deployed and run by hand
with the operator's environment.

## The law

`__tests__/no-server-code-falls-back-to-the-anon-key.law.test.mjs`
(registered in `_test-guards-exist`): source scan of pages/, src/, lib/, app/,
vendor/commander-shared/src and middleware/instrumentation for every spelling
(either order, getEnv/env.X, multi-line); the resolver never returns the anon
key and prefers the app's own secret key; the createClient override never
builds an anon client; ten real routes run with the server key absent and an
anon key present answer 503 SERVICE_ROLE_KEY_MISSING and never build an anon
client. Pre-fix run against `git archive origin/main`: 13 of 14 cases fail.
