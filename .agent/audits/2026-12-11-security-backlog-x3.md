# 2026-12-11 Security backlog, lane X3

Follows `.agent/audits/2026-12-10-storage-buckets-and-service-role-overuse.md`
(lane W3-A) and #3899 (lane W3-B). Stacked on #3899's branch because item 7
edits the routes it changed. Database half: Club Arena migration
`20261211141644` (needs installing BEFORE this PR merges: bbj and
union-invoice call two functions it creates, and new bankroll and Messenger
uploads need its bucket and MIME types). Commander half: Commander PR on the
same branch name (cage second factor).

## Fixed

1. **Main Messenger attachments are private.** `pages/hub/messenger.js` and
   the dock (`MessengerChat.jsx`) uploaded through `/api/social/upload-url`
   into the PUBLIC `social-media` bucket (`messages/<uid>/`) and stored the
   public URL. `upload-url` now takes `bucket: 'messenger_media'` with a
   `conversationId`, gives a token only to a participant (the same two tables
   the storage policy reads), files the object under the conversation and
   returns `storedUrl`, the authenticated storage address. Every renderer
   (MessageBubble, dock media and voice, the Conversation Info drawer and its
   viewer, ClubArenaMessenger) draws through `useMessageAttachmentSrc`, which
   signs a private address with the reader's session.
   Old attachments (7 objects in `social-media/messages/` on 2026-12-11) were
   not moved or deleted. Readers get them through
   `POST /api/messenger/attachment-url`, which signs for five minutes only for
   a participant of a conversation holding a message that names the object
   (and `authorizeMessengerConversation` passes). The app no longer renders
   their permanent address. **Residual:** the bucket is public, so those 7
   objects still answer at their exact old public URL to anyone who already
   has it; removing that needs moving or deleting them, which is the owner's
   call (they cannot be listed: no SELECT policy covers `messages/`).
   NoticeBoard attachments now use folder `notices` (they are club-wide, not
   conversation attachments, and stay in social-media).
2. **Bankroll files are private.** `receiptStorage` uploads to
   `bankroll-private` (owner-only rules) and stores the authenticated address;
   every surface that shows or opens one signs it (`BankrollFile.jsx`:
   DealerVault, SavedReceipts, TokeTracker, ReceiptScanner, scanner sheet,
   Tax and Dashboard sections, TaxReportPanel). The tax packet PDF links a
   week-long signed address, only for files under the caller's own folder.
   Delete and data-export ownership read both address forms. **Residual:** 6
   older receipts stay in public `user-media/<uid>/bankroll/` (not moved).
3. **upload-url folder.** The server picks `<folder>/<caller>/<file>` with the
   folder from an allowlist (photos, videos, audio, avatars, club-posts,
   messenger-wallpapers, notices, reels, social-pages, stories, thumbnails,
   video-covers); anything else is 400. Every caller in the tree was checked.
4. **MediaUploadService** (uploads to `social-media-images` /
   `social-media-videos`, which do not exist; imported by nothing) is removed.
   The stub `fn_create_media_upload` (service-role only) is left in the
   database.
5. **Service role -> caller token** (policies read 2026-12-11):
   `poker/checkins/streak` (venue_checkins), `video/transcode-status`
   (social_posts, author reads own), `live/heartbeat` (live_streams, "Users can
   update own streams"; the guard trigger allows preview_updated_at),
   `live/leave-stream` (live_viewers, "Users can leave streams"). Added to
   `caller-owned-routes-act-as-the-caller`.
   **Kept on the service role, with reason:** `auth/mfa/check-trusted`,
   `auth/mfa/send-code` (authenticated has no SELECT on user_mfa_factors, by
   design); `email/send-verification`, `messenger/insert-missed-call-notification`,
   `training/drill-pack` (read `profiles` columns whose browser grants are
   restricted, and the missed-call route writes another account's
   notification); `training/academy/assessment` (catalogue helpers, policies
   not established for every table); `hendonmob/sync` (sync tables have no
   per-user policy); the assistant leak aggregate and the Sandbox live-play
   gate (cross-account aggregates / entitlement reads).
7. **Actor attribution.** `/api/club-arena/bbj` configure wrote
   `clubs.bbj_enabled` with the service role, so the settings audit trigger
   (which keys on `auth.uid()`) recorded nothing; it now calls
   `fn_ca_set_club_bbj_enabled_as(actor, club, enabled)` (change + audit_trail
   row, one transaction) and reports a failed write instead of answering
   success. `/api/club-arena/union-invoice` issue/send by a signed-in lead calls
   `fn_union_issue_weekly_invoices_as(actor, ...)`; the scheduled run keeps the
   original. The other #3899 routes already pass the actor
   (`union-wallet` p_created_by, `spin-activation` p_actor, `anti-cheat`
   triggered_by / reviewed_by, `union-application` reviewed_by plus the
   operator audit).

## Proof

`__tests__/security-backlog-x3.test.mjs` (15 cases; 8 route cases fail with
`ROUTE_SOURCE_REF=origin/<#3899 branch>`, the source pins fail on that tree by
construction). `caller-owned-routes-act-as-the-caller` 31/31. 97 other test
files that reference a touched file pass; `club-notice-board-postgres` needs
PostgreSQL 17 and fails the same way on the base.
