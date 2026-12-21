-- Tier 2. Keep the dispatch decision separate from membership, tickets and
-- wallet activity. A lost transport response must never authorize another
-- banner. No endpoint, device key, player name or bearer is stored here.
BEGIN;
SET LOCAL lock_timeout='2s';
DO $pre$ BEGIN
 IF to_regprocedure('public.club_join_alert_eligible(uuid[])') IS NULL OR
    to_regclass('public.club_join_push_attempts') IS NOT NULL OR
    to_regclass('public.club_join_foreground') IS NOT NULL
 THEN RAISE EXCEPTION 'unexpected join delivery schema'; END IF;
END $pre$;
CREATE TABLE public.club_join_push_attempts (
 notification_id uuid NOT NULL, subscription_id uuid NOT NULL, recipient_user_id uuid NOT NULL,
 route text NOT NULL CHECK(route IN ('immediate','scheduled')),
 transport text NOT NULL CHECK(transport IN ('webpush','fcm')),
 rotation_revision bigint NOT NULL, registration_hash bytea NOT NULL, is_backup boolean NOT NULL, single_device boolean NOT NULL,
 started_at timestamptz NOT NULL DEFAULT clock_timestamp(), finished_at timestamptz, opened_at timestamptz,
 display_reserved_at timestamptz, suppressed_reason text, open_hash text,
 outcome text NOT NULL DEFAULT 'unknown' CHECK(outcome IN ('unknown','accepted','expired','rejected')),
 PRIMARY KEY(notification_id,subscription_id)
);
CREATE INDEX club_join_push_by_recipient ON public.club_join_push_attempts(recipient_user_id,started_at DESC);
CREATE TABLE public.club_join_foreground (
 notification_id uuid PRIMARY KEY, recipient_user_id uuid NOT NULL, claimed_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX club_join_foreground_by_recipient ON public.club_join_foreground(recipient_user_id,claimed_at DESC);
ALTER TABLE public.club_join_push_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.club_join_foreground ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.club_join_push_attempts,public.club_join_foreground
 FROM PUBLIC,anon,authenticated,service_role;
CREATE POLICY join_attempts_private ON public.club_join_push_attempts FOR ALL TO anon,authenticated USING(false) WITH CHECK(false);
CREATE POLICY join_foreground_private ON public.club_join_foreground FOR ALL TO anon,authenticated USING(false) WITH CHECK(false);
DO $post$ DECLARE t regclass;
BEGIN
 FOREACH t IN ARRAY ARRAY['public.club_join_push_attempts'::regclass,'public.club_join_foreground'::regclass] LOOP
   IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid=t)
      OR has_table_privilege('anon',t,'SELECT') OR has_table_privilege('authenticated',t,'SELECT')
      THEN RAISE EXCEPTION 'unexpected access to join attempts'; END IF;
 END LOOP;
END $post$;
COMMIT;
-- ROLLBACK after removing dependent RPCs; retain consumed receipts.
-- BEGIN;
-- ALTER TABLE public.club_join_push_attempts RENAME TO retired_club_join_push_attempts;
-- ALTER TABLE public.club_join_foreground RENAME TO retired_club_join_foreground;
-- COMMIT;
