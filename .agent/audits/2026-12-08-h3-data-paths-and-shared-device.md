# Security fix wave H3: data paths and the shared-device case (2026-12-08)

Branch `security/h3-data-paths-and-shared-device-2026-12-08`. Findings are from the private
review of 2026-12-08 (lanes 1, 4 and 6). Nothing here was pushed, merged or installed by
this lane; "verified" below means a test executed in this worktree, not a live check.

## 1. Proxy account in tracked source (lane 1, Urgent)

- Cause: `scripts/proxy-browser.py` and `scripts/create-bravo-account.py` carried the
  residential proxy account's username and password as literals.
- Fix: both read `GEONODE_PROXY_USERNAME` and `GEONODE_PROXY_PASSWORD`, exit with a clear
  message when either is unset, and never print them.
- Verified: `python3 -m py_compile` on both; running with the variables unset exits with the
  message; `git grep -F` for the old password and username finds no tracked file.
- Left: the value is in Git history and must be rotated at the vendor. No workflow, package
  script or other script runs either file (grep of `.github`, `scripts`, `package.json`), so
  no CI secret is needed; whoever runs them by hand sets the two variables.
- Shape scan of `scripts/` for other literals: four e2e fixtures share a synthetic account
  password (`scripts/cashier_e2e_cashouts.js:15`, `cashier_e2e_idempotency.js:16`,
  `cashier_e2e_settlement.js:15`, `cashier_e2e_transfers.js:17`, first six characters
  `TestPa`); two third-party public page tokens in `scripts/scrape_tour_native.py:180`
  (`5650ce`) and `:191` (`blteec`). Nothing platform-privileged.

## 2. Retired chip routes still ran (F4.5, F4.6)

- Cause: `POST /api/club-arena/transfer-chips` moved chips between any two active members as
  the service role, outside the cashier's role and downline rules. `table-chips` "unlock"
  never read the retired database function's answer, wrote a `table_unlock` history row with
  a caller-chosen amount and answered success.
- Callers traced: none in the Club Arena client or engine, the Hub pages and components, or
  Commander. Only tests, scripts and documents name the paths.
- Fix: both are 410 tombstones with no database client.
- Verified: `__tests__/club-arena-retired-chip-routes.test.mjs` (7 cases). On origin/main the
  transfer answers 200 and calls `fn_transfer_chips`, and unlock answers 200 and writes the row.
- Left: `public.fn_transfer_chips` is still live in the database (the Club Arena repository
  owns that migration). `clawback-chips`, `distribute-promo`, `rakeback`, `leave-club`,
  `settle-period`, `union-wallet` and `mint-chips` are the same family and were not in this
  lane's files.

## 3. Cash-out history scope (F4.4)

- Cause: the route narrowed its answer for four named roles and gave every other value the
  whole club (role `member`, a missing role, a kept row of someone who left). It reads as the
  service role, so the row policy `cashout_read_scoped` never ran.
- Fix: allowlist. Whole club only for an active owner, co-owner or admin; an active agent rank
  sees the requests it handles and its own; everyone else sees their own; a failed membership
  read returns nothing.
- Verified: `__tests__/club-arena-cashout-history-scope.test.mjs` (16 cases, 11 fail on
  origin/main). No client calls this route (Club Arena reads the table under its row policy).

## 4. Social page updates (F6.3)

- Cause: `PUT /api/social/pages` spread the request body into the row as the service role.
  The owner could set `is_verified`, `follower_count`, `page_type` and `linked_*`. The venue
  sync at the end of the handler then wrote the page's name, phone and address onto the
  linked venue's own listing. `POST` accepted `linked_venue_id` from anyone.
- Fix: a fixed list of owner-editable columns; link and trust keys inside `metadata` keep
  their stored values; a venue link at creation, and the venue sync on update, need a caller
  who manages the venue (an active `venue_managers` grant, or an active Commander owner,
  manager or admin of it).
- Callers traced: the page editor (`manage.js`), `ClubPageDashboard.jsx` (four saves), the
  two image uploads in `[pageId].js`, and the create flows. Every field they send is on the
  list. The Commander create flow sends the venue id of the signed-in staff member.
- Verified: `__tests__/social-pages-owner-editable-columns.test.mjs` (9 cases).
- Behaviour change: a page owner who is not a manager of the linked venue no longer
  overwrites the venue listing when they edit the page, and Commander staff who are not
  owner, manager or admin get 403 when creating a venue-linked page.
- Left: existing rows should be audited (`is_verified` with no verification record, links
  whose venue or club the owner does not manage). No database trigger guards these columns.

## 5. Link preview (F6.6)

- Cause: the anonymous route judged the URL on the text of its host, never resolved DNS, did
  not know IPv6 or IPv4-mapped spellings, let `fetch` follow redirects and read the whole body.
- Fix: `src/lib/security/linkPreviewFetch.mjs`. http or https, no credentials, default ports;
  the host is resolved and every answer judged (the existing `assertFetchableUrl`); every
  redirect hop is re-checked, three requests at most; one deadline; 1 MB body cap; HTML only.
  A refusal is 403, never CDN-cached, and is not handed to the third-party scraper.
- Sign-in was not added: `ArticleCard` renders previews for readers of the public feed and
  the answer is CDN-cached, so the route has anonymous callers.
- Verified: `__tests__/link-preview-refuses-internal-addresses.test.mjs` (25 cases, 22 fail on
  origin/main; the literal `127.0.0.1`, `169.254.169.254` and `[::1]` cases were already
  refused there and fail only on the new no-store requirement).
- Left: `pages/api/messenger/link-preview.js` has the same text-only check per hop and is not
  in this lane's files. The DNS rebinding window between lookup and connect remains, as in
  `fetchableUrl.js`.

## 6. Internal rate-limit bypass token (F6.2)

- Cause: a request with `User-Agent: sp-ssr` and a header equal to the first 32 characters of
  the service-role key, base64 encoded, skipped every in-memory rate limit. Series pages sent
  that header to a host that could come from request headers through an allowlist that
  accepted `<anything>-smarter-poker.vercel.app` and `localhost`.
- Fix: the token is `HMAC-SHA256(key, "sp-internal-ssr:v1")` in hex, where the key is
  `INTERNAL_SSR_TOKEN` when set and `CRON_SECRET` otherwise. Nothing is derived from the
  service-role key. It is compared in constant time and sent only to this app's own fixed
  origins (`https://smarter.poker`, `www`, `SITE_ORIGIN`, the deployment's own `VERCEL_URL`).
  The host allowlist drops the registrable pattern and, in production, localhost.
- No new environment variable is required: `CRON_SECRET` already exists. With neither set, or
  on a runtime older than Node 20.16 (no `process.getBuiltinModule`), there is no bypass and
  server-rendered series pages are rate limited like any caller.
- Verified: `__tests__/internal-ssr-token-is-not-the-service-key.test.mjs` (11 cases).
- Left: rotate the service-role key once, since part of it travelled in headers. A preview
  deployment reached through a branch alias other than `VERCEL_URL` or `VERCEL_BRANCH_URL`
  renders series pages by calling production. `src/lib/cors.js` still allows the same
  registrable pattern with credentials.

## 7. Geeves (F6.4)

- Cause: an answer generated after reading caller-supplied history was stored in the cache
  shared by all users under the question alone; any conversation id could be written to.
- Fix (`ask.js`, `chat.js`): only an answer that depends on nothing but the question is
  cached or logged for the knowledge base; a conversation is written only when it is the
  caller's (403 otherwise, 503 when it cannot be read); an owned conversation's context is
  its stored messages; question and history sizes are capped; the matched question's text
  is no longer returned as `similarTo`.
- Verified: `__tests__/geeves-shared-cache-and-conversation-ownership.test.mjs` (15 cases).
- Behaviour change: follow-up questions are no longer cached, so more of them reach the model.
- Left: rows already in `geeves_knowledge_cache` may hold answers shaped by history; nothing
  records which. A question whose own text carries an instruction can still shape its own
  cache row, which the similar-question match (threshold 0.5) can serve for a nearby question.

## 8. Shared device (F6.5)

- Cause: the service worker stored API answers by URL whatever account asked; sign-out left
  the assistant thread, recent Diamond recipients and the persisted request cache in storage;
  only one sign-out path cleared anything.
- Fix:
  - `next.config.js` and `src/lib/pwa/apiCachePolicy.js`: an API answer is cached only for a
    same-origin GET with no Authorization header whose path is on an explicit list, checked
    again before storing. Every other `/api/` request is NetworkOnly.
  - Public, cacheable endpoints: `/api/poker/daily-tournaments`, `/api/training/leaderboard`
    (anonymous only), `/api/public/home-games/discover`, `/api/public/home-games/<slug>`,
    `/api/public/home-game/<code>` and `/posts`, `/api/public/live-games/nearby`,
    `/api/public/venue/<id>` and its `photos`, `posts`, `reviews`, `/api/poker/venues`,
    `/api/poker/series`, `series-calendar`, `tours`, `live-tables`, and the venue directory
    snapshot file.
  - Cache names are `public-api-v2`, `venues-api-v2`, `pnm-offline-catalog-v2`.
    `worker/index.js` deletes the old ones on activation (worker version `sp-push-v6-...`).
  - `src/lib/accountState.mjs`, after Club Arena's `clearUserCaches`: one function clears
    account state. It runs from the auth listener (every sign-out path, another tab, an
    account switch) and from `clearAuth(true)`, and a boot-time owner stamp settles a
    sign-out that happened while the tab was closed. What a player wrote in this browser
    (assistant thread, notes, journals, drafts) is parked under the owner's id and restored
    to the same account; copies of server data are removed; API caches, the `sp_cache`
    database and realtime channels are cleared.
  - The persisted request cache is stamped with its owner, discarded on mismatch and stops
    writing once the account changes.
  - `accountState.mjs` is loaded lazily by the request-cache provider on every page and
    publishes itself on `globalThis.__spAccountState`; nothing imports it statically, because
    `pages/_app.js` has a 100-module static budget and several tests list `authUtils.js`'s
    imports. The Training inventory manifest was regenerated for the new dependency file.
- Verified: `__tests__/shared-device-account-state.test.mjs` (16 cases). Not verified: a real
  browser or installed app. No build was run in this lane.
- Trade-offs: parked data stays in the browser's storage under the owner's id, so it is hidden
  from the next account in the app but not from someone with the browser's developer tools.
  On the first sign-in after this ships, data already in storage is treated as that
  account's (the alternative hid every returning player's notes). The remembered sign-in
  email and device preferences are kept. A service worker change reaches an installed app
  on its next update; the sign-out clearing works at once.

## 9. Smaller items (F6.7, F6.9)

- Fixed in this lane's files: durable per-account ceilings on paid model calls in Geeves
  ask, chat and analyze-screenshot; a type and size limit on the screenshot input;
  `error.message` no longer returned by `geeves/analyze-screenshot`, `geeves/rate` and
  `social/pages/reviews`; ids validated before they are written into social page filter text.
- Not in this lane's files: the CORS allowlist (`src/lib/cors.js`); secrets compared with
  `===` or accepted in query strings (`src/utils/cron-auth.js`, `venue-scraper/trigger.js`,
  `middleware.ts`, `kyc/webhook.js`, two cron routes); the KYC stub webhook; raw filter text
  in `ai/series`, `ai/venues`, `video-library/catalog`; `notifications/prompt-status`; the
  service-role fallback to the anon key; the report-only CSP; four-hour LiveKit tokens; the
  root scratch scripts; durable limits on avatar generation, translate, live-help, MCP;
  `social/upload-url` size and folder binding; `live/preview-token`.

## 10. `/Portfolio` rewrite (F1.6): recorded, not changed

- What it is: `vercel.json` rewrites `/Portfolio` and `/Portfolio/:path*` to
  `https://daniel-bekavac-portfolio.vercel.app/Portfolio...`, and `/portfolio` to it.
- Owner from Git history: not determinable here. This clone is shallow (59 commits) and the
  lines are already present at its oldest commit, `07b1738e` (2026-12-06), whose message is
  about Trivia. The project name suggests the owner's personal portfolio.
- Risk: content from a project outside these repositories is served on the `smarter.poker`
  origin, where the session lives in `localStorage` and the root service worker has scope
  `/`. Anything that project ships, or anyone who can deploy to it, can read and use a
  visiting player's session. The Hub's enforced CSP does not restrict scripts.
- Decision for the owner: serve it from its own hostname and replace the rewrite with a
  redirect, or accept the risk knowingly.

## New finding, not fixed

- `GET /api/social/pages?owner_id=<id>` (`pages/api/social/pages/index.js`, the
  `if (!owner_id) query = query.eq('is_public', true)` line and the `include_memberships`
  branch): with no sign-in, anyone who supplies a user id is returned that user's non-public
  pages, and with `include_memberships=true` the pages of the clubs that user belongs to.
  The fix needs the callers to send their token (`ActiveIdentityContext.jsx`,
  `pages/hub/commander/profile/index.js`, `pages/hub/user/[username].js` do not today).

## Hardening method used (for the next agent)

After each fix: trace every caller; run the real handler against an in-memory database
(`__tests__/helpers/route-harness.mjs`); show the restricted case failing on the old code
with `ROUTE_SOURCE_REF=origin/main`; then ask how it broke (a default that allowed, a body
spread into a row, a check on text instead of on what the text resolves to, a cache keyed
on less than the answer depended on) and pin that cause, not the symptom.
