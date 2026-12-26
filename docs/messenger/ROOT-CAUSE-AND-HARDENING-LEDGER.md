# Messenger: root-cause and hardening ledger

Read this before changing the messenger composer, draft or reading-position
sync, the rate limiter, or anything under `pages/api/messenger/`. Add an entry
for every fix: what people saw, why it broke, the fix, and the guard that fails
if it comes back. Include this file in handoffs.

## Method

1. Reproduce first, on production where it is safe to, and keep the evidence.
2. Fix the cause, not the message. A fix that hides an error is not a fix.
3. For every cause, write down how it got in.
4. Add a guard that fails on the old code and passes on the new, and put it in
   a required check.

## 2026-12-20: "Too many requests / Retry" above the composer

**What people saw.** A strip reading "Too many requests" with a Retry button
above the composer while typing and sending. Messages themselves were sent.

**Causes.**

| # | Cause | How it got in |
|---|---|---|
| 1 | The limiter kept one counter per address. `/api/messenger/continuity` applies a read cap and a save cap to one address, so re-reads used up the save allowance. | The limiter was written when every route had one cap. Continuity later put two caps on one address. |
| 2 | Continuity used the generic write cap of 30 a minute. The composer is built to save a draft 600 ms after each pause and the reading position 400 ms after each scroll, up to 250 saves a minute. | The generic cap was reused without comparing it to how often the page saves. |
| 3 | The full-page messenger heard its own save notice and re-read the conversation after every save. | The notice was built for other tabs. A BroadcastChannel message also reaches other channel objects in the same page, and nothing marked the sender. |

**Fixes (World Hub #4406).**

- `src/lib/apiRateLimit.js`: the cap is part of the counter's name.
- `src/lib/messenger/continuityBudget.mjs`: the continuity caps are computed
  from the save delays (280 saves, 400 reads a minute).
- `src/lib/messenger/continuityRelay.mjs`: a surface ignores its own notices.

**Evidence.** Before: on production, 31 reads then 1 save from one session
left the save counter already part used. After: 60 reads then 40 saves, none
refused, and the save counter was untouched by the reads.

## 2026-12-20: quieter, cheaper full-page messenger

Owner instruction after the fix above.

| Change | Where | Why |
|---|---|---|
| A refused automatic save shows nothing and is sent again after the server's wait. After 5 refusals in a row it is shown. | `continuityDeferral.mjs`, `useMessengerContinuity.js`, `ContinuityStatus.js` | The text is already on the device and the person can do nothing useful. |
| The reading position is saved on leaving the conversation, hiding the tab or closing the page, not while scrolling. | `useMessengerContinuity.js` | Scrolling was the largest source of saves. |
| Save notices from other tabs are answered with one re-read per conversation per 750 ms. | `continuityRelay.mjs` | Ten quick saves elsewhere cost ten re-reads here. |
| A draft is saved to the account 1.5 s after typing pauses (was 600 ms). | `continuityBudget.mjs` | Fewer database writes. The draft is on the device from the first keystroke. |

The floating dock was left unchanged by that step and brought into line in the
next one (below). Club Arena carries its own copy of the dock, which has
drifted from this one and is changed separately; this ledger used to call the
two byte-identical, which was no longer true.

## 2026-12-20: the floating dock gets the same behaviour

**What people saw.** In a floating chat: "Conversation Sync Needs Attention"
with a Retry button when a draft or reading-position save was refused, for a
save they did not make and could not fix.

| # | Gap | How it got in | Fix |
|---|---|---|---|
| D1 | A dock chat re-read the conversation after each of its own saves. | The dock announced saves with a bare `broadcastSync` and listened on the same channel; the origin stamp added for the full page (cause 3) was not given to the dock because its files were believed to be shared with Club Arena. | The dock's continuity owner holds one relay per controller. A chat never hears its own controller; the full page in the same tab is a different controller and is still heard, both ways. |
| D2 | A refused automatic save was shown with Retry. | The strip listed every controller error except cross-device conflicts. The quiet retry was written inside the full page's hook, not where both surfaces could use it. | The owner classifies each answer with `continuityDeferral.mjs`, shows nothing, and sends the save again after the server's wait, at most 5 times in a row. A refused pin is still shown. |
| D3 | The reading position was saved 400 ms after every scroll. | The dock kept the scroll timer when the full page dropped it, because the dock was left out of that step. | Saved on closing or minimising the chat, hiding the tab and leaving the page. |
| D4 | Every save notice from another surface caused its own re-read. | Same as D1: the batching lives in the relay, which the dock did not use. | The dock's relay holds notices for 750 ms per conversation. |
| D5 | Drafts were saved 600 ms after each pause. | A literal in the chat component, outside the shared budget module. | `DOCK_DRAFT_SAVE_DELAY_MS` (1.5 s) from `continuityBudget.mjs`. |
| D6 | Closing a chat always sent a draft save and a position save, changed or not. | The unmount handler called `write` for both fields without asking whether anything was waiting. | Only saves that are waiting are flushed. |

The server caps in `continuityBudget.mjs` are **not** lowered: Club Arena's
copy of the dock calls this server and still saves at 600 ms and 400 ms. Lower
`DRAFT_SAVE_DELAY_MS` and `POSITION_SAVE_DELAY_MS` only together with it.

## 2026-12-20: a send clears its draft

**What happened before.** Every sent message was followed by a second request
to `/api/messenger/continuity` that emptied the draft. The dock sent two (the
controller's own clearing save, then a second `write` on the next line).

**How it got in.** Drafts were added after sending existed, as a separate
feature with its own route, and "clear the draft" was bolted on to the end of
the client's send. Nobody owned the pair as one action. The dock's duplicate
was a `write` placed after `clearDraftIfUnchanged`, which already saves.

**Fix.**

- The client sends the draft's revision with the message
  (`expectedDraftRevision`). It travels with that one attempt and is not part
  of the stored send operation, so a stored or retried operation is the same
  record it always was and can never clear a newer draft.
- `pages/api/messenger/send-message.js`: after the message is committed, and
  only for a first (non-replayed) send, the sender's draft is cleared through
  `clearDraftAfterSend` in `messengerContinuityServer.mjs`: the same writer,
  access check and revision check as any draft save. The answer gains
  `draftRevision` when the draft was cleared. A conflict, a failure or a slow
  clear (over 2 s) changes nothing about the send; the answer simply has no
  `draftRevision`.
- `controller.adoptClearedDraft` (both controller copies) takes that revision
  without a request: an unchanged draft becomes empty and saved; text typed
  after pressing send is kept and moved onto the new revision. The change is
  announced to other surfaces through the same path as a save.
- `src/lib/messenger/sentDraft.mjs` is the one place both composers go
  through. When the server cleared nothing, the draft is cleared the old way,
  once.

**Known limits.** If a draft save reaches the server after the send's clear
and its 409 arrives after the send's answer, the draft is marked as differing
from another device (quietly, as always) until the next keystroke. If the
answer to a committed send is lost, the retry is a replay and the draft is
cleared the old way; that save can meet the already-cleared draft and end the
same way.

## 2026-12-21: one save request per conversation on leaving

**What happened before.** Leaving a conversation (switching to another on the
full page, closing or minimising a dock chat, hiding the tab, closing the
page) sent the draft and the reading position as two requests to
`/api/messenger/continuity` whenever both were waiting. On the full page the
reading position is recorded on every switch, so typing and switching was two
saves almost every time. Nothing was shown to the person; it was two sign-in
checks, two access checks and two function calls for one action. The full
page's saves were also plain requests, which a browser may drop when the page
closes.

**How it got in.** The continuity controller saves one field at a time on
purpose (each field has its own revision and conflict), and both surfaces
called it once per waiting field. Nothing sat between the controller and the
network to see two saves leaving in the same turn. `keepalive` was never set
because the saves were written for timers, and the flush on leaving was added
later on top of the same transport.

**Fix.**

- `src/lib/messenger/continuitySaveBatch.mjs` sits between the controller and
  the network in both surfaces. A draft save and a position save for the same
  conversation asked for in the same turn travel as one request
  (`{ action: 'write', conversationId, writes: [...] }`); each gets back its
  own answer. The controller is unchanged, so revisions, conflicts,
  `adoptClearedDraft` and `expectedDraftRevision` behave exactly as before.
  A save that is alone is sent in the old body, unchanged.
- `messengerContinuityServer.mjs` `writeMessengerContinuityCombined`: one
  access check, then each field through the same validation and the same
  compare-and-set as a one-field save, each with its own status. Only a draft
  and a position, once each. A one-field body never reaches it.
- The route charges the save cap once per field, so the cap still counts
  saves. No cap changed.
- The full page's saves are `keepalive` requests.
- A server that answers 400 to a combined body (a rollback under an open tab)
  is sent one-field saves for the rest of that page's life.

| Sequence | Requests before | After |
|---|---|---|
| Type, pause, send | 1 save | 1 save |
| Type and send inside the pause | 0 | 0 |
| Type, switch conversation (full page) | 2 saves + 1 read | 1 save + 1 read |
| Scroll, switch conversation | 1 save + 1 read | 1 save + 1 read |
| Close the tab mid-draft | 1 save | 1 save |
| Close the tab mid-draft after scrolling | 2 saves | 1 save |
| Dock: type, scroll, close or minimise the chat | 2 saves | 1 save |

**Known limits.** The dock's request is built in `MessengerChat.jsx` and is
not yet `keepalive`. A combined save refused with 429 is sent again as two
one-field saves, because each field waits on its own timer. Club Arena's dock
copy is unchanged and still sends one-field saves.

**Guard.** `__tests__/messenger-one-save-per-conversation.law.test.mjs`: the
real hook, dock owner, controller, batcher, route and server writer over a
compare-and-set fake database. It pins the request list of every sequence
above, the two cross-device conflict cases inside one combined request, the
send after a combined save, the quiet 429, the old-server fallback, the
unchanged one-field answers and the per-field cap charge. Audit marker to
register: `MSGR-ONE-SAVE-PER-CONVERSATION-1`.

## 2026-12-21: coalesced, bounded L1 cache for club and social-page metadata

**What happened before.** `PokerIQ-Production` `pg_stat_statements` recorded
593,001 PostgREST calls to `SELECT id, name, avatar_url ... FROM public.clubs WHERE id = ANY($1)`
and 593,001 PostgREST calls to
`SELECT id, name, avatar_url, linked_entity_id, linked_entity_type FROM public.social_pages WHERE linked_entity_id = ANY($1)`,
driven by `getMessengerClubs(db, userId)` in `src/lib/messengerWorkspace.mjs` on
every `/api/messenger/get-conversations`, `/api/user/get-header-stats`,
`authorizeMessengerConversation` (send, read, mark-read, mark-all-read,
attachment-url, search) and `/api/messenger/continuity` call.

**How it got in.** `getMessengerClubs` was introduced in `d3c98e05b16d` (#1786)
with uncached per-call `byIds` reads of `clubs` and `social_pages` alongside
`club_members`. Later optimizations (#3706 and #4358) trimmed trailing keyset
pages and deduplicated reads within a single `getMessengerWorkspace` call, and
their tests asserted `stats.tables.clubs === 1` per single request, so
cross-request and multi-user fan-out across identical club metadata went
unmeasured.

**Fix.**

- `club_members` (and `agents`) membership and role checks stay 100% live and
  uncached on every call so added or revoked memberships apply immediately.
- `src/lib/messenger/clubMetadataCache.mjs` (re-exported by
  `src/lib/messengerWorkspace.mjs`) holds a bounded L1 cache (`TTL = 30_000 ms`,
  `MAX_ENTRIES = 2048` oldest-first eviction), negative caching for page-less
  clubs, defensive shallow cloning, error non-caching, and per-ID single-flight
  in-flight Promise coalescing across concurrent callers.
- `invalidateMessengerClubMetadataCache` evicts by `club.id` or
  `social_pages.id` immediately and is wired into `pages/api/club-arena/save-settings.js`,
  `delete-club.js`, `create-club.js`, `club-branding.js`, and
  `pages/api/social/pages/index.js` (`POST`, `PUT`, `DELETE`).

**Guard.** `__tests__/messenger-club-page-metadata-cache.law.test.mjs`, wired
into `messenger-request-volume.test.mjs` (Build Safety Gate), `prebuild`, and
`test:messenger-media`.

## Guards

- `__tests__/messenger-autosave-is-never-throttled.law.test.mjs`, in the
  required Build Safety Gate. It fails if reads can spend a save allowance, if
  the continuity caps stop following the save delays, if a client timer becomes
  faster than the caps assume, if the page hears its own notice, if a refused
  automatic save becomes visible, or if peer re-reads stop being batched. The
  same file drives the dock's continuity owner against a fake server and
  fails if a dock chat re-reads after its own save, shows a refused autosave,
  saves a reading position while scrolling, or follows a send whose draft the
  server cleared with a save of its own.
- `__tests__/messenger-send-reliability.test.mjs`: the real send route with a
  fake database. A matching revision clears the draft and returns the new
  one; a replay, a conflict, a failed or hung clear and malformed draft
  information all leave the send answer exactly as it was.
- `__tests__/messenger-continuity-client.test.mjs` and
  `messenger-send-operation.test.mjs`: `adoptClearedDraft` in both controller
  copies, the full page's hook, and the stored send operation's shape.
- Audit markers: `RATELIMIT-ONE-COUNTER-PER-CAP-1`, `MSGR-AUTOSAVE-BUDGET-1`,
  `MSGR-CONTINUITY-NO-SELF-ECHO-1`, `MSGR-REFUSED-AUTOSAVE-IS-QUIET-1`,
  `MSGR-PEER-REREADS-ARE-BATCHED-1`. To register:
  `MSGR-DOCK-SYNC-QUIET-1`, `MSGR-SEND-CLEARS-ITS-DRAFT-1`.
- `scripts/test-messenger-continuity-browser.cjs`, case
  `refused-autosave-is-quiet-and-recovers`: a real browser against a local app
  with a fake server. Not run by CI; run it after changing the composer.

## Rules that follow

- A route that saves automatically gets a cap computed from the client's save
  delay, in one module both sides read. Never the generic `LIMITS.write`.
- Never show a person an error they cannot act on.
- A surface never re-reads in answer to its own save.
- One action is one request: what always follows a send belongs in the send.
- A value that must not outlive one attempt is never written into a stored
  retry record.
- Do not assume two repositories hold the same file. Check, and write down
  which one a change covers.

## 2026-12-21 Weekly settlement summaries ran together

The sender saved separate sections and rows, but the full conversation passed
weekly summaries to an ordinary text span. HTML collapsed the breaks. Both
floating docks already preserve them. In the full conversation, MessageBubble
now renders the saved sections and rows separately for club and union summaries,
including agent bills. It also separates the fields in weekly agent transaction
summaries. The live agent statement card and stored messages are unchanged.

The real bubble test in `__tests__/messenger-reliability-incident-controls.test.mjs`
failed on the old span. It checks all three layouts, the original figures,
deleted messages and ordinary text in the Build Safety Gate.


## 2026-12-25: Mobile Smarter.Poker Official readability, stacked header, cashier bar, and scroll/copy hardening

**What people saw.** On mobile (`375px`–`390px` phones), opening a message from
**Smarter.Poker Official** (`@smarterpoker`, `2d1cd6c3-5700-4af9-a271-d4863fdab20d`)
left only ~80px of readable message height:

1. The chat header consumed ~240px because `"Smarter.Poker Official"`,
   `"@smarterpoker"`, `"Owner Of ..."`, and `"Offline"` wrapped mid-word into
   11 vertical lines (`Smart / er.Pok / er / Officia / l`) beside four 40px
   action buttons.
2. Below the header, the Kings Club cashier strip (`Kings Club · Player`,
   `0 Chips`, `Send Chips`, `Claim Back`) consumed ~64px on an automated
   official platform account.
3. Below the cashier strip, `Jump To First Unread` consumed ~52px even when the
   thread had just opened anchored at that unread message.
4. Opening a tall multi-line message (such as a database-routed Bug Report or
   operational alert) jumped straight to `scrollHeight` (showing only the last
   3 footer lines), `ResizeObserver` + async `LinkPreviewCard` mounts snapped
   the scroll position back to the bottom during touch drag, side-by-side
   timestamps pinched mobile bubble width to 70%, and routed Bug Reports lacked
   one-tap copy controls (while mobile long-press cleared text selection to open
   the emoji picker).

**Causes and how each got in.**

| # | Cause | How it got in |
|---|---|---|
| 1 | `[data-messenger-chat-header]` switched the account name to `whiteSpace: 'normal'` with `overflowWrap: 'anywhere'` whenever `account.alias` existed, while rendering four 40px action buttons (`Search`, `Voice Call`, `Video Call`, `Info`) on the right. Both floating docks (`.dock-conversation strong:has(a)`) and Club Arena's `.dock-chat-person small` also used `overflow-wrap: anywhere`. | Mid-word wrapping was added so long aliases would not clip on desktop, without measuring the ~70px column left between the mobile avatar/back button and four 40px header icons at 375px. |
| 2 | `messengerAccounts.mjs` attached `row.kingsManager` to every non-group, non-accounting DM peer when the viewer managed Kings Club, and `enrichMessengerClubRelationships` queried club roles for every DM peer. `dockAccount` and `MessengerChips` in both World Hub and Club Arena trusted those fields without excluding platform service accounts (`Smarter.Poker Official` and `Smarter.Poker Support`). | `Smarter.Poker Official` is a real `public.profiles` row with club memberships for operational postings, so generic DM enrichment treated it like a human Kings Club player. |
| 3 | `loadMessages` set `firstUnreadMessageId` even when `target === result.firstUnreadMessageId`, and `<div key="continuity-bar">` rendered its padded wrapper even when all three continuity buttons were falsy. | `continuity-bar` was keyed unconditionally for DOM reconciliation safety without gating the container on at least one active continuity action. |
| 4 | Initial scroll placement (`placeViewport` in `pages/hub/messenger.js` and `load` in both `MessengerChat.jsx` docks) unconditionally set `scrollTop = scrollHeight` when opening without an explicit saved offset, and `ResizeObserver` re-pinned `scrollTop = scrollHeight` while `stickToBottomRef.current` stayed true (including during touch drag or when `LinkPreviewCard` mounted 300ms later on `/admin` URLs inside Bug Reports). | Bottom-pinning was written for short 1-2 line chat bubbles, not 20-line operational reports taller than a mobile viewport. |
| 5 | Routed Bug Reports (`fn_route_bug_report_to_owner`, `Record: live_help_tickets` / `user_feedback`) arrived as plain text from `2d1cd6c3-5700-4af9-a271-d4863fdab20d`, while `MessageBubble` long-press cleared native iOS selection after 400ms to open reactions. | `ReliabilityIncidentControls` (`Copy Agent Handoff`) was built for `media_metadata.kind = 'reliability_incident'`, leaving database-routed Bug Reports from the same platform sender without a one-tap copy button on mobile. |

**Fixes (World Hub & Club Arena).**

- `src/components/messenger/dock/dockState.mjs` (World Hub) and
  `src/components/messenger/dock/messengerDock.mjs` (Club Arena): canonical
  `OFFICIAL_MESSENGER_IDS` (`2d1cd6c3-5700-4af9-a271-d4863fdab20d`,
  `7f5b582a-b07e-40c6-81cc-35fbfd74b885`) and `isOfficialMessengerAccount()`;
  `dockAccount()` never attaches `adminPath` to official platform accounts.
- `src/lib/server/messengerAccounts.mjs` & `src/lib/messengerClubRelationships.mjs`:
  server projections exclude `isOfficialMessengerAccount` from `kingsManager`
  and `relationshipTags`.
- `MessengerChips.jsx` (World Hub & Club Arena): refuses to render `Send Chips`
  / `Claim Back` for `isOfficialMessengerAccount(conversation)`.
- `pages/hub/messenger.js`, `ConversationItem.js`, `MessengerChat.jsx`, and
  `MessengerDock.css` (World Hub & Club Arena): single-line `nowrap` ellipsis
  on names, `@aliases`, and mobile relationship tags; Voice/Video call controls,
  relationship tags, redundant `"Offline"` subtitle, and duplicate mobile
  `intro-member` card suppressed on official platform threads.
- `pages/hub/messenger.js` & `MessengerChat.jsx` (World Hub & Club Arena):
  collapse empty/already-anchored `continuity-bar`; preserve multi-line breaks
  (`.messenger-page .sp-message-row [data-user-content] > span { white-space: pre-wrap }`);
  wrap mobile `.sp-message-row` timestamps beneath bubbles so bubbles get
  `calc(100% - 36px)` width with zero horizontal overflow; align tall messages
  (`> 0.75 * clientHeight`) to their top on open; isolate mobile touch scrolling
  (`-webkit-overflow-scrolling: touch`, `overscroll-behavior-y: contain`,
  `touch-action: pan-y`) and block `ResizeObserver` snap-back during touch/wheel
  interaction.
- `src/lib/messenger/reliabilityIncident.mjs`,
  `src/components/messenger/ReliabilityIncidentControls.jsx`, and
  `src/components/messenger/MessageBubble.js`: verified platform-sender routed
  Bug Reports render `OfficialBugReportControls` (`Copy Report`, `Open Queue`,
  and account-only `Delete`), and `MessageBubble` skips async `LinkPreviewCard`
  fetches on messages from `RELIABILITY_PLATFORM_SENDER_ID`.

**Guards.**

- World Hub: `__tests__/messenger-mobile-official-readability.law.test.mjs`,
  wired into `.github/workflows/build-safety-gate.yml` (`Messenger Club And Invoice Separation`),
  `package.json` (`prebuild` and `test:messenger-media`), and self-checking its
  own CI registration.
- Club Arena: `tests/unit/messengerDock.test.ts` and
  `tests/unit/messengerChips.test.tsx`, executed by required
  `Client Unit Tests (vitest)` and `.husky/pre-push`.
