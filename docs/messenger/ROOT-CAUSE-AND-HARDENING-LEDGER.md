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

## 2026-12-26: Phase 2 Smarter.Poker Official mobile triage, read-only broadcaster, structured cards, telemetry, and pixel-budget hardening

**What people saw.** After Phase 1 restored single-line headers, removed Kings
Club cashier bars, and top-aligned initial tall messages, 19 remaining product,
ergonomic, and performance gaps still limited mobile triage in
**Smarter.Poker Official** (`@smarterpoker`, `2d1cd6c3-5700-4af9-a271-d4863fdab20d`)
across `/hub/messenger`, World Hub's floating dock, and Club Arena's floating
dock:

1. A full two-row `Aa` reply composer + attachment/GIF/mic/thumbs-up bar still
   consumed ~68px at the bottom of `Smarter.Poker Official`, an automated
   one-way broadcaster nobody monitors for human replies.
2. Mobile long-press inside `MessageBubble` still armed a 400ms emoji-reaction
   timer (`window.getSelection()?.removeAllRanges()`), preventing partial native
   iOS/Android text selection on stack traces, SQL errors, and UUIDs.
3. Newly arriving tall realtime alerts (`INSERT` while already viewing the
   bottom of `Smarter.Poker Official`) still jumped `scrollTop = scrollHeight`,
   skipping the alert heading and `Copy` controls.
4. Long operational threads rendered every 40-line alert body eagerly without
   `content-visibility: auto` or line clamping.
5. Database-routed Bug Reports (`fn_route_bug_report_to_owner`) rendered raw
   key-value prose and trailing `Record:` / URL lines mixed together rather than
   structured triage cards.
6. Reliability Incident cards did not surface live `Open` / `Claimed` /
   `Resolved` status badges from `fn_reliability_incident_for_owner` or collapse
   already-resolved alerts.
7. Routed Bug Reports copied raw SQL prose only (`Copy Report`) without a
   paste-ready autonomous AI engineering brief (`Copy AI Handoff`) or native
   mobile OS `Share` sheet (`navigator.share`) for one-tap iPhone-to-Mac handoff.
8. Repeated alert-storm updates for the same `incident_id` stacked separate
   full-height cards instead of folding consecutive duplicates behind the latest
   card.
9. `Smarter.Poker Official` mixed incidents, bug reports, and help tickets in a
   single unfiltered stream with no quick filter chips (`All`, `Open`,
   `Incidents`, `Bug Reports`, `Help Tickets`) or batch `Clear Resolved` action
   (deleting 20 resolved alerts one by one risked hitting `LIMITS.write`
   30 req/min).
10. Routed Bug Reports had no one-tap `Message Reporter` DM link or owner
    `Resolve Ticket` action updating `live_help_tickets` / `user_feedback`.
11. Inbox conversation previews (`ConversationItem.js` and both `MessengerDock.jsx`
    lists) showed `"AI AGENT NEEDED"` or `"Bug Report [HIGH]"` boilerplate
    instead of severity badges (`CRITICAL`, `INCIDENT`, `BUG`, `TICKET`) + the
    actual incident title or bug subject, and in-thread search showed lowercase
    `"1 result"` / `"2 results"`.
12. Neither World Hub's nor Club Arena's floating `MessengerChat.jsx` dock
    rendered structured incident/bug cards, `Copy Agent Handoff` / `Copy AI Handoff`,
    `Share`, or the read-only broadcaster footer.
13. `BugReportInboxWidget` `Open In Messenger` linked only `?conversation=<id>`
    (without `&message=<msg_id>` exact anchoring), and reading the thread in the
    same tab did not immediately clear `BugReportInboxWidget`'s unread badge.
14. Player bug submissions (`ReportBugWidget.jsx` in World Hub and
    `FeedbackForm.tsx` in Club Arena) omitted client `viewport` dimensions,
    deployed `buildSha` / `ca_sha`, and optional inline screenshots.

**Causes and how each got in.**

| # | Cause | How it got in |
|---|---|---|
| 1 | `pages/hub/messenger.js` and both `MessengerChat.jsx` docks rendered `<MessageInput>` / `<form className="dock-composer">` for every non-accounting thread without distinguishing one-way `Smarter.Poker Official` (`2d1cd6c3-...`) from interactive `Smarter.Poker Support` (`7f5b582a-...`). | `isOfficialMessengerAccount` grouped both platform accounts together for cashier/call suppression; composer suppression needed a dedicated `isOfficialBroadcastAccount` predicate so `Support` stays two-way. |
| 2 | `MessageBubble.js` armed its 400ms reaction `longPressTimer` on `onTouchStart` for every message regardless of sender, calling `removeAllRanges()` when firing. | Mobile reaction gestures were built for short player chat bubbles where partial text selection is rare. |
| 3 | Realtime `INSERT` scroll handling in `pages/hub/messenger.js` set `container.scrollTop = container.scrollHeight` whenever `stickToBottomRef.current` was true, whereas initial-open tall-message top alignment only ran inside `placeViewport`. | Realtime arrival used a separate `requestAnimationFrame` branch from initial history load. |
| 4 | `fn_route_bug_report_to_owner` formats plain-text messages for universal fallback, and `MessageBubble.js` rendered `parts.body` verbatim while `ReliabilityIncidentControls.jsx` kept `readReliabilityIncidentOnce` internal to its `Copy` closure. | Plain-text fallback was preserved for email/push parity, without a client structured card layer or status callback on top of verified `RELIABILITY_PLATFORM_SENDER_ID` messages. |
| 5 | `pages/api/messenger/delete-message.js` accepted only singular `{ messageId }`, `useMessengerConversationLink.js` keyed only `[userId, conversation, invoiceId]`, and `markConversationRead` announced cross-tab `BroadcastChannel` (` ignores self-echo by design `) without a same-tab `window` `CustomEvent`. | Remember `2026-12-20` cause 3: `BroadcastChannel` self-echo was intentionally suppressed, so same-tab widgets outside `MessengerStore` (`BugReportInboxWidget`) never heard local read watermarks until tab focus changed. |
| 6 | `ReportBugWidget.jsx` and Club Arena `FeedbackForm.tsx` sent only `currentPage` / `userAgent` or bare `description`, without `window.innerWidth`/`innerHeight`/`devicePixelRatio`, `runningBuildId()`, or private `messenger_media` screenshot storage. | Both forms predated private `messenger_media` conversation storage and `buildIdentity.ts` (`runningBuildId()`). |

**Hard-coded source fixes (World Hub & Club Arena).**

- **Broadcaster vs Support split & smart inbox previews**: `isOfficialBroadcastAccount()`
  (`true` for `Smarter.Poker Official` `2d1cd6c3-5700-4af9-a271-d4863fdab20d`,
  `false` for `Smarter.Poker Support` `7f5b582a-b07e-40c6-81cc-35fbfd74b885`)
  and `officialConversationPreview()` in World Hub `src/components/messenger/dock/dockState.mjs`
  and Club Arena `src/components/messenger/dock/messengerDock.mjs`. Replaces the
  dead `Aa` composer on `Smarter.Poker Official` with a slim read-only footer +
  `Message Support` shortcut in `/hub/messenger` and both repos' floating docks,
  and renders `CRITICAL` / `INCIDENT` / `BUG` / `TICKET` pills + stripped titles
  in `ConversationItem.js`, both `MessengerDock.jsx` lists, and in-thread search
  (with `'Result' : 'Results'` Title Case).
- **Structured cards, live status badges, AI handoff, Share, & storm grouping**:
  `reliabilityIncidentBadge()`, `parseOfficialBugReport()`,
  `formatBugReportHandoff()`, `classifyOfficialThreadMessage()`, and
  `groupOfficialAlertStorms()` in `src/lib/messenger/reliabilityIncident.mjs`
  (mirrored in Club Arena `messengerDock.mjs`); `ShareHandoffButton` in
  `CopyAgentHandoffButton.jsx`; live `Open` / `Claimed` / `Resolved` status pills,
  auto-collapsed `Resolved` incidents, collapsible `> 16`-line bodies,
  alert-storm `Earlier Updates` accordions, native `user-select: text` +
  long-press reaction bypass, structured Bug Report metadata + `<details>`
  `Technical Details`, `Message Reporter`, and `Resolve Ticket` in
  `MessageBubble.js`, plus full `DockOfficialCard` parity in both World Hub and
  Club Arena `MessengerChat.jsx` / `MessengerDock.css` (zero `:hover` rules).
- **Owner triage bar, batch `Clear Resolved`, & `Resolve Ticket` API**:
  `official-triage-bar` (`All | Open | Incidents | Bug Reports | Help Tickets` +
  `Clear Resolved`) and `contentVisibility: 'auto'` in `pages/hub/messenger.js`;
  batch `{ messageIds, deleteType: 'for_me' }` in `pages/api/messenger/delete-message.js`;
  and session-verified owner-only `{ action: 'resolve' }` in
  `src/lib/bugReportInbox.mjs` updating `live_help_tickets` / `user_feedback`,
  stamping `social_messages.media_metadata.resolved = true`, and marking
  `social_message_reads`.
- **Realtime scroll guard, `?message=` deep-linking, & same-tab unread sync**:
  Realtime tall-alert (`> 0.75 * clientHeight`) top-alignment + `New Alert Below`
  jump pill in `pages/hub/messenger.js` and floating docks; validated `messageId`
  anchoring + highlight outline in `useMessengerConversationLink.js`,
  `pages/hub/messenger.js`, and `BugReportInboxWidget.jsx`; and same-tab
  `sp:messenger-read-updated` `CustomEvent` dispatch in `pages/hub/messenger.js`
  and both `MessengerChat.jsx` docks consumed by `BugReportInboxWidget.jsx`.
- **Private screenshot & build/viewport telemetry**: Downscaled JPEG screenshot
  upload into private `messenger_media/<conversation_id>/...` (rendered via
  `useMessageAttachmentSrc` + `MediaViewer`) plus `viewport` and `buildSha`
  capture in `ReportBugWidget.jsx` + `pages/api/live-help/report-bug.js`, and
  `Route` / `Build: ${runningBuildId()}` / `Viewport` diagnostic trailer in Club
  Arena `src/components/support/FeedbackForm.tsx` (zero DDL).

**Guards.**

- World Hub:
  - `__tests__/messenger-mobile-official-readability.law.test.mjs` (expanded
    with unit, SSR, API, and real headless Chromium mobile pixel-budget &
    scroll-geometry assertions at `375x667` and `390x844`: top chrome `<= 22%`
    viewport height, zero horizontal overflow, slim read-only footer, and
    top-aligned tall official alerts) in required `Build Safety Gate` and
    `prebuild`.
  - `__tests__/messenger-bug-report-owner-inbox.test.mjs` (owner `resolve`
    authorization, source-table updates, `media_metadata.resolved` stamping,
    `sp:messenger-read-updated` sync, and `&message=` deep-linking).
  - `__tests__/messenger-dom-reconcile-safety.law.test.mjs` (keyed
    `official-triage-bar` and `official-readonly-footer` DOM reconciliation
    safety).
- Club Arena:
  - `tests/unit/messengerDock.test.ts` (`isOfficialBroadcastAccount`,
    `officialConversationPreview`, structured official incident/bug parser &
    `formatBugReportHandoff`, `DockOfficialCard`, `.dock-official-readonly`, and
    zero `:hover` selectors alongside `tests/no-hover-effects.law.test.ts`).
  - `tests/unit/supportTrustWorkspace.test.tsx` (`FeedbackForm.tsx` diagnostic
    `Route` / `Build` / `Viewport` trailer verified on `user_feedback` insert).


## 2026-12-27: Phase 3 Smarter.Poker Official one-tap incident triage, full dock/drawer parity, loop-closure notifications, sanitized breadcrumbs, N->1 hydration, exact push deep-linking, offline queues, and swarm handoffs

**What people saw.** Following Phase 2, 19 remaining end-to-end operational,
cross-surface, diagnostic, and mobile edge-case gaps still caused unnecessary
context switches or degraded resilience across World Hub and Club Arena:

1. Reliability Incident cards showed live `Open` / `Claimed` / `Resolved` pills,
   but claiming or resolving an incident still required navigating out of
   `/hub/messenger` (or had no controls at all inside floating Messenger docks).
2. Floating Messenger docks (`MessengerChat.jsx` in both World Hub and Club Arena)
   still lacked the in-thread triage filter strip (`All | Open | Incidents | Bugs`),
   `Resolve Ticket`, `Resolve & Notify`, `Message Reporter`, inline screenshot
   previews, `Copy Open`, and `Clear` bulk cleanup, and `BugReportInboxWidget`'s
   slide-over drawer lacked `Copy AI Handoff`, `Share`, `Resolve Ticket`,
   `Resolve & Notify`, `Message Reporter`, inline screenshots, and `Open | Resolved`
   filters.
3. Closing a player's bug report silently updated `live_help_tickets` /
   `user_feedback` without an optional `"Resolve & Notify"` confirmation notice
   to the player, and tickets closed externally in `/admin` did not automatically
   flip their corresponding Messenger cards to `Resolved`.
4. Resolving a ticket or triaging an incident updated `social_messages.media_metadata`
   in PostgreSQL, but live tabs only listened carefully to `INSERT` or dropped
   updated `media_metadata` on `UPDATE`, leaving a second open device (e.g., Mac
   desktop while triaging on iPhone) stale until reload.
5. Club Arena `FeedbackForm.tsx` lacked optional screenshot attachment, sanitized
   recent socket/error breadcrumbs, and offline connection-drop queueing, while
   World Hub `ReportBugWidget.jsx` also failed immediately if submitted during a
   brief Wi-Fi/LTE drop.
6. Opening a thread with `N` reliability incident cards issued `N` separate
   `fn_reliability_incident_for_owner` RPC probes (including `N` `not_authorized`
   calls for non-owners), consecutive bug reports on the same broken page did not
   fold like incident storms, and `formatBugReportHandoff` did not map routes to
   their owning source files and test suites or offer a multi-issue `Copy All Open`
   swarm brief.
7. Web Push service workers (`worker/index.js`, `public/push/sw.js`,
   `push-enqueue.js`), `resolveNotificationRoute`, and Global Sidebar Search
   (`global-search`) dropped `message_id` (`&message=<uuid>`), landing at the
   thread bottom instead of the exact message; unread `CRITICAL` alerts could sit
   buried below regular DMs; `/hub/messenger` eagerly bundled secondary modal
   folders; iOS virtual keyboards could cover in-thread search dropdowns and jump
   pills; and `/hub/reliability/incidents/[id]` lacked a `Back To Alert` link,
   native `Share`, and owner `Claim` / `Resolve` buttons.

**Causes and how each got in.**

| # | Cause | How it got in |
|---|---|---|
| 1 | `ReliabilityIncidentControls.jsx` and `ReliabilityIncidentView.jsx` were built as read-only handoff surfaces (`Copy Agent Handoff` + `Open Incident`) while `fn_reliability_incident_for_owner` had no companion client mutation route. | Phase 2 added status reading without an owner-verified `action: 'triage_incident'` endpoint stamping `owner_triage_status` on `social_messages.media_metadata` and `social_message_reads`. |
| 2 | `getBugReportInbox()` read `social_messages.media_metadata.resolved` without batch-reading `live_help_tickets.status` and `user_feedback.status`, and `MessengerChat.jsx` / `pages/hub/messenger.js` did not reconcile `media_metadata` on Supabase Realtime `UPDATE` or hydrate `action: 'ticket_statuses'`. | Messenger messages and `/admin` source tables were treated as one-way write targets from Messenger -> DB rather than bidirectional state. |
| 3 | `readReliabilityIncidentOnce` called `client.rpc('fn_reliability_incident_for_owner', ...)` immediately per mounted bubble without microtask batching, shared TTL caching, or a session-level `not_authorized` circuit breaker. | Each `MessageBubble` hydrated independently on mount. |
| 4 | `notificationRoute.js`, `push-enqueue.js`, `worker/index.js`, `public/push/sw.js`, and `pages/hub/messenger.js` global search hits built `/hub/messenger?conversation=<id>` before `?message=<uuid>` deep-linking existed in `useMessengerConversationLink.js`. | Phase 2 added `&message=<uuid>` to `BugReportInboxWidget` only, leaving push workers, notification feeds, and global sidebar search on the older conversation-only URL format. |
| 5 | `ReportBugWidget.jsx` and Club Arena `FeedbackForm.tsx` posted directly on submit with no `localStorage` retry queue or `client_request_id` / primary-key idempotency, and `FeedbackForm.tsx` had no screenshot picker or breadcrumb collector. | Both forms assumed stable connectivity at the moment a player reports a disconnect or freeze. |
| 6 | `pages/hub/messenger.js` statically imported `NoticeBoard`, `InvoicesFolder`, `StatementsPanel`, and `AccountingConversationIntroduction`, and positioned floating search/jump overlays with fixed `bottom` offsets unaware of `window.visualViewport`. | Secondary club/accounting panels were added incrementally to the top of `messenger.js`, and fixed bottom offsets predated iOS PWA virtual keyboard testing. |

**Hard-coded source fixes (World Hub & Club Arena).**

- **One-tap Incident `Claim` & `Resolve` + Batched `N -> 1` Hydration + `/hub/reliability/incidents/[id]` Mobile Upgrade (Items 1, 6, 18)**:
  Added session-verified owner-only `action: 'triage_incident'` (`triageReliabilityIncident`
  in `src/lib/bugReportInbox.mjs`), `src/lib/messenger/incidentTriageClient.js`
  (`rememberIncidentOrigin`, `readStoredIncidentOrigin`, `submitOwnerIncidentTriage`
  keeping `/api/` and `fetch(` out of `reliabilityIncident.mjs`), microtask-coalesced
  `readReliabilityIncidentOnce` + non-owner refusal short-circuiting (`N -> 1` probe) +
  shared cache + `publishReliabilityIncidentTriage` / `subscribeReliabilityIncidentUpdates`
  in World Hub `reliabilityIncident.mjs` and Club Arena `messengerDock.mjs`, plus
  `Claim` / `Resolve` controls on Messenger cards, floating docks, and
  `ReliabilityIncidentView.jsx` (alongside `Back To Alert` and `ShareHandoffButton`).
- **Full Floating Dock & `BugReportInboxWidget` Triage Parity + Loop-Closure Notifications + Two-Way `/admin` & Realtime `UPDATE` Sync (Items 2, 3, 9, 10, 11)**:
  Added `notifyReporter: true` on `action: 'resolve'` (inserting `'Your Bug Report Was Resolved'`
  into `public.notifications`), live `readSourceRowMap` hydration in `getBugReportInbox()` +
  batch `action: 'ticket_statuses'`, Supabase Realtime `UPDATE` `media_metadata`
  reconciliation across `pages/hub/messenger.js`, `BugReportInboxWidget.jsx` (`event: '*'`),
  and both repos' `MessengerChat.jsx` (`reconcileMessengerMessage`), and full triage
  controls (`Copy AI Handoff`, `Share`, `Resolve Ticket`, `Resolve & Notify`,
  `Message Reporter`, inline screenshots, filter chips, `Copy Open`, and `Clear`)
  across `BugReportInboxWidget.jsx` and both World Hub and Club Arena floating docks.
- **Club Arena `FeedbackForm.tsx` Screenshots + Sanitized Breadcrumbs + Offline Queues (Items 4, 13)**:
  Added sanitized ring-buffer breadcrumbs in Club Arena `src/utils/errorReporter.ts`
  (`sanitizeDiagnosticBreadcrumbText` scrubbing poker hole cards, suit symbols,
  `hole_cards=[...]`, emails, JWTs, Bearer tokens, and query secrets) combined with
  safe `MasterBus` socket/table lifecycle events, optional downscaled JPEG screenshot
  picker uploading to `uploads` (`feedback/<uid>/<id>.jpg`), and account-scoped
  offline `localStorage` retry queues with reconnect auto-flush and idempotent replay
  in both Club Arena `FeedbackForm.tsx` (UUID primary key `23505` dedupe, zero
  `Math.random()`) and World Hub `ReportBugWidget.jsx` + `pages/api/live-help/report-bug.js`
  (`client_request_id` dedupe).
- **Bug-Burst Grouping, Route-to-Code Mapping, Multi-Issue Swarm Brief, Auto-Elevation, Push/Search Exact Anchoring, Code-Splitting, & `visualViewport` Clearance (Items 5, 7, 8, 12, 14, 15, 16, 17)**:
  Added `normalizeOfficialBugBurstPage` + same-page bug-burst folding in
  `groupOfficialAlertStorms` (`Earlier Reports On This Page`), `resolveBugReportCodeTargets`
  inside `formatBugReportHandoff`, `formatBatchOfficialHandoff` (`Copy All Open` /
  `Share All Open`), `shouldElevateOfficialConversation` in `dockState.mjs`,
  `messengerOrganization.mjs`, and `messengerDock.mjs`, `&message=<uuid>` deep-linking
  across `notificationRoute.js`, `push-enqueue.js`, `worker/index.js`, `public/push/sw.js`,
  and Global Sidebar Search (`explicitAnchorRef`), `Scan Older History` when triage
  filters are active, `next/dynamic` on secondary `messenger.js` modals, and
  `visualViewport` `keyboardOffsetPx` clearance.

**Guards.**

- World Hub:
  - `__tests__/messenger-mobile-official-readability.law.test.mjs` (Phase 3 unit,
    wiring, `N -> 1` RPC refusal short-circuiting, bug-burst grouping, code-target
    mapping, swarm batch handoff, auto-elevation sorting, and headless mobile
    Chromium pixel-budget verification) in required `Build Safety Gate` and `prebuild`.
  - `__tests__/messenger-bug-report-owner-inbox.test.mjs` (two-way `/admin` status
    sync, `action: 'ticket_statuses'`, `notifyReporter: true` notification loop
    closure, and `action: 'triage_incident'` authorization & metadata stamping).
  - `__tests__/notification-route.test.mjs` (`?conversation=<id>&message=<uuid>`
    resolver + service-worker & push-enqueue parity checks).
- Club Arena:
  - `tests/unit/messengerDock.test.ts` (Phase 3 dock triage parity, `N -> 1`
    incident batching, bug-burst grouping, auto-elevation, route-to-code handoff,
    and Realtime `UPDATE` reconciliation).
  - `tests/unit/supportTrustWorkspace.test.tsx` (`sanitizeDiagnosticBreadcrumbText`
    hole-card/token scrubbing, `Breadcrumbs:` trailer, optional screenshot upload,
    and offline `localStorage` queue + reconnect idempotent flush).

## 2026-12-27: Returning to a game covered Messenger controls

**What people saw.** With a game open, tapping the message field or the mobile
Report A Bug button could hit Return to Table instead. Scrolling the inbox did
not move those controls.

**Why it happened.** Messenger subtracted the header and footer from its fixed
viewport. The independently mounted return card sat above the footer without
reserving space. Its height changes with wrapped names, multiple seats and
retry notices. The original return tests checked navigation and labels without
checking what sat under the card.

**Fix and guard.** The seat dock publishes its measured clearance on mount and
resize and removes it when hidden or unmounted. Messenger uses the larger of
that measurement and its existing bottom padding, so the inbox and conversation
share the available space. The Build Safety Gate runs
`__tests__/active-poker-seats.test.mjs`, which checks measurement, resizing,
removal, remounting and the Messenger padding rule.

## 2026-12-29 · Finding players and first deposit messages

People search limited an unordered substring query before ranking, omitted
player numbers, cleared the query on selection and accepted late responses.
The page now fetches exact matches separately, scopes the debounce and
result to the current workspace, retains the search on return and shows
keyboard-selectable names, handles and player numbers with themed highlights.

Ordinary inbox previews could not distinguish a first deposit request from
a message claiming to be one. The personal inbox now reads authenticated
recipient receipts, verifies the peer and original message and opens the
existing conversation through its authorized resolver. Reply choices only
fill an empty draft. Existing pins and read receipts remain authoritative.
The Messenger deposit threads and typed text tests guard these boundaries,
including spoofed metadata, blocked peers, duplicate requests and contrast.

## 2026-12-29 Critical alerts

Official messages disable the ordinary action menu. Only structured incidents
and routed reports had their own Delete button. MessageBubble now gives
received critical_page and chip_dump_review alerts from the verified sender
the same account-only Delete. messenger-reliability-incident-controls.test.mjs
renders both kinds and rejects spoofed, temporary and deleted messages.

## 2026-12-29 Critical alerts in the dock and inbox

The dock rendered plain official alerts separately. The inbox used a shared
preview even when the account had hidden the message. An empty list of
confirmed hides also fell back to every requested ID. Both views now share
the sender, kind and receipt checks. The dock discards stale reads after a
hide. The official preview comes from the latest private page for that
recipient and clears when unavailable. messenger-reliability-incident-controls
covers eligibility, denied and partial batches and scoped previews.

## 2026-12-30 · A conversation disappeared while a reply was being written

Three sends returned 404 after a duplicate account was retired. The private
inbox omitted that recipient correctly. The page and dock treated a definitive
refusal like a lost receipt, offered the same request again, and only restored
local copies after a successful history read. An inaccessible thread could
therefore strand the text. New threads and welcome-only threads could also
skip the inbox account check. A separate issue affected long inboxes because
the server searched for one authorized thread after the gateway capped rows.

Check the inbox account restriction when starting or resolving an empty or
welcome-only DM. Filter the private reader by conversation before the row
limit for individual authorization. Keep refusals with the local operation
across tabs and reloads. Keep transport failures retryable with the same ID.
Unconfirmed Messages gives the original sender access to the saved text
without opening the old conversation. No destination changes automatically.

The send-operation, workspace and account-id route tests exercise these cases.
The send browser fixture checks the refused reply after returning to the inbox,
a lost response, one explicit retry and a realtime receipt before HTTP.

## 2026-12-30 · A refused message could not be cleared from the floating chat

Found while finishing the fix above. Taking Retry away from a refused message
was right, but the dock put nothing in its place. The words stayed in the chat
and matched every later send of the same text, so "ok" or a thumbs up refused
once could never be sent there again, even after the block was lifted. It got
in because the inbox was given a Remove for unconfirmed messages and the dock
was not. The dock now has Remove on a refused message only. It sends nothing.
A message whose outcome is unknown keeps its request ID and its Retry.

Guards: `messenger-send-operation.test.mjs` and `messenger-dock.test.mjs`. Club
Arena renders its dock and presses the button in
`tests/components/dockRefusedMessageCanBeRemoved.test.tsx`.

## 2026-12-30 Player eligibility in search

People search queried every profile. Message search also accepted a caller's own
sender ID without a visible profile. An account retained for audit could appear
in both lists. The authenticated search route now uses the listed profile view
for exact and partial matches, including player numbers. Both message search
handlers require a listed sender. Stored conversations remain intact.
`__tests__/listed-players-in-search-and-rankings.test.mjs` exercises both scopes,
the numeric lookup and the exclusion of a hidden sender.

## 2026-12-31 · Header and menu taps did nothing in the installed iPhone app

Messenger declared its own viewport without `viewport-fit=cover`, and kept the
scroll iOS adds for the keyboard. The page was drawn one status bar away from
where taps landed. It got in because the page needed `user-scalable=no` and
replaced the whole declaration to get it. It returns to the top when the keyboard
closes. Seen on a real iPhone 15.

A black gap stayed under the bottom menu after both that fix and removing Messenger's
own viewport, so the viewport was not its cause. iOS lays an installed page out one
status bar short until the page is as tall as the screen (webkit.org/b/313800), and
Messenger is exactly one short screen tall. The document is now at least as tall as
the screen. Focus zoom, the reason for the old viewport, is stopped by 16px boxes.

Guard: `every-hub-page-fills-the-iphone-screen.law.test.mjs`.

## 2027-01-01 · Send Chips and Claim Back worked for one club

**What people saw.** Owners and agents of every club but KINGS CLUB had no chip buttons in a chat.

**Cause.** `messengerChipTransfer.mjs` held KINGS CLUB's id, and the bar was drawn from `kingsManager`, a flag
the inbox route sets for that club's managers. The cashier's own doors never had that limit. It got in because the
feature was asked for by one club and the id was the shortest way to build it.

**Fix.** `fn_messenger_chip_clubs` (Club Arena migration 20270101163320) names the open clubs in which the sender may
send chips to this person. One is used and named; of several the sender chooses, unless the chat or the open club says
which. The form opens on the wallet that holds the chips, agents take back their own ten-minute sends, a refusal says
why, and the Cashier's three-minute duplicate question is asked here too, which this copy never did. The link
on a player's name followed the same day; see below.

**Also fixed.** A send the server refused and closed kept its saved request, so the same amount to the same player was
refused again for good, even after the cause was gone. The saved request is now dropped when the server says it is
closed. Unknown outcomes keep theirs. Club Arena's copy already did this.

**Keep together.** `messengerChipClubs.mjs`, `messengerChipTransfer.mjs` and the two transfer notes match Club Arena's
dock, because both apps share the saved requests in the browser.

Guard: `messenger-chips-in-every-club.test.mjs` presses the buttons. Club Arena proves the doors on production's own
function bodies in `messengerChipsInEveryClub.pg.test.ts`.

## 2027-01-01 · A player's name opened the record for one club

**Cause.** The inbox route put `kingsManager` on every chat of a KINGS CLUB manager, and `dockAccount` wrote that club's
slug into the address. It checked that the viewer managed the club, never that the player was in it.

**Fix.** The name in an open chat opens the record in the club chosen on its chip bar, which asks the server
(`fn_messenger_chip_clubs`) and hands the club up through `onClub`. Club Arena compares that answer with the record page's
own (`ca_club_roster_access`) for every pair of people. `kingsManager` is gone. With no club chosen, and for everybody
else, the name opens the public profile. So does a name in the chat list, which has no chosen club.

Guards: `messenger-dock.test.mjs`, `messenger-chips-in-every-club.test.mjs` and the official-account law.
