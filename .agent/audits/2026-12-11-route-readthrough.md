# Route Read-Through: The 121 Route Files Checked Only By Pattern (2026-12-11)

Branch `wip/security-route-readthrough-2026-12-11`, from `origin/main` at `7380b9752a5`.
Source reading and local tests only. Nothing here is deployed, and production,
its database and its environment values were not touched or read.

## Which Files, And Why These

The 2026-12-10 lane W2-D (`.agent/audits/2026-12-10-wh-w2d-final-routes.md`) listed
134 route files that earlier lanes had not read. It read 13 of them line by line (F),
read a named part of 11 (P), and checked the other 110 (D) by listing their auth
lines, request inputs, table calls, fetches and redirects. Its own words: "These 110
are still not read line by line." That is the "110 routes only skimmed" leftover.

This pass read all 110 D files and the 11 P files: 121 files, 43,330 lines. The depth
each file had before is in the table (D or P). The 13 files W2-D read at F were not
read again.

## How They Were Read, Stated Plainly

Every file was read top to bottom in a view that removed blank lines, comment-only
lines, lines holding only closing brackets, one-line `console.*` calls and the
one-line `reportApiError` call, stripped indentation and clipped long lines (at 230
characters; at 110 to 170 in the largest files). Text that exists only in a comment
or beyond the clip was not read. Three kinds of content were read less closely and
are named here so nobody takes them for more:

- **Static data tables** in `stream/cmd.js` (lines 26 to 335, the command catalogue),
  `seo/badge.js` (preset and card catalogues), `seo/outreach-generator.js` (URL and
  suggestion lists), `seo/oembed.js` (the 520-line calculator catalogue) and
  `seo/series-calendar.js` (series windows): seen as rows of literals; in `oembed.js`
  and `series-calendar.js` only the rows that carry a quote or an interpolation were
  shown. The handlers and builders of all five were read in full.
- **Share-card markup** in the 17 `og/*` files: everything before the returned
  markup was read in full (inputs, sanitisers, fetches, error paths). Inside the
  markup only lines that carry an interpolation, an image source or a condition were
  read; pure style and tag lines were not. `og/tool-card.js` lines 458 to 684 were
  read only at their `model.*` interpolations.
- **Identical blocks**: eleven `rewards/*` files share one 127-line award block
  (same checksum after stripping comments and indentation). It was read once, in
  `rewards/comment.js`; `rewards/daily-trivia.js` differs by two lines, both read.

Libraries these routes call were read only where a verdict depended on them
(`src/lib/home-games/socialFollowPrivacy.mjs`, `src/lib/rewards/awardGuard.js`,
`src/lib/rewards/socialRewardEligibility.js`, `src/lib/server/callerSupabase.js`,
and parts of `pages/api/social/pages/follow.js` and `games.js`). Not read:
`createChartStudyHandler` (behind `training/chart-study.js`), the legacy poker
engine under `src/lib/poker-engine/`, `src/lib/sharedGameLink*`, `src/lib/og/*`
beyond the host check, the Stripe and Printful helpers under `src/lib/store/`, and
every database function these routes call.

One file in the set, `pages/api/poker/checkins/streak.js`, is changed by open PR
#3913. It was read and found OK; it was not edited.

## Counts

| | |
|---|---|
| Route files read | 121 (110 at D before, 11 at P) |
| Verdict OK | 106 (one carries a note, N1) |
| Files with a finding | 15 (`venues/[...slug].js` joined them when N2 was resolved as a Low) |
| Findings | 11: 4 Medium, 7 Low (N2 became a Low once the schema was read) |
| Fixed in this branch | 11: 4 Medium, 7 Low |
| Left for a decision | no finding; one note (N1) and four points recorded under F9. F6b was decided on 2026-12-11 and is fixed in this branch |

No route in the set lacks authentication where it reads or writes one person's data,
none takes the acting identity from the body or query, none fetches a caller-chosen
address from this server, none redirects to a caller-chosen address, and no cron or
machine route in the set runs without its secret or token.

## Fixed

### F4. Medium: one signed-in request could exhaust the decision engine's memory (`pages/api/poker-brain/decide.js`)

Cause. The route trusted `numPlayers`, `villainStacks`, `holeCards` and `boardCards`
from the body. `numPlayers` drives a loop that builds one opponent object per seat,
and `villainStacks` one per key, with no upper bound; the route had no rate limit
either, and every call runs the full server-side decision engine. Its 500 answer
also carried the internal error text in `detail`.

Fix. `boundDecisionInput` clamps the table to what a poker table is (2 to 10 seats,
6 hole cards, 5 board cards, 9 opponent stacks) before the engine state is built;
the in-memory limiter runs first (120 a minute per caller); `detail` is gone. An
ordinary request is passed through unchanged.

### F6. Medium: a banned or declined player could still become an approved follower of a home game (`pages/api/public/home-games/[slug]/follow.js`)

Cause. `/api/social/pages/follow` refuses a home-game follow when the group is not
active or the host has banned or declined the player (`homeGameFollowContext`).
The public route did not ask: its POST wrote `status: 'approved'` for any signed-in
caller. An approved follow is what `pages/api/social/pages/games.js` checks before
seat and waitlist actions.

Fix. The public route asks the same question and gives the same 403. An ordinary
player still asks to follow in one step; since F6b (below) that request waits for
the host.

### F6b. Decided and fixed: the public Follow route approved a Home Game follow at once (`pages/api/public/home-games/[slug]/follow.js`)

Decision (2026-12-11): the public route behaves like `/api/social/pages/follow`.

Cause. `/api/social/pages/follow` records a Home Game follow as `pending` until a
host approves it in Commander. The public route (the Follow button on
`/hub/home-games/<slug>`) wrote `approved` at once and moved an existing `pending`
or rejected row to `approved`, so any signed-in caller approved themselves.

Fix. POST on a Home Game page (`page_type = 'home_game'` or a page linked to a home
group) now writes `pending`; a `pending` row stays `pending` (the follower cannot
upgrade it); a rejected row becomes a new `pending` request; an `approved` row is
left as it is. Only the host's moderation path in `/api/social/pages/follow`
approves. The count trigger counts approved rows only, so the follower count moves
when the host approves. The host is told a request is waiting ("Wants To Follow",
approve or decline in Commander). GET reports `pending`. Club pages still follow in
one step. The page shows "Requested" while the request waits; tapping it again
withdraws the request (DELETE, as before).

### F7. Medium: one account could switch off any player-reported live game (`pages/api/public/live-games/[id].js`)

Cause. "If multiple people mark as expired/incorrect, deactivate" counted
confirmation rows, not people, so one account sending `expired` twice set
`is_active = false` on any game. The same handler stored `notes`, `seats_open` and
`waitlist_size` as sent, and `notes` is copied onto the public game row, with no
type or length check.

Fix. The switch-off counts distinct reporting accounts. `checkConfirmationFields`
refuses a note that is not text and a count that is not a whole number from 0 to
1000, before any write; a long note is cut to 1000 characters, not refused.

### F8. Low: published live-game fields reached the report function unchecked (`pages/api/public/live-games/index.js`)

`stakes`, `notes` and `game_quality` must now be text; they are cut to 40, 1000 and
40 characters. Non-text is a 400 before the report function is called.

### F1, F2, F3, F5, F10. Low: internal error text in responses

| Finding | File | What was returned |
|---|---|---|
| F1 | `pages/api/poker/checkins.js` | the database error message of the duplicate-check read |
| F2 | `pages/api/poker/engine/tournament.js` | `details: err.message` on two 500 paths |
| F3 | `pages/api/poker/venue-alerts.js` | `err.message` on every 500; it also stored `venue_name`, `game_type` and `alert_via` with no type or length check (now short text only) |
| F5 | `pages/api/public/home-games/[slug]/follow.js`, `vouch.js` | `err.message` on every 500 |
| F10 | `pages/api/og/academy-certificate.js`, `corridor-card.js`, `magazine-card.js`, `series-card.js`, `venue-card.js` | the render error message in the 500 body |

Each now logs the text and answers with the generic message the file already used.

### F9. Medium: a private Home Game answered in full on the public venue route and the live floor route (`pages/api/public/venue/[id].js`, `pages/api/social/pages/games.js`)

Cause. When the id is not a listed room the venue route looks it up in
`social_pages` by id, linked venue and slug and answered with the page's
description, phone, website, `metadata.address`, photos, run schedule, the home
group's table and tournament settings and the live floor. It selected no
`is_public` column and made no home-group privacy check. `GET
/api/social/pages/games` (by `page_id`, `slug` or `game_id`) served the same floor
and each seat row with no check either; the embed and the TV board read the floor
from there, so restricting only the venue route would have left the floor open.

Fix. One rule in `src/lib/home-games/pageReadAccess.mjs`, used by both routes:

- not a Home Game page (club, charity, venue, listed or unlisted): unchanged;
- a public Home Game (group active and not private, page not unlisted, the test
  `homeGameFollowContext` already applies): unchanged;
- a private Home Game: the page owner, the group owner and players approved in
  Commander get everything as before. Anyone else, with or without a session, gets
  the name, the picture and `is_private: true`. Every other key is present with the
  empty value a page with nothing filled in already produces, so no screen needs a
  new case. The floor route answers with an empty floor; a single game answers 404.

Identity comes only from the verified session (`getServerUserWithFallback`); an
absent, invalid or revoked session is treated as no session, never as an error. A
failed group lookup is treated as private. Any Home Game answer is now `private,
no-store`, because the shared cache keys on the address alone and the answer now
depends on who asked; other pages keep their 60 second cache.

What each screen that reads these routes does now:

| Screen | Before | Now |
|---|---|---|
| `src/components/social/ClubPageDashboard.jsx` (owner dashboard: tournaments, live games tab) | no session sent | sends the session; the host sees what they saw |
| `src/components/social/LiveClubFloorPanel.jsx` (floor refresh) | no session sent | sends the session |
| `src/components/social/ClubWaitlistModal.jsx` (floor in the waitlist sheet) | no session sent | sends the session |
| `src/components/social/PublicGameBoard.jsx`, `pages/hub/social-pages/[pageId].js` (floor) | no session sent | send the session |
| `pages/club/[id].js` (first load and live refresh) | no session sent | sends the session; with the reduced answer it shows the name and picture and its existing empty sections |
| `pages/embed/club/[slug].js`, `pages/display/[slug].js` | no session sent | send the session when the browser has one; otherwise the existing empty board for a private Home Game (point 1 under "What F9's fix leaves open") |
| `pages/hub/venues/[id].js`, `pages/hub/commander/venue/[id].js`, `venues/[id].js`, `waitlist/[venueId].js`, `pages/hub/user/[username].js` | no session sent | not changed: they pass a listed room's number, which the room lookup answers before the page fallback is reached; if the fallback is reached the reduced answer has the same keys |

The service worker already refuses to store an answer to a request that carries a
session (`src/lib/pwa/apiCachePolicy.js`), so a signed-in player's fuller answer is
not replayed to the next account on the same phone.

### N2, now a Low and fixed: the review award was paid for an id that is not a room (`pages/api/venues/[...slug].js`)

Source read, as asked (no database access). The only declaration in the tree is
`supabase/migrations/20260403_venue_reviews_checkins.sql`: `venue_id UUID NOT NULL
REFERENCES public.venues(id)`. `scripts/ci/world-hub-schema-manifest.json` lists the
table from migrations only, not from the generated live types, and has no `venues`
table at all (the route's own comment says the same). So on what the source
declares, a room number such as `4242` cannot be stored in that column and an
invented id cannot either: not exploitable as declared. But the route's own tests
and the hub page write room numbers there, so the live column is evidently not what
the migration says, and the source cannot say what it is.

Rather than rest on that, the award no longer depends on it: `/reviews` pays only
when the id is exactly the number of a room in `poker_venues`. A review for anything
else is still saved and answers "Review saved." with 0, as a flagged review already
does. A review of a listed room is paid exactly as before. What remains, by the
route's own stated design: a listed room with no coordinates on file can be checked
in to without proof of presence, bounded by the award function's once-per-room
reference and its daily and monthly caps.

## Needs A Decision

### What F9's fix leaves open

Decided on 2026-12-11 (the coordinator, on Dan's delegation): a private Home Game's
details are not served to a caller with no standing. The fix is under "Fixed"
above. Four things it does not settle:

1. A wall TV or an embedded board with no session. `/display/<slug>` and
   `/embed/club/<slug>` now send the session when the browser has one, so the "Wall
   TV Board" link opened from the host's or an approved player's own browser still
   shows a private Home Game's floor. A TV or a third-party iframe with no session
   shows the board's existing empty state for a private Home Game. No token scheme
   was invented. Nothing in the repo shows a private Home Game depending on a
   signed-out display; if one does, it needs a display link the host can issue and
   revoke. Clubs, charities and public Home Games are unaffected.
2. Standing is Commander approval, not a page follow. The reader with standing is
   the page owner, the group owner, or a player whose `commander_home_members` row
   is `approved` in an active group: the test `homeGameFollowContext` already
   applies. An `approved` row in `social_page_followers` alone is not standing,
   because before F6b's fix the public Follow route wrote one for anyone signed in. A player
   who followed a private Home Game through that button and was never approved in
   Commander now gets the reduced answer.
3. A Home Game page with no group, or with a group that is no longer active, is
   treated as private, as the feed already treats it ("a missing link or group is
   not proof of public visibility"). Its owner still gets everything.
4. `pages/api/public/venue/[id]/posts.js` serves a page's `visibility = 'public'`
   posts with no privacy check. Posts written on a private Home Game are stored as
   `members` and are not served, but a post written while the game was public
   stays `public` after the game turns private. Not changed here.

### N1. Legacy table engine: staff actions without a club

`pages/api/poker/engine/seat.js` (kick, invite, approve, reject) and
`engine/tournament.js` (start, cancel) check the caller's club role only when the
table or tournament has a club. The engine is retired for money (sit-down, add
chips and buy-in approval answer 410), so nobody can be seated through it and there
is nobody to kick. Left as is; removing the routes is the clean end.

## Tests

`__tests__/route-readthrough-2026-12-11.test.mjs`, 30 cases, registered in
`__tests__/_test-guards-exist.test.mjs`. 19 "restricted" cases fail on the tree
before their fix and pass here; the 11 "legitimate" cases show the ordinary request
still works. The real handlers run against the stand-ins in
`__tests__/helpers/api-route-vm.mjs`. F9 adds nine of them: no session, a signed-in
stranger, a pending, declined or banned player, a page follower without Commander
approval and an unlisted Home Game all get the reduced answer on the venue route
and an empty floor on the floor route; the host and an approved player get
everything; a public Home Game and an unlisted club page are unchanged; every
screen listed above sends the session. The listed-room path of the venue route
(`poker_venues`) is not exercised by these cases; that code is not changed.

N2: two cases added to
`__tests__/venue-review-reward-goes-through-the-capped-award-function.test.mjs`
(already registered). The invented-id case fails before the fix.

130 existing test files that mention a touched route were run per file. Without
`node_modules` 93 pass and 37 fail, the same 37 with the same counts before and
after the change. With `node_modules` present the 37 were run again on this branch:
36 pass and one fails, `tests/poker-brain-detect-bridge.test.mjs` ("hardwiredDetect
threshold constant is 18", 62 pass, 1 fail). That case reads files under
`src/lib/poker-brain`, which this branch does not touch; it was not run on the
untouched tree with `node_modules`, so "already failing on main" is an inference
from that, not a measurement. ESLint on the changed files: 0 errors. The Next build
and `_test-guards-exist.test.mjs` itself were not run locally.

After the F9 and N2 changes, the 26 existing test files that mention a file those
changes touch (the two routes, the eight screens, the follow-privacy helper, the
venues router) were run per file with `node_modules` present: all 26 pass. ESLint on
the files changed: 0 errors.

F6b: six cases added to `__tests__/route-readthrough-2026-12-11.test.mjs` (now 35):
a Home Game follow is recorded `pending`; a `pending` row is not self-upgraded; a
rejected row becomes `pending`; GET reports `pending` and an approved follow stays
approved; a public club page still follows in one step; the host is told a request
is waiting. Five of the six fail on the tree before the fix (the club case passes
both ways). The legitimate case that expected an instant `approved` follow was
replaced by the pending case. The stand-in in `__tests__/helpers/api-route-vm.mjs`
gained `.filter(col, 'eq', value)` (JSON text paths such as `data->>follower_id`),
which the host notification's dedup lookup uses.

## Per-File Record

Who may call: anonymous, signed-in, staff, admin, machine. "service/anon fallback"
means the client is built with the service-role key and falls back to the public key
when that is missing. In every such file read here the fallback fails closed: reads
return nothing under row rules, and award and money paths check for the service key
or refuse. "service only" means the route refuses or throws when the key is missing.

| File (under pages/api unless shown) | Before | Who may call | How verified | Database key | Verdict |
|---|---|---|---|---|---|
| app/api/assistant/leaks/audit-worker/route.js | D | machine (sealed audit-job token, purpose kick) | openAuditJobToken | service only | OK |
| og/academy-certificate.js | D | anonymous (share card) | none | no database; verified stats via own-origin fetch helper | FIXED Low F10: the 500 answer carried err.message |
| og/chart/[type].js | D | anonymous | none | none | OK |
| og/club-game.js | D | anonymous (share preview by game id) | none | shared-link reader | OK |
| og/club-hand.js | D | anonymous (share preview by hand token) | none | shared-link reader | OK |
| og/club-invite.js | D | anonymous (invite code) | none | invite resolver; logo through embeddableLogo allow-list | OK |
| og/club-tournament.js | D | anonymous | none | shared-link reader | OK |
| og/compare-card.js | D | anonymous | none | none | OK |
| og/corridor-card.js | D | anonymous | none | none | FIXED Low F10: err.message in the 500 answer |
| og/formula-card.js | D | anonymous | none | none | OK (XML-escaped) |
| og/hand-card.js | D | anonymous | none | none | OK |
| og/magazine-card.js | D | anonymous | none | none | FIXED Low F10: err.message (ASCII-cleaned) in the 500 answer |
| og/passport-card.js | D | anonymous | none | none | OK |
| og/series-card.js | D | anonymous | none | none; logo through embeddableLogo | FIXED Low F10: err.message in the 500 answer |
| og/tool-card.js | D | anonymous | none | none | OK |
| og/tool.js | D | anonymous | none | public venue stats helper | OK |
| og/tournament-card.js | D | anonymous | none | none | OK |
| og/venue-card.js | D | anonymous | none | none; logo through embeddableLogo | FIXED Low F10: err.message in the 500 answer |
| poker-brain/decide.js | D | signed-in | getServerUserWithFallback | no table read in the route | FIXED Medium F4: no limiter and no bound on numPlayers / villainStacks / card arrays (numPlayers drives an allocation loop: one request can exhaust the function's memory); 500 answer carried err.message in `detail` |
| poker/activity.js | P | POST: machine (ADMIN_ROUTE_SECRET); GET page feed: anonymous; GET personal feed: signed-in | authorizedAlert / supabase.auth.getUser | service/anon fallback | OK |
| poker/ai-hand-reader.js | D | signed-in + active VIP | getServerUserWithFallback; durable limiter 6/min 60/day before the vision model | service/anon fallback (profile read fails closed) | OK (imageUrl is handed to the model provider, never fetched by this server) |
| poker/checkins.js | P | POST: signed-in; GET venue feeds: anonymous (user_id redacted); GET user/friends history: signed-in owner or accepted friend | getServerUserWithFallback | service/anon fallback | FIXED Low F1: POST returned the database error text to the caller (line 200) |
| poker/checkins/badges.js | D | signed-in, own only | getServerUserWithFallback | service/anon fallback | OK |
| poker/checkins/heatmap.js | D | venue aggregate: anonymous; per-user: signed-in owner or accepted friend | getServerUserWithFallback | service/anon fallback | OK |
| poker/checkins/stats.js | D | signed-in owner or accepted friend | getServerUserWithFallback | service/anon fallback | OK |
| poker/checkins/streak.js | D | signed-in, own only | getServerUserWithFallback | service/anon fallback | OK (file is changed by open PR #3913; read only) |
| poker/claim-page.js | D | signed-in to claim; claim status public (id, status only) | contributionSession / getServerUserWithFallback | caller client for venue claims; service for other page types | OK |
| poker/engine/emoji-reaction.js | D | signed-in and seated | getServerUserWithFallback | no table read | OK |
| poker/engine/seat.js | D | signed-in (legacy in-process engine) | authenticatePlayer (token) | service/anon fallback | OK with note N1: staff actions (kick/invite/approve/reject) check club role only when the table has a club; money actions are retired (410), so nobody can be seated through this engine |
| poker/engine/table-chat.js | D | signed-in and seated | getServerUserWithFallback | no table read | OK |
| poker/engine/tournament.js | D | signed-in; staff for create/start/cancel | getServerUserWithFallback + club_members role | service/anon fallback | FIXED Low F2: two 500 answers carried err.message in `details` |
| poker/follow-alerts.js | D | signed-in | getServerUserWithFallback | service only (503 if missing) | OK |
| poker/follow.js | P | POST and own-list reads: signed-in; follower count: anonymous | getServerUserWithFallback | service/anon fallback | OK |
| poker/pages.js | D | anonymous directory; own follow flags need the caller's token | getServerUserWithFallback (user_id must equal caller) | service/anon fallback | OK |
| poker/profile-aggregate.js | D | signed-in owner or accepted friend | getServerUserWithFallback | service/anon fallback | OK |
| poker/scraper-metrics.js | D | staff/machine | authorizePokerOpsRead | service/anon fallback | OK |
| poker/tournament-alerts.js | D | signed-in, own preferences | getServerUserWithFallback | service/anon fallback | OK |
| poker/venue-alerts.js | D | signed-in, own alerts | getServerUserWithFallback | service/anon fallback | FIXED Low F3: the catch block answered 500 with err.message (database error text); POST stored venue_name/game_type/alert_via with no type or length check |
| poker/venue-dedup.js | D | anonymous (aggregate identity report) | none | service/anon fallback | OK |
| poker/venue-notes.js | D | read: anonymous (names only for self and friends); write/remove: signed-in | getServerUserWithFallback; durable limiter 3/hour | service only | OK |
| public/home-game/[code].js | P | anonymous (private groups return a stub) | none | service/anon fallback | OK |
| public/home-game/[code]/posts.js | D | anonymous (public groups, public posts only) | none | service only (throws if missing) | OK |
| public/home-games/[slug].js | P | anonymous (private groups return a stub; coordinates jittered) | none | service/anon fallback | OK |
| public/home-games/[slug]/events/[eventId]/request-seat.js | D | signed-in | supabase.auth.getUser(bearer) | caller-token client for the seat RPC; service for lookups and host notice | OK |
| public/home-games/[slug]/follow.js | D | signed-in | supabase.auth.getUser(bearer) | service only (throws if missing) | FIXED Medium F6: POST made any signed-in caller an approved follower, including a player the host banned or declined and a group that is no longer active (the main follow route refuses both); FIXED Low F5: 500 answer carried err.message. FIXED F6b (decided 2026-12-11): a Home Game follow is now pending until the host approves, and a follower cannot upgrade their own pending or rejected row |
| public/home-games/[slug]/vouch.js | D | read: anonymous; vouch: signed-in approved member, not the owner | supabase.auth.getUser(bearer) | service only | FIXED Low F5: 500 answer carried err.message |
| public/home-games/discover.js | P | anonymous (public active groups; coordinates jittered) | none | service/anon fallback | OK |
| public/live-games/[id].js | D | read: anonymous; confirm/update/report-expired: signed-in; end game: its reporter | getServerUserWithFallback | service only (503 if missing) | FIXED Medium F7: "multiple people" switch-off counted rows, not people, so one account could deactivate any reported game by sending expired twice; notes/seats/waitlist were stored (notes also published on the game) with no type or length check |
| public/live-games/index.js | D | read: anonymous; report: signed-in | getServerUserWithFallback | service only | FIXED Low F8: stakes/notes/game_quality reached the report RPC with no type or length check (published fields). Note: the at-the-venue distance check runs only when the client sends coordinates |
| public/live-games/nearby.js | D | anonymous | none | service only | OK |
| public/venue/[id].js | D | anonymous; a private Home Game page answers in full only for its host and approved players | getServerUserWithFallback when a session is sent (optional) | service/anon fallback | FINDING Medium F9, fixed |
| public/venue/[id]/photos.js | D | anonymous | none | service/anon fallback | OK |
| public/venue/[id]/posts.js | D | anonymous (published posts) | none | service/anon fallback | OK (limit is not clamped; PostgREST row cap applies) |
| public/venue/[id]/reviews.js | D | anonymous (published reviews) | none | service/anon fallback | OK |
| rewards/birthday-reward.js | D | signed-in | getUser(bearer) | service role, anon fallback (award refuses without service key; reads fail closed) | OK |
| rewards/claim.js | D | signed-in | supabase.auth.getUser(bearer) | service role (no anon fallback; 500 if missing) | OK |
| rewards/comment.js | D | signed-in | supabase.auth.getUser(bearer) | service/anon fallback (award refuses without the service key) | OK (comment must be the caller's) |
| rewards/daily-login.js | D | signed-in | getUser(bearer) | caller-token client for passport RPC; service for legacy award | OK |
| rewards/daily-trivia.js | D | signed-in | getUser(bearer) | service/anon fallback (award refuses without service) | OK |
| rewards/eggs/evaluate.js | D | signed-in | getServerUserWithFallback | service only | OK |
| rewards/follow.js | D | signed-in | supabase.auth.getUser(bearer) | service/anon fallback (award refuses without the service key) | OK |
| rewards/hendonmob-link.js | D | signed-in | supabase.auth.getUser(bearer) | service/anon fallback (award refuses without the service key) | OK |
| rewards/profile-complete.js | D | signed-in | supabase.auth.getUser(bearer) | service/anon fallback (award refuses without the service key) | OK |
| rewards/profile-pic.js | D | signed-in | supabase.auth.getUser(bearer) | service/anon fallback (award refuses without the service key) | OK |
| rewards/progress.js | D | signed-in | getUser | service/anon fallback; own rows only | OK |
| rewards/reaction.js | D | signed-in | supabase.auth.getUser(bearer) | service/anon fallback (award refuses without the service key) | OK |
| rewards/social-post.js | D | signed-in | supabase.auth.getUser(bearer) | service/anon fallback (award refuses without the service key) | OK (post must be the caller's) |
| rewards/venue-review.js | D | signed-in | supabase.auth.getUser(bearer) | service/anon fallback (award refuses without the service key) | OK (needs an approved review) |
| rewards/video-favorite.js | D | signed-in | supabase.auth.getUser(bearer) | service/anon fallback (award refuses without the service key) | OK |
| rewards/video-watch.js | D | signed-in | supabase.auth.getUser(bearer) | service/anon fallback (award refuses without the service key) | OK (server-timed watch proof) |
| sandbox/_routes/coach-accuracy.js | D | signed-in | getServerUserWithFallback | caller-token client for the reads | OK |
| sandbox/_routes/coach-result.js | D | signed-in (guest gets an unsaved answer) | getServerUserWithFallback; session ownership checked | service only | OK |
| sandbox/_routes/create-share.js | P | list/revoke: signed-in owner; create and view beacon retired (410) | getServerUserWithFallback | service only | OK |
| sandbox/_routes/custom-drill.js | D | anonymous for the generic bank; leak drills signed-in owner of the leak | getServerUserWithFallback | service only | OK |
| sandbox/_routes/leaderboard.js | P | signed-in | getServerUserWithFallback | service only (cross-account weekly aggregate; names only, ids withheld) | OK |
| sandbox/_routes/macro-analysis.js | D | signed-in | getServerUserWithFallback | caller-token client | OK |
| sandbox/_routes/quiz-leaderboard.js | D | signed-in | getServerUserWithFallback | service only (aggregate; other ids anonymised) | OK |
| sandbox/_routes/save-hand.js | D | signed-in | getServerUserWithFallback | service only; owner filter on delete | OK |
| sandbox/_routes/saved-hands.js | D | signed-in | getServerUserWithFallback | caller-token client | OK |
| sandbox/_routes/session-stats.js | D | signed-in | getServerUserWithFallback | caller-token client | OK |
| sandbox/_routes/sessions.js | D | signed-in | getServerUserWithFallback | caller-token client | OK |
| sandbox/_routes/social-export.js | D | signed-in | getServerUserWithFallback | service only (posting restrictions are a database trigger on social_posts) | OK |
| seo/badge.js | D | anonymous (SVG badge / card from query text) | none | public venue stats helper | OK (all query text XML-escaped and length-clipped; static preset tables seen only as key/value rows) |
| seo/oembed.js | D | anonymous | none | no database | OK (logic read; url must be on smarter.poker; HTML attributes escaped; the 520-line calculator catalog seen only where a row carried a quote or interpolation) |
| seo/outreach-generator.js | D | anonymous | none | reads public venue stats helper | OK (JSON only; IndexNow key is public by protocol) |
| seo/referral-stats.js | D | anonymous (public counters; CORS *) | none | no database (in-process counters with bounded maps) | OK (anyone can bump the public counters; they are labelled unverified) |
| seo/research-chart.js | D | anonymous | none | no database | OK (SVG text escaped) |
| seo/series-calendar.js | D | anonymous (ICS feed) | none | no database | OK (logic read; static window tables seen only at their keys) |
| sms/verify-otp.js | D | signed-in | supabase.auth.getUser(bearer); body userId ignored; durable lock on code checks; current-factor proof to change a number | service/anon fallback | OK |
| store/cancel-vip.js | D | signed-in | getServerUserWithFallback | service only (throws if missing) | OK (Stripe sub ownership cross-checked) |
| store/create-checkout-session.js | D | signed-in + verified email | getServerUserWithFallback | service only | OK (all 3,519 lines; redirect URLs same-origin only; prices from server catalog) |
| store/diamond-transactions.js | D | signed-in | getServerUserWithFallback | service/anon fallback; own rows | OK |
| store/fulfillment-operations.js | D | admin, with the second factor on PATCH | getServerUserWithFallback + profiles.is_admin + requireOperatorWriteSecondFactor | service only | OK; note GET queue (shipping addresses) needs admin but no second factor (operator-console convention: writes only) |
| store/merch-catalog.js | D | anonymous (public catalog) | none needed | service/anon fallback (public RLS) | OK |
| store/merch-order.js | D | signed-in | getServerUserWithFallback | service/anon fallback; own rows | OK |
| store/order-ledger.js | D | signed-in | getServerUserWithFallback | service only | OK (owner column filter + post-filter; cursor validated) |
| store/purchase-vip-with-diamonds.js | D | signed-in + verified email | getServerUserWithFallback | service only | OK |
| store/purchase-with-diamonds.js | D | signed-in + verified email | getServerUserWithFallback | service only | OK |
| store/switch-vip-plan.js | D | signed-in | getServerUserWithFallback | service only | OK |
| store/vip-membership-status.js | D | signed-in | getServerUserWithFallback | service only | OK |
| store/webhooks/stripe.js | D | machine (Stripe) | stripe.webhooks.constructEvent signature over raw body + mode check + event claim | service only | OK (all 2,164 lines read) |
| stream/cmd.js | D | anonymous (public chat-bot text API, CORS *) | none | no database in the route (telemetry via seo/referral-stats) | OK |
| training/academy/telemetry.js | D | anonymous (event sink; allow-listed event types, 2KB cap, PII keys refused) | none | service only (drops the row if missing) | OK |
| training/chart-study.js | D | signed-in (decided in the shared handler) | getServerUserWithFallback passed to createChartStudyHandler | service only (null -> handler refuses) | OK for the 42-line route file; src/lib createChartStudyHandler NOT read |
| trivia/achievements.js | D | signed-in | getServerUserWithFallback | service only (503 if missing) | OK |
| trivia/challenges.js | D | signed-in (GET by code: anonymous, invite link) | getServerUserWithFallback | service only | OK |
| trivia/championship.js | D | anonymous (viewer optional) | optional getServerUserWithFallback | service only | OK |
| trivia/club-nights.js | D | signed-in | getServerUserWithFallback | service only; RPCs take token user id | OK |
| trivia/nightly-calendar.ics.js | D | anonymous | none (static calendar) | no database | OK |
| trivia/og-result-card.js | P | anonymous (share card by unguessable record id) | none by design | service only | OK (SVG text escaped, CSP default-src none) |
| trivia/pvp/ratings.js | D | anonymous (viewer optional) | optional | service only | OK (public leaderboard: user id, display name, elo) |
| trivia/pvp/rivalries.js | D | signed-in | getServerUserWithFallback | service only | OK |
| trivia/render-gto-panel.js | P | signed-in or ADMIN_ROUTE_SECRET (timing-safe) | getServerUserWithFallback; durable limiter 20/min 200/day before the image model | service only | OK |
| trivia/report-question.js | D | signed-in | getServerUserWithFallback | service only | OK |
| trivia/session-answer.js | D | signed-in | getServerUserWithFallback; session.user_id === caller | service | OK |
| trivia/session-review.js | P | signed-in | same; RPC re-checks owner | service only | OK |
| trivia/session-start.js | D | signed-in | getServerUserWithFallback; match/session ownership checked | service | OK |
| trivia/session-submit.js | D | signed-in | getServerUserWithFallback; session.user_id === caller; server grades | service | OK |
| trivia/study-misses.js | D | signed-in | same; RPC re-checks owner | service only | OK |
| trivia/tournament-lifecycle.js | D | machine/admin secret (handler retired: 410 after requireAdminSecret) | requireAdminSecret | service only (exported helpers) | OK |
| venues/[...slug].js | D | signed-in (every sub-route) | getServerUserWithFallback in the Hono middleware | service/anon fallback; reviews need the service key | FINDING Low (was note N2), fixed: the review award is paid only for a listed room |
