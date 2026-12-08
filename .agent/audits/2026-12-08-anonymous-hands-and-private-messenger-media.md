# 2026-12-08: anonymous hands reach players aliased; messenger attachments are signed

Security review follow-ups F4.3 (World Hub half) and F5.10 (World Hub half).
Branch `security/w4h-hand-view-and-signed-media-2026-12-08`.

## 1. Stored hands from anonymous tables (F4.3)

### Cause

At a table created with `tables.is_anonymous`, the live engine shows every
seat as "Player <seat>" and every other seat's id as an alias. The stored
`hand_history` row keeps every real account id (players[].userId and the same
ids in actions, winners, showdown, pots, hole_cards keys and the other JSON
columns) and the real usernames. World Hub read it two ways:

- browser code with the player's session (`HandReplayerModal`,
  `clubArenaHandImport`, the Jarvis library read) read the raw table;
- service-role API routes, which RLS does not narrow, returned or stored the
  rows for the player: the engine hand history GET (`select('*')`), the
  Personal Assistant data export (`select('*')`) and saved hands (suggested
  enrichment, Club Arena import, single save, which copies the hand into
  `hand_histories`).

### Fix

Club Arena migration 20261208201041 (branch w3c-privacy) adds
`public.hand_history_for_viewer` and the alias rule; a later window migration
closes the direct read for a signed-in caller.

- Browser readers read `hand_history_for_viewer` (columns checked against the
  view's column list by the law test).
- `src/lib/club-arena/handHistoryForViewer.mjs` is the same rule in
  JavaScript for service-role routes: anonymous = engine stamp or anonymous
  table; every other seat's id (players[].userId, >= 32 chars, not the viewer)
  becomes `md5("<secret>:<hand>:<id>")::uuid` with the secret read from
  `ca_hand_alias_secret` (service role), so the alias is byte-identical to the
  view's; every player object's name becomes "Player <seat>" and picture and
  cosmetics are removed; `winner_name` and `summary` are withheld. Nothing
  reads `is_horse`.
- Fail closed: a tables lookup error, or a row without `table_id`, counts as
  anonymous; an anonymous hand that cannot be aliased (no secret, for example
  before the migration installs) is withheld; an anonymous row without
  `players` loses its identity columns.
- Applied in `pages/api/poker/engine/hand-history.js` (GET),
  `pages/api/assistant/data-controls.js` (export) and
  `src/lib/personal-assistant/savedHandsRouteCore.mjs` (three reads).

### Raw readers kept, and why

Recorded with reasons in `__tests__/hand-history-raw-readers-are-accounted-for.law.test.mjs`:
my-hands (no seat columns), coaching and claim-live-fix (id, created_at),
detect.js (own aggregate; example rows hold hero cards/board/pot only),
handAuditRouteCore (hero-relative response, pinned by a case), handAuditEngine
sync (hero decisions by position), audit-hand-history and
syncedHandDrillResolver (hero fields after a participant check), poker-engine
HandHistory.js (server library; only the caller's VPIP aggregate is used),
anti-cheat (club staff), horses admin (counts), render-hand-clips (cron).
Browser writes kept: ReportHandButton update, Jarvis upsert/delete.

### Verified

- `__tests__/anonymous-hands-reach-players-aliased.test.mjs` (13 cases): the
  rule against independently computed md5 aliases; fail-closed cases; the
  real engine hand history GET and data export routes (restricted cases fail
  on origin/main with `API_ROUTE_VM_ROOT`, pass after).
- `__tests__/pa-forensic-api-hardening.law.test.mjs` LAW 9: saving an
  anonymous hand stores no other seat's id, name or picture; no secret means
  404 and nothing saved (both fail on origin/main, pass after); an ordinary
  hand is saved as before.
- Law ratchet `__tests__/hand-history-raw-readers-are-accounted-for.law.test.mjs`.

### Left

- Order: the World Hub change is safe before the migration installs (ordinary
  hands unchanged; anonymous hands withheld from the three masked routes until
  the secret exists). The browser view reads need the view installed: merge
  this after 20261208201041 is installed, or the three browser readers error.
- `HandHistoryQuery.getPlayerHands/getTableHands/getHand` return raw rows and
  have no caller today; a future caller must use the viewer rule.
- `render-hand-clips` renders a public clip of a stored hand; whether the clip
  of an anonymous hand names seats depends on the Club Arena replay page.
- `ReportHandButton` writes `hand_history` from the browser; whether any
  update policy admits it was not checked.
- `HandReplayerModal`'s club branch filters `club_id`, a column neither the
  table nor the view has (pre-existing).

## 2. Messenger attachments (F5.10)

### Cause

`ClubArenaMessenger.jsx` uploaded to `messenger_media` and stored
`getPublicUrl()` in the message: a link anyone holding it could open, with
no expiry, whatever happened to the conversation. Club Arena commit ac92b73ba
(migration 20261208203935, held) makes the bucket private, lets only a
participant of the conversation named by the object's first folder upload or
read, and was held until the World Hub stops depending on public URLs.

### Fix

- `src/lib/messenger/privateMessengerMedia.mjs`: the object path for an upload
  (`<conversation uuid>/<time>-<token>.<ext>`, refused without a valid
  conversation id); recovery of the path from a bare path, a
  `messenger_media/` path or an older public or signed storage URL; a signer
  that calls `createSignedUrl(path, 300)` with the reader's own session and
  reuses a fresh link; external URLs (GIFs, map images, blob previews) pass
  through as before.
- `ClubArenaMessenger.jsx`: the upload stores the path in `image`, `video` or
  `fileUrl`; the message image, the lightbox and the media gallery render
  through `MessengerMediaImage`, which signs and shows "Attachment
  Unavailable" when storage refuses (not a participant, expired, missing).
  Never the stored URL.

### Verified

`__tests__/messenger-media-is-signed-not-public.test.mjs` (7 cases: path
building, legacy URL recovery, external URLs, signing and reuse, refusal
fails closed, component wiring). The wiring case fails on origin/main
(`getPublicUrl` present) and passes after. Existing messenger and storage
egress tests still pass.

### Left

- Order: ac92b73ba may merge once this ships. Until it installs, the bucket
  is still public and signing works there too, so this change is safe first.
- The component's render path was syntax-checked and its logic unit-tested;
  it was not rendered in a browser here (no browser in this container).
- `ChatWindow` is exported but `LivePokerTable.jsx` imports
  `ClubArenaMessenger` without rendering it; no live surface was found that
  mounts it today.
- `svc.uploadMedia` (drag and drop, `useMessengerService.js`) and voice notes
  still store public links in the public `uploads` and `social-media`
  buckets. Moving those is separate work.
