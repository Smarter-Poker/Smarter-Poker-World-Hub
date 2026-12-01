-- ============================================================================
-- trivia_nightly_invite_once_per_night_index
--
-- WHAT: the idempotency key for the Nightly acquisition pushes. One push_outbox
--   row per (recipient, tag) for event 'trivia_nightly_invite', where the tag is
--   'trivia_nightly_invite:<noon|final_30>:<tournament id>'. A second dispatch in
--   the same window, a retry or a concurrent run cannot enqueue a second push.
--   The dispatcher (trivia_dispatch_nightly_invites_v1) installs in
--   20261201160300_trivia_nightly_acquisition_invites and inserts with
--   ON CONFLICT against this index.
--
-- WHY SEPARATE: table DDL ships alone under the live-table DDL guard; the
--   dispatcher reads the player profile.
-- ============================================================================

BEGIN;
SET LOCAL statement_timeout = '60s';
SET LOCAL lock_timeout = '5s';

CREATE UNIQUE INDEX IF NOT EXISTS push_outbox_trivia_nightly_invite_once
    ON public.push_outbox (recipient_user_id, tag)
    WHERE event = 'trivia_nightly_invite';

COMMIT;
