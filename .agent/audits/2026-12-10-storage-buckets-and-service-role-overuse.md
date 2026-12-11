# 2026-12-10 Storage buckets and service-role overuse (security swarm lane W3-A)

Read-only evidence: production `storage.buckets`, `pg_policies` (schemas
`storage` and `public`), `storage.objects` (counts, MIME types and name shapes
only; no object was downloaded), and the upload code of World Hub, Club Arena
and Club Commander.

## Part 1: Supabase Storage

### Fixed (Club Arena migration 20261211030014, needs installing; native proof
`tests/sql/storage-uploads-2026-12-10/run.sh`, 34 cases, 18 of 19 restricted
cases open before, 0 failures after)
- `Authenticated upload to allowlisted buckets` let any signed-in account
  INSERT any name in avatars, live-recordings, social-media, stories, uploads
  and user-media. Policies are OR'ed, so it cancelled every per-folder rule.
  Dropped; each bucket keeps one folder-scoped INSERT rule.
- `authenticated_update_own_objects` and `uploads_authenticated_update`: an
  owner could rename (move) an object into another account's folder or another
  bucket. Every UPDATE rule now asks the bucket's folder rule of the new row.
- `social_media_upload_own`, `uploads_authenticated_insert`,
  `club logos authenticated insert` / `owner update` checked the bucket only.
- `magazine_assets_public_read`, `ad creatives public read`: anon could LIST
  both buckets (unpublished issues, unapproved creatives). Dropped; objects stay
  public by URL.
- Bucket settings: avatars images only (was any type, e.g. HTML/SVG on our
  storage domain); social-media no longer accepts image/svg+xml; messenger_media
  takes the voice types the messenger records. Sizes are NOT lowered:
  build-safety-gate CHECK 7 pins the seven video-capable buckets at the 50 GB
  tier, so lowering them is a separate decision (the folder rules, not the
  size, are what stop strangers writing there).

### Fixed (World Hub, this branch)
- Sandbox share image wrote `social-media/sandbox/hand-*.png` (no account
  folder): now `sandbox/<uid>/`.
- ClubArenaMessenger drag-and-drop attachments went to the PUBLIC `uploads`
  bucket and voice notes through `/api/social/upload-url` to the PUBLIC
  `social-media` bucket. Both now upload to the private `messenger_media`
  bucket under the conversation and store the path (signed on read).

### Not fixed (backlog, with reason)
1. Main messenger (`pages/hub/messenger.js`, dock `MessengerChat.jsx`,
   `NoticeBoard.jsx`) still uploads attachments through `/api/social/upload-url`
   with folder `messages` into the PUBLIC social-media bucket
   (`social-media/messages/<uid>/...`, about 1 in 10 of that bucket's names).
   Moving them to messenger_media needs conversation-scoped paths and signed
   rendering in three message renderers and the fitted-image helpers; too wide
   for this lane. Existing objects stay public until migrated.
2. `user-media/<uid>/bankroll/*` (bankroll receipts) sit in a PUBLIC bucket.
   Needs a private bucket plus signed URLs in the bankroll pages.
3. `player-photos` (public) has no browser INSERT rule, so PlayerNotes photo
   upload fails today. Left closed: photos of opponents belong in a private
   bucket; rebuild it that way rather than opening a public write.
4. `/api/social/upload-url` accepts a client `folder` with no character
   allowlist; a folder containing `/` shifts the path (the account id stays in
   it). Constrain to `[a-z-]+`.
5. Server-written public buckets with no MIME allowlist (assets, club-logos,
   custom-avatars, gto-panels, images, media, public-transfer 50 GB,
   series-logos, social-images, social-videos, user-avatars, user-covers,
   venue-logos): no browser role can write them, so not free hosting today;
   add allowlists as defence in depth once each writer's types are listed.
6. `MediaUploadService` uploads to buckets that do not exist
   (`social-media-images`, `social-media-videos`, from fn_create_media_upload):
   dead or broken path; delete or repoint.
7. `club assets public read` kept: the club-card upsert by a second staff
   member reads the existing row through it. Narrow it to club-cards with
   fn_ca_can_write_club_art once that upsert is moved server-side.

## Part 2: service-role overuse in World Hub API routes

### Converted to the caller's token (`src/lib/server/callerSupabase.js`,
publishable key + caller bearer; RLS checked in pg_policies 2026-12-10, each
table has an `auth.uid() = user_id` rule for the command used)
notifications/mark-read, mark-seen, delete, unread-count (notifications,
personal_notifications security_invoker view); auth/sessions/list, revoke
(user_sessions); geeves/conversations; live-help/conversations,
get-conversation; assistant/stats (user_assistant_stats, sandbox_sessions,
ca_hand_facts); sandbox/_routes coach-accuracy, macro-analysis, saved-hands,
session-stats, sessions (sandbox_coach_results, sandbox_coach_accuracy
invoker view, sandbox_saved_hands, sandbox_sessions); gto/get-weak-spots,
generate-adaptive; training/analytics, coaching-summary, diagnostic,
get-progress, get-sessions, gto-reports, leak-review-queue, recommendations
(training_sessions, training_answers, training_attempts, training_progress,
training_level_history, training_tool_records). 25 routes. Pinned by
`__tests__/caller-owned-routes-act-as-the-caller.test.mjs` (fails before on 25).

### Backlog (service role still used for caller-owned data)
- auth/mfa/check-trusted, auth/mfa/send-code: `authenticated` has no SELECT on
  user_mfa_factors (deliberate); keep service, or add a definer reader.
- email/send-verification, messenger/insert-missed-call-notification,
  training/drill-pack: read `profiles`, whose browser column grants are
  restricted; convert after checking the exact columns.
- training/academy/assessment: helpers read course catalogue tables; convert
  after reading their policies.
- live/heartbeat, live/leave-stream, hendonmob/sync: write live/stream and
  sync tables; read their UPDATE policies first.
- poker/checkins/streak (venue_checkins is public-read anyway), video/
  transcode-status (social_posts).
- assistant/stats leak aggregate (`readLeakStatsAggregate`) and the sandbox
  live-play gate (`checkSandboxAccess`) still read through the service role.
- A broader sweep: about 390 non-admin/non-cron routes import the service key;
  the heuristic used here (every query filtered by the caller's id, no RPC, no
  storage, no money words) found 36, of which 25 were converted.
