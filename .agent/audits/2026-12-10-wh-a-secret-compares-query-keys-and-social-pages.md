# Secret Compares, Query Keys, Social Pages And Committed Credentials (lane WH-A), 2026-12-10

Branch `wip/security-wh-a-secrets-and-pages-2026-12-10`, from origin/main 7a16bb00.
Sources: the "Left" lists of `2026-12-09-w5h-remaining-hub-findings.md` and
`2026-12-08-admin-second-factor-and-internal-routes.md` (F6.9, F1.10, F1.7), plus a
credential sweep of the tree. Nothing here is deployed or live-verified; every result is
from local tests that execute the real handlers.

## 1. Shared secrets compared inline (F6.9, F1.10)

Cause. Each call site wrote its own compare: `auth !== \`Bearer ${secret}\``,
`req.headers['x-admin-secret'] === envSecret`, `validSecrets.includes(token)`. An equality
operator answers sooner the earlier a guess goes wrong.

Fix. `src/lib/operationalAlerts.mjs` gains `secretMatches(supplied, expected)` beside
`authorizedAlert` (same `timingSafeEqual`, for a value that is not a named header: a body
field or a header already in a variable). Every remaining inline compare in the server tree
now goes through one of the two. An unset or empty secret refuses in both.

Files moved: `pages/api/news/` x13 (the CRON_SECRET bearer and the `x-admin-key`
compare in each), `notifications/late-reg-cron.js`, `game-threshold-cron.js`, `send.js`,
`internal/cron-auth-probe.js`, `login-bridge-probe.js`, `kyc/webhook.js`,
`admin/sms-diagnostics.js`, `auth-health-data.js`, `daily-content.js`, `pnm-search-gaps.js`,
`video-editorial.js`, `video-operations.js`, `video-sources.js`,
`club-arena/auto-close-tables.js`, `settle-period.js`, `settlement-history.js`,
`union-invoice.js`, `messenger/dispatch-scheduled.js`, `email/send-welcome.js`,
`poker/activity.js`, `poker/results.js`, `social/auto-post.js`,
`store/webhooks/stripe-ensure.js`, `video/analyze.js`, `video/tag.js`,
`seo/submit-indexing.js`, `pages/admin/auth-health.js`, `pages/admin/signup-health.js`
(getServerSideProps), `src/lib/clawbot.js`, `src/lib/auth-middleware.js`,
`src/guards/MasteryGate.ts` (HMAC signature).

The review's "ten files under pages/api/cron" were already moved by W3H and H2: confirmed,
and the existing law in `shared-secrets-are-header-only-and-constant-time.test.mjs` holds.
Only two stale comments there still advertised `?secret=` (`vip-lapse.js`, `vip-stipend.js`);
corrected.

Behaviour notes.
- The helper ignores surrounding whitespace on both sides, as the cron routes already do.
  `internal/cron-auth-probe.js` therefore now answers a dispatcher whose secret is right
  when the server copy carries stray whitespace, and reports `secretMalformed: true`.
  Before, that case answered 401, so the dispatcher's "production's own CRON_SECRET has
  surrounding whitespace" branch could never fire.
- `seo/submit-indexing.js` let development and preview call with no secret. The comment
  said "with dry_run"; the code did not require it, so a preview deployment accepted an
  anonymous `URL_DELETED` for any smarter.poker URL. A caller who proved nothing is now
  forced to a dry run.

Callers. No request shape changed: the same headers and bearer are accepted. Open Claw
(`scripts/openclaw-cron-dispatcher.py`), `vercel.json` crons and the workflows send
`Authorization: Bearer` or the named header, unchanged.

Tests. `__tests__/shared-secret-compares-go-through-the-constant-time-helper.test.mjs`
(27): real handlers for six routes, plus a source law over `pages/api`, `pages/admin`,
`src/lib`, `src/utils`, `src/guards`, `app`, `lib`, `middleware.ts`. Before: 9 fail on an
export of HEAD. Five existing tests gained a stub for the new import or the new text
(`business-hub-guide-activity`, `login-bridge-probe-relay`, `messenger-club-welcome`,
`notifications-send-operational-persistence`, `video-reel-candidate-phase5`).

## 2. Secrets in the query string

Confirmed already closed on main by W3H (#3801): `venue-scraper/trigger.js` reads only
`x-venue-scraper-key`; `poker/gen-lobby-img.js` and `gen-lobby-bg.js` read only
`x-lobby-image-key`; `src/utils/cron-auth.js` is header only. Callers traced again:
`.github/workflows/venue-scraper.yml` and `scripts/venue_scraper_scrapling.py` send the
header; the lobby image routes have no caller in this repository, in Club Arena, Commander
or the workers repository, and `LOBBY_IMAGE_GEN_KEY` is not in
`scripts/ci/vercel-env-baseline.json`, so those two routes answer 503 today. A search of
every server file for a secret read from `req.query` or `searchParams` found none
(`news/subscribe` and `og/club-hand` read per-item tokens, not shared secrets). No change.

## 3. GET /api/social/pages reported follows for any account

Cause. `is_following` and `followed_only` were computed for `?user_id=<any account id>`,
with no sign-in. Anyone could ask whether an account follows a page, or list every page it
follows.

Fix (`pages/api/social/pages/index.js`). The query value is no longer read. The follower
is the verified bearer token (`optionalAuth`), the same viewer the owner view already uses.
`followed_only=true` with no verified viewer answers an empty list.

Callers updated to send their token and stop sending `user_id`:
`pages/hub/social-pages/index.js` (list, trending, suggested),
`pages/hub/social-pages/[pageId].js` (page read, suggested sidebar),
`pages/hub/social-pages/[pageId]/manage.js`, `src/components/social/ClubPagesView.jsx`.

## 4. A page that is not public was readable by id, slug or venue number

Cause. The list filtered `is_public`; the single-page branches (`?id=`, `?slug=`,
`?linked_venue_id=`) did not, and returned the whole row.

Fix. A page with `is_public = false` answers 404 "Page not found", exactly like a missing
page, unless the verified viewer is one of the people who already reach it through their
own identity list: its owner, an active member of the club it is linked to
(`club_members`), or the staff of the venue it is linked to (`venue_managers`,
`commander_staff`). A refused read does not increment the view count.

The linked-venue lookup is the one place where a stranger still learns something: it
answers `{ id, is_public: false, restricted: true, viewer_is_owner: false }` for a page it
withholds. Reason: the Commander application (another repository,
its `vendor/commander-shared/.../CommanderLayout.jsx:501`; the vendored copy here is line 280) asks this without a token to decide
whether to offer "create your club page", and a venue with an unlisted page must keep
getting a yes. That caller could not be updated from here; it keeps working and reads only
`id`.

Callers updated: `src/contexts/ActiveIdentityContext.jsx` (the stale-identity check now
sends the token, because a 404 there drops the identity; `restricted` rows are not treated
as pages), `pages/hub/social-media/index.js` (the venue lookup and `?viewPage=` send the
token), `pages/hub/venues/[id].js` and `pages/hub/commander/venues/[id].js` (no link to a
withheld page).

Test. `__tests__/social-pages-viewer-comes-from-the-token.test.mjs` (11). Before: 7 fail
with `ROUTE_SOURCE_REF=HEAD` (the five restricted cases, and the two legitimate cases that
now rely on the token instead of the query).

What a player notices. A tab opened before the deploy still sends `user_id` and no token
on a few reads: Follow buttons there read "Follow" until the page is reloaded, and an
owner acting as a non-public page in such a tab is switched back to their personal
identity until reload. Nothing else changes for public pages.

## 5. Credentials in the tree

`scripts/test_proxy_credentials.py:17-18` is not a credential: the two constants hold the
environment variable NAMES (`GEONODE_PROXY_USERNAME`, `GEONODE_PROXY_PASSWORD`), and the
file is the test that proves the helpers require them. Checked without printing. No change;
pinned.

The sweep (provider key shapes, JWTs decoded for role, URL credentials, assignments,
environment fallbacks, entropy near credential words) found these. Values were never
printed; locations only.

| Location (before) | What | Change |
|---|---|---|
| `scripts/yt-transcode-worker/cookies.txt` (whole file) | A signed-in Google and YouTube session cookie jar | Removed from the tree and ignored. The local refresh helpers still write it there; the deploy payload never included it; the worker does not pass `--cookies` |
| `update_vercel_tokens.py:3` | Provider API token | Required `VERCEL_TOKEN` environment read |
| `scratch-create-support.js:5` | Password for the support account | Required `SUPPORT_ACCOUNT_PASSWORD` environment read |
| `.agent/handoffs/2026-05-01-yt-pipeline-push-and-secrets.md:85` | Hetzner API token in a curl example | `$HETZNER_API_TOKEN` |
| `.agent/handoffs/2026-05-04-yt-cookie-refresh-and-requeue.md:54` | The same token | Required environment read |
| `src/guards/MasteryGate.ts:92` | Signing key fallback string | No fallback; unset refuses to construct. No code imports this module |

ROTATION IS STILL REQUIRED. Removing text from the tree does not remove it from history:
the Google session, the Vercel token, the Hetzner token and the support password must be
treated as disclosed and rotated (sign the Google account out of all sessions; revoke and
re-mint the two tokens; change the support password). Not done here: no provider access
was authorized.

Test. `__tests__/no-credential-literals-in-the-tree.law.test.mjs` (7; 5 fail before).

Left as found, with reason:
- `pages/api/messenger/gif-search.js:30`: a GIPHY key as the fallback for `GIPHY_API_KEY`.
  The comment calls it GIPHY's public beta key. `GIPHY_API_KEY` is not in the Vercel
  baseline, so removing the fallback would turn GIF search off.
- `src/components/club-arena/ClubArenaMessenger.jsx:1332`: a Google Maps key inside a
  client-side static map URL. A browser key is public by construction; whether
  `NEXT_PUBLIC_GOOGLE_MAPS_KEY` has Static Maps enabled was not checked.
- `archive/legacy-club-tournaments/orb3_mtt_concurrency.js:53,67` and
  `tests/orb4-setup-debug.js:8`: a fixed password for throwaway accounts those scripts
  create with random addresses.
- `tmp/verify_hardcoded.cjs:5` and `vendor/commander-shared/src/lib/authUtils.js:25`: the
  public anon or publishable key (role decoded as `anon`).

## 6. F1.7 leftovers

- `app/api/test/route.ts`: an anonymous pilot route answering a fixed object. No caller.
  Removed.
- `public/logo-audit.html` (355 KB) and `public/images/test-align.html`: internal working
  files served publicly; no reference. The first lists 608 venue logo URLs from the public
  bucket and nothing private. Removed.
- Demo pages (`pages/demo/outro.js`, `hub/god-mode-demo.js`, `hub/training/scenario-demo.js`,
  `poker-room-demo.js`, `premium-table-demo.js`, `training-table-demo.js`): static
  interface demos. None calls an API, reads the database or holds a key; all but
  `scenario-demo` are `noindex`, and `scenario-demo` is linked from the features page and
  the sitemap on purpose. They expose nothing. Left in place.
- `pages/api/push/test.js` verifies the session and requires an admin role to target
  another account; the other `test-*` API files are 410 tombstones. No change.

## Also changed

`.agent/audits/2026-08-31-training-phase-2-inventory.json` is generated
(`node scripts/training-surface-inventory.mjs --write`); it records line numbers in files
this change edited.

## Not run, not verified

- No production build and no full suite (shared container). Hosted CI runs both.
- `scripts/ci/test-reviewed-baseline-caller-access.py` and
  `test-reviewed-legacy-table-access.py` need a local PostgreSQL (`PG_BIN`); not available.
- No browser check of the social pages or the identity switcher.
- `__tests__/promo-campaigns.test.mjs` case 13 fails the same way on an untouched export of
  HEAD; not caused here.
- No database read was needed: every table and column the new check reads
  (`club_members`, `venue_managers`, `commander_staff`, `social_pages.linked_*`) is already
  read by this same route.

## Left

- Rotation of the four disclosed credentials above.
- `src/lib/clawbot.js` `verifyCronAuth` still returns true when `NODE_ENV` is
  `development`. Nothing imports it.
- `seo/submit-indexing.js` still accepts the service-role key as a bearer.
- The vendored Commander layout reads the linked-venue lookup without a token (see 4).

## Merge With Main 524e778e (2026-12-10)

Lanes D1 (#3830), D2 (#3832) and D3 (#3833) merged while this lane ran and fixed some of
the same lines. Main's version was taken for every conflicted file: `admin/auth-health-data.js`,
`daily-content.js`, `pnm-search-gaps.js`, `sms-diagnostics.js`, `video-editorial.js`,
`video-operations.js`, `video-sources.js`, `email/send-welcome.js`,
`internal/cron-auth-probe.js`, `login-bridge-probe.js`, `kyc/webhook.js`,
`seo/submit-indexing.js`, and the three tests that pin them. So, superseding sections 1
and Left above: `seo/submit-indexing.js` follows D2 (secret required on every deployment,
service-role key refused, no forced dry run from this lane), and `cron-auth-probe.js`
follows D1 (`validateCronAuth`, which does not trim, so the whitespace note in section 1
does not apply). This lane's own cases for those two routes were removed from its tests;
the source law still passes over the merged tree.

Added for the Commander lane: `pages/hub/commander/squads/[id].js` `fetchSquad` sends the
session bearer token when one exists, so the Commander squad route can return
`invite_code` only to a verified leader or member. Signed out still loads.

## After The First Required Check Run (2026-12-10)

`pages/api/video/analyze.js` is back to main's version whole: lane WH-D4 owns that file's
cron compare and its test loader, so this lane's edit there is dropped and the compare in
that one file is still inline until D4 lands. The source law skips that file by name with
a note to remove the entry. The three new test files are imported by
`__tests__/_test-guards-exist.test.mjs`, so required checks run them.

## Merge With Main e51cd988 And Page Post Media (2026-12-10)

Lane WH-D4 (#3839) merged. Main's version was taken for `poker/results.js`,
`store/webhooks/stripe-ensure.js`, `video/tag.js` and `video/analyze.js`; this lane's
edits to those four are dropped. The source law no longer skips `video/analyze.js` and
passes over the merged tree unchanged.

Page post deletion removed other accounts' media (found by WH-D4, same defect it closed in
`/api/posts/delete`). Cause: `DELETE /api/social/pages/posts` removed, as the service
role, every `social-media` object the post's `media_urls` named, and `media_urls` is
whatever was sent when the post was written. Fix: only objects in the post author's own
folder (`<folder>/<account id>/<file>`, the same `isOwnedStoragePath` rule as
`pages/api/posts/delete.js`) are removed. A page owner removing a member's post removes
that member's objects only. Callers: the page UI calls DELETE with `?id=`; unchanged.

`pages/api/social/create-post.js` stored `media_urls` exactly as sent. It now refuses
anything that is not a list of non-empty strings of at most 2048 characters. Decision:
whose object an address names is NOT checked at creation, because a shared post carries
its original author's media (`SharePostModal.jsx`); refusing those would break sharing.
The exposure was the removal on delete, which both delete routes now bound to the author's
folder. Other storage removals in `pages/api` and `src/lib` were read: none takes its
paths from `media_urls`.

Test: `__tests__/deleting-a-page-post-removes-only-the-authors-own-media.test.mjs` (7;
4 fail on main e51cd988 with `ROUTE_SOURCE_REF`).

Left: `PUT /api/social/pages/posts` and the page post create branch still store
`media_urls` as sent (no removal follows from that now).
