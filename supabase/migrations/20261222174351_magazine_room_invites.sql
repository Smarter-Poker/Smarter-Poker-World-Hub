-- ═══════════════════════════════════════════════════════════════════════
-- 20261222174351_magazine_room_invites.sql
-- ═══════════════════════════════════════════════════════════════════════
-- TIER:        2                              (additive: one nullable column, one new table)
-- AUTHOR:      Claude (magazine rooms and player stories, 2026-12-22)
-- AFFECTS:     tables: magazine_room_subscriptions (new column poker_venue_id),
--              magazine_room_invite_sends (new)   rls: enabled, service role only
-- IRREVERSIBLE: no
--
-- WHY:
--   Print copies for poker rooms had 0 rows. Two causes. First, the public
--   form (/api/news/magazine-rooms) links a request to its poker_venues row
--   and wrote that INTEGER venue id into magazine_room_subscriptions.venue_id,
--   which is a UUID column. Every request from a room that matched a listed
--   venue failed with 22P02 and answered 500, and the fallback only stripped
--   venue_id for a missing-column error. The venue link now has a column of
--   the right type, poker_venue_id integer; venue_id (uuid) is left as it is.
--   Second, no room was ever invited. Dan approved (2026-12-22) an invite for
--   Club Commander rooms that waits for his approval before going out. Every
--   send is one admin-confirmed request for one room, and each send is
--   recorded here so the same draft never reaches the same room twice.
--
-- HOW (high level):
--   - ADD COLUMN magazine_room_subscriptions.poker_venue_id integer (nullable,
--     no default: constant time) plus a partial index.
--   - CREATE TABLE magazine_room_invite_sends (one row per room per draft),
--     unique (poker_venue_id, draft_hash). RLS on, every role revoked, the
--     service role granted SELECT/INSERT/UPDATE through its own policy. No
--     browser role can read it.
--
-- See .agent/workflows/migration-safety.md for the full protocol.
-- ═══════════════════════════════════════════════════════════════════════

BEGIN;
SET LOCAL lock_timeout = '3s';

-- ─── 1. PRE-FLIGHT ASSERTIONS ─────────────────────────────────────────
DO $pre$
BEGIN
    IF to_regclass('public.magazine_room_subscriptions') IS NULL THEN
        RAISE EXCEPTION 'pre-flight failed: public.magazine_room_subscriptions not found';
    END IF;
    IF to_regclass('public.poker_venues') IS NULL THEN
        RAISE EXCEPTION 'pre-flight failed: public.poker_venues not found';
    END IF;
    IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'magazine_room_subscriptions'
          AND column_name = 'poker_venue_id'
    ) THEN
        RAISE EXCEPTION 'pre-flight failed: magazine_room_subscriptions.poker_venue_id already exists';
    END IF;
    IF to_regclass('public.magazine_room_invite_sends') IS NOT NULL THEN
        RAISE EXCEPTION 'pre-flight failed: public.magazine_room_invite_sends already exists';
    END IF;
END $pre$;

-- ─── 2. THE ACTUAL CHANGES ────────────────────────────────────────────
ALTER TABLE public.magazine_room_subscriptions ADD COLUMN poker_venue_id integer;
COMMENT ON COLUMN public.magazine_room_subscriptions.poker_venue_id IS
    'poker_venues.id (integer) the request was matched to. venue_id is a legacy uuid column and never holds a poker_venues id.';
CREATE INDEX magazine_room_subscriptions_poker_venue_idx
    ON public.magazine_room_subscriptions (poker_venue_id)
    WHERE poker_venue_id IS NOT NULL;

CREATE TABLE public.magazine_room_invite_sends (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    poker_venue_id integer NOT NULL,
    room_name text NOT NULL CHECK (length(room_name) BETWEEN 1 AND 200),
    recipient_email text NOT NULL CHECK (length(recipient_email) BETWEEN 3 AND 254),
    email_source text NOT NULL CHECK (length(email_source) BETWEEN 1 AND 40),
    draft_hash text NOT NULL CHECK (draft_hash ~ '^[0-9a-f]{8,64}$'),
    subject text NOT NULL CHECK (length(subject) BETWEEN 1 AND 300),
    status text NOT NULL DEFAULT 'sending' CHECK (status IN ('sending', 'sent', 'failed')),
    confirmed_by uuid NOT NULL,
    provider_message_id text,
    failure_reason text,
    created_at timestamptz NOT NULL DEFAULT now(),
    sent_at timestamptz,
    CONSTRAINT magazine_room_invite_sends_once UNIQUE (poker_venue_id, draft_hash)
);
COMMENT ON TABLE public.magazine_room_invite_sends IS
    'One row per admin-confirmed print-copy invite to one Club Commander room (Dan, 2026-12-22). Written only by /api/news/magazine-room-invites with the service role.';
CREATE INDEX magazine_room_invite_sends_venue_idx
    ON public.magazine_room_invite_sends (poker_venue_id, created_at DESC);

ALTER TABLE public.magazine_room_invite_sends ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.magazine_room_invite_sends FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE ON TABLE public.magazine_room_invite_sends TO service_role;
-- The service role is the only reader and writer; the policy names that, so the
-- table is not an "RLS enabled, no policy" finding.
CREATE POLICY magazine_room_invite_sends_service
    ON public.magazine_room_invite_sends FOR ALL TO service_role
    USING (true) WITH CHECK (true);

-- ─── 3. POST-APPLY ASSERTIONS ─────────────────────────────────────────
DO $post$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'magazine_room_subscriptions'
          AND column_name = 'poker_venue_id' AND data_type = 'integer'
    ) THEN
        RAISE EXCEPTION 'post-apply failed: poker_venue_id is not an integer column';
    END IF;
    IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.magazine_room_invite_sends'::regclass) THEN
        RAISE EXCEPTION 'post-apply failed: RLS is off on magazine_room_invite_sends';
    END IF;
    IF has_table_privilege('anon', 'public.magazine_room_invite_sends', 'SELECT')
       OR has_table_privilege('authenticated', 'public.magazine_room_invite_sends', 'SELECT')
       OR NOT has_table_privilege('service_role', 'public.magazine_room_invite_sends', 'INSERT') THEN
        RAISE EXCEPTION 'post-apply failed: magazine_room_invite_sends access is wrong';
    END IF;
END $post$;

NOTIFY pgrst, 'reload schema';

COMMIT;
