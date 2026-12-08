# 2026-12-05: fewer database requests from the World Hub messenger and badges

Part of the Supabase cost programme. Every API request costs database time and a
gateway log line (log ingestion is billed).

## What was measured (edge logs, World Hub server = `node` from Amazon)

2026-12-05 23:00-23:10 UTC, ~7,100 World Hub requests in ten minutes:
`fn_get_user_conversations` 1,170, `accounting_conversations` 693, `clubs` 669,
`club_members` 646, `fn_ca_player_session_live` 593, `social_pages` 586,
`fn_club_notice_unread_counts` 563, `social_conversations` 343,
`messenger_conversation_state` 205 (one per dock or feed read), header-stats
reads ~135. Peaks reached 24,000-27,000 per ten minutes while the owner account
(six clubs, ~5,950 threads) used Messenger.

A Club Arena post-deploy test account (`PostDeploy…`) produced roughly half of
the steady messenger load (up to 900 `club_members` reads per five minutes),
because every page load mounts the dock and badge.

## Causes and fixes

1. **Every keyset read asked once more after a short page** (`pages()` in
   `src/lib/messengerWorkspace.mjs`). A short page now ends the read. The
   gateway cap is 1,000 rows (largest Content-Range seen `0-999`), above
   `PAGE_ROWS` (200); pinned by test.
2. **The dock and the main inbox asked `fn_club_notice_unread_counts` once per
   club.** One call now covers all clubs (the unread summary already did this).
3. **The dock re-read the whole inbox for every trigger**: twice per mount
   (immediately and on SUBSCRIBED), on every focus, on every incoming message,
   and in hidden tabs. `src/lib/messenger/refreshGate.mjs` allows one read in
   flight plus one trailing read, defers all reads while the tab is hidden and
   runs one catch-up on return. The first read waits for the subscription
   (fallback 3 s). A focus without a hidden period reads only if something was
   deferred.
4. **The unread badge polled `get-header-stats` every 30 s per visible tab.**
   It now refreshes on events: the existing `notifications` realtime channel,
   a same-tab `sp:messenger-activity` event from the dock's existing
   `social_messages` listener (no new subscription), cross-tab broadcasts and
   tab return. A 120 s drift check remains for activity no event reports; it
   never runs in a hidden tab or after 10 minutes without input.
5. **The Messenger page polled its inbox every 30 s in hidden tabs**, and a tab
   return reloaded twice (focus + visibilitychange). Hidden tabs now skip the
   poll; one return reloads once.

Per-call cost on the test fixture (4 clubs): unread summary 27 -> 19 requests,
dock 36 -> 25, feed 41 -> 30 (6 clubs: 35 -> 25, 48 -> 33, 55 -> 40).

Pinned by `__tests__/messenger-request-volume.test.mjs` (in the Build Safety
Gate's messenger step).
