-- Tier 2 | Codex | append-only join preference history.
-- Only a scope, setting and time are retained. Install the private ledger
-- independently from the RPC that reads membership to authorize changes.
BEGIN;
SET LOCAL lock_timeout='2s';
DO $pre$ BEGIN
 IF to_regclass('public.club_join_preference_events') IS NOT NULL THEN RAISE EXCEPTION 'History exists'; END IF;
END $pre$;
CREATE TABLE public.club_join_preference_events (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL,
 scope text NOT NULL CHECK(scope IN ('global','device','players','club','events')),
 setting text NOT NULL CHECK(length(setting) BETWEEN 1 AND 32),
 changed_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX club_join_preferences_recent ON public.club_join_preference_events(user_id,changed_at DESC);
ALTER TABLE public.club_join_preference_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.club_join_preference_events FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT ON TABLE public.club_join_preference_events TO service_role;
CREATE POLICY join_setting_writer ON public.club_join_preference_events FOR INSERT TO service_role WITH CHECK(true);
CREATE POLICY join_setting_reader ON public.club_join_preference_events FOR SELECT TO service_role USING(true);
DO $post$ BEGIN
 IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid='public.club_join_preference_events'::regclass)
   OR has_table_privilege('anon','public.club_join_preference_events','SELECT,INSERT')
   OR has_table_privilege('authenticated','public.club_join_preference_events','SELECT,INSERT')
   OR has_table_privilege('service_role','public.club_join_preference_events','UPDATE,DELETE')
   THEN RAISE EXCEPTION 'unsafe preference history permissions'; END IF;
END $post$;
COMMIT;
-- ROLLBACK as a separate migration after withdrawing writers. Retain rows.
-- BEGIN;
-- ALTER TABLE public.club_join_preference_events RENAME TO retired_club_join_preference_events;
-- COMMIT;
