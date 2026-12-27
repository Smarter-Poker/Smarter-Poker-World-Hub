-- ═══════════════════════════════════════════════════════════════════════
-- 20261227192500_weekly_games_digest.sql
-- ═══════════════════════════════════════════════════════════════════════
-- TIER:        2
-- AUTHOR:      cursor growth weekly games
-- AFFECTS:     tables: weekly_games_subscriptions, weekly_games_sends. rls: both.
-- IRREVERSIBLE: no
--
-- WHY:
--   Players and logged-out visitors opt in to a weekly digest of nearby
--   room tournaments and public home games. A dedicated table holds the
--   city, radius, and double opt-in state so profiles is not altered.
--   Only confirmed rows are mailed. weekly_games_sends records one row
--   per subscription per ISO week so a retry cannot send twice.
--
-- HOW (high level):
--   - Create both tables with RLS enabled in this migration.
--   - REVOKE ALL from PUBLIC, anon, authenticated, and service_role,
--     then GRANT only the operations the server routes need to service_role.
--   - No CREATE OR REPLACE FUNCTION.
-- ═══════════════════════════════════════════════════════════════════════

BEGIN;

DO $$
BEGIN
    IF to_regclass('public.weekly_games_subscriptions') IS NOT NULL THEN
        RAISE EXCEPTION 'pre-flight failed: public.weekly_games_subscriptions already exists';
    END IF;
    IF to_regclass('public.weekly_games_sends') IS NOT NULL THEN
        RAISE EXCEPTION 'pre-flight failed: public.weekly_games_sends already exists';
    END IF;
END $$;

CREATE TABLE public.weekly_games_subscriptions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    email text NOT NULL CHECK (char_length(email) BETWEEN 3 AND 254),
    user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
    city text NOT NULL CHECK (char_length(city) BETWEEN 1 AND 80),
    state text CHECK (state IS NULL OR char_length(state) BETWEEN 2 AND 40),
    latitude double precision NOT NULL,
    longitude double precision NOT NULL,
    radius_miles integer NOT NULL CHECK (radius_miles IN (10, 25, 50, 100)),
    status text NOT NULL CHECK (status IN ('pending', 'confirmed', 'unsubscribed')),
    confirm_token_hash text,
    confirm_expires_at timestamptz,
    confirmed_at timestamptz,
    unsubscribed_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (email)
);

CREATE INDEX weekly_games_subscriptions_status ON public.weekly_games_subscriptions (status);
CREATE INDEX weekly_games_subscriptions_user ON public.weekly_games_subscriptions (user_id);

CREATE TABLE public.weekly_games_sends (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    subscription_id uuid NOT NULL REFERENCES public.weekly_games_subscriptions(id) ON DELETE CASCADE,
    week_key text NOT NULL CHECK (week_key ~ '^[0-9]{4}-W[0-9]{2}$'),
    status text NOT NULL CHECK (status IN ('pending', 'sent')),
    resend_id text,
    sent_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (subscription_id, week_key)
);

CREATE INDEX weekly_games_sends_week_status ON public.weekly_games_sends (week_key, status);

ALTER TABLE public.weekly_games_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.weekly_games_sends ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.weekly_games_subscriptions, public.weekly_games_sends FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE ON public.weekly_games_subscriptions TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.weekly_games_sends TO service_role;

DO $$
BEGIN
    IF to_regclass('public.weekly_games_subscriptions') IS NULL
        OR to_regclass('public.weekly_games_sends') IS NULL
        OR NOT EXISTS (
            SELECT 1 FROM pg_class
            WHERE oid = 'public.weekly_games_subscriptions'::regclass AND relrowsecurity
        )
        OR NOT EXISTS (
            SELECT 1 FROM pg_class
            WHERE oid = 'public.weekly_games_sends'::regclass AND relrowsecurity
        )
        OR has_table_privilege('anon', 'public.weekly_games_subscriptions', 'SELECT')
        OR has_table_privilege('authenticated', 'public.weekly_games_subscriptions', 'SELECT')
        OR has_table_privilege('anon', 'public.weekly_games_sends', 'SELECT')
        OR has_table_privilege('authenticated', 'public.weekly_games_sends', 'SELECT')
        OR NOT has_table_privilege('service_role', 'public.weekly_games_subscriptions', 'INSERT')
        OR NOT has_table_privilege('service_role', 'public.weekly_games_sends', 'INSERT')
    THEN
        RAISE EXCEPTION 'post-apply assertion failed: weekly games digest storage';
    END IF;
END $$;

COMMIT;

-- ROLLBACK (paste as a new migration if this feature is removed):
-- BEGIN;
-- DROP TABLE IF EXISTS public.weekly_games_sends;
-- DROP TABLE IF EXISTS public.weekly_games_subscriptions;
-- COMMIT;
