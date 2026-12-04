-- ═══════════════════════════════════════════════════════════════════════
-- 20261203083000_weekly_hand_breakdown_email.sql
-- ═══════════════════════════════════════════════════════════════════════
-- TIER:        2
-- AUTHOR:      cursor weekly retention email
-- AFFECTS:     tables: email_preferences, weekly_hand_sends. rls: both.
-- IRREVERSIBLE: no
--
-- WHY:
--   The Weekly Hand Breakdown is a retention email for signed-up accounts.
--   They are opted in until they unsubscribe. This stores that choice and a
--   send log so the Tuesday job cannot deliver the same ISO week twice.
--   A missing email_preferences row means opted in. The application reads
--   that absence; this migration does not backfill a row per account.
--
-- HOW (high level):
--   - email_preferences.weekly_hand_breakdown defaults true.
--   - Owners can read and update their own row. Anon cannot.
--   - weekly_hand_sends is service-role only. One row per user per week.
-- ═══════════════════════════════════════════════════════════════════════

BEGIN;

DO $$
BEGIN
    IF to_regclass('public.email_preferences') IS NOT NULL THEN
        RAISE EXCEPTION 'pre-flight failed: public.email_preferences already exists';
    END IF;
    IF to_regclass('public.weekly_hand_sends') IS NOT NULL THEN
        RAISE EXCEPTION 'pre-flight failed: public.weekly_hand_sends already exists';
    END IF;
END $$;

CREATE TABLE public.email_preferences (
    user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    weekly_hand_breakdown boolean NOT NULL DEFAULT true,
    unsubscribed_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.weekly_hand_sends (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL,
    week_key text NOT NULL CHECK (week_key ~ '^[0-9]{4}-W[0-9]{2}$'),
    content_slug text NOT NULL CHECK (char_length(content_slug) BETWEEN 1 AND 80),
    status text NOT NULL CHECK (status IN ('pending', 'sent')),
    resend_id text,
    sent_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (user_id, week_key)
);

CREATE INDEX weekly_hand_sends_week_status ON public.weekly_hand_sends (week_key, status);

ALTER TABLE public.email_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.weekly_hand_sends ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.email_preferences, public.weekly_hand_sends FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE ON public.email_preferences TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.email_preferences TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.weekly_hand_sends TO service_role;

CREATE POLICY email_preferences_select_own ON public.email_preferences
    FOR SELECT TO authenticated
    USING (user_id = (SELECT auth.uid()));

CREATE POLICY email_preferences_insert_own ON public.email_preferences
    FOR INSERT TO authenticated
    WITH CHECK (user_id = (SELECT auth.uid()));

CREATE POLICY email_preferences_update_own ON public.email_preferences
    FOR UPDATE TO authenticated
    USING (user_id = (SELECT auth.uid()))
    WITH CHECK (user_id = (SELECT auth.uid()));

DO $$
BEGIN
    IF to_regclass('public.email_preferences') IS NULL
        OR to_regclass('public.weekly_hand_sends') IS NULL
        OR NOT EXISTS (
            SELECT 1 FROM pg_class
            WHERE oid = 'public.email_preferences'::regclass AND relrowsecurity
        )
        OR NOT EXISTS (
            SELECT 1 FROM pg_class
            WHERE oid = 'public.weekly_hand_sends'::regclass AND relrowsecurity
        )
        OR has_table_privilege('anon', 'public.email_preferences', 'SELECT')
        OR has_table_privilege('anon', 'public.weekly_hand_sends', 'SELECT')
        OR has_table_privilege('authenticated', 'public.weekly_hand_sends', 'SELECT')
        OR NOT has_table_privilege('authenticated', 'public.email_preferences', 'SELECT')
        OR NOT has_table_privilege('authenticated', 'public.email_preferences', 'UPDATE')
        OR NOT has_table_privilege('service_role', 'public.weekly_hand_sends', 'INSERT')
        OR NOT has_table_privilege('service_role', 'public.email_preferences', 'UPDATE')
        OR NOT EXISTS (
            SELECT 1 FROM pg_policies
            WHERE schemaname = 'public'
              AND tablename = 'email_preferences'
              AND policyname = 'email_preferences_update_own'
        )
    THEN
        RAISE EXCEPTION 'post-apply assertion failed: weekly hand email storage';
    END IF;
END $$;

COMMIT;

-- ROLLBACK (paste as a new migration if this feature is removed):
-- BEGIN;
-- DROP TABLE IF EXISTS public.weekly_hand_sends;
-- DROP TABLE IF EXISTS public.email_preferences;
-- COMMIT;
