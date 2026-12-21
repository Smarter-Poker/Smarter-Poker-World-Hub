-- TIER: 2. Join follow-up belongs to one admission across recipients.
-- Append-only revisions prevent racing staff from overwriting one another.
-- Keep notes private and separate from player records, messages and alerts.
BEGIN;
SET LOCAL lock_timeout='2s';
DO $pre$
BEGIN
  IF to_regclass('smarter_private.club_join_follow_up_events') IS NOT NULL
    OR to_regprocedure('public.club_join_card_context(uuid,uuid[])') IS NULL
  THEN RAISE EXCEPTION 'pre-flight failed: unexpected follow-up ledger or missing receipt'; END IF;
END $pre$;
CREATE TABLE smarter_private.club_join_follow_up_events (
  club_id uuid NOT NULL, member_user_id uuid NOT NULL, admission_id uuid NOT NULL,
  revision integer NOT NULL CHECK (revision>0),
  operator_id uuid NOT NULL, operation_id uuid NOT NULL, assignee_id uuid,
  status text NOT NULL CHECK(status IN ('open','handling','closed')),
  note text NOT NULL CHECK(char_length(note)<=500),
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK ((status<>'handling' OR assignee_id IS NOT NULL) AND (status<>'open' OR assignee_id IS NULL)),
  PRIMARY KEY (club_id,member_user_id,admission_id,revision),
  UNIQUE(operator_id,operation_id)
);
REVOKE ALL ON TABLE smarter_private.club_join_follow_up_events FROM PUBLIC,anon,authenticated,service_role;
ALTER TABLE smarter_private.club_join_follow_up_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY join_follow_up_private ON smarter_private.club_join_follow_up_events FOR ALL
  TO anon,authenticated USING (false) WITH CHECK (false);
DO $post$
BEGIN
  IF EXISTS (SELECT FROM pg_class WHERE oid='smarter_private.club_join_follow_up_events'::regclass
    AND (NOT relrowsecurity OR has_table_privilege('anon',oid,'SELECT')
      OR has_table_privilege('authenticated',oid,'SELECT') OR has_table_privilege('service_role',oid,'INSERT')))
  THEN RAISE EXCEPTION 'exposed join follow-up ledger'; END IF;
END $post$;
COMMIT;
-- ROLLBACK before activation only. Keep all committed staff history thereafter.
-- BEGIN;
-- DROP TABLE smarter_private.club_join_follow_up_events;
-- COMMIT;
