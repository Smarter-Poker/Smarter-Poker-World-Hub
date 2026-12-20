-- TIER: 2. Private delivery evidence. Access through purpose-specific functions only.
-- Keep all admissions, including genuine rejoin events, with lookup indexes for
-- current event, targeted refresh, participant retry and recent diagnostics.
BEGIN;
SET LOCAL lock_timeout='2s';
-- Legacy receipts keep a single sentinel epoch, including dismissed/expired rows.
-- A new active row or pending approval receives a fresh immutable admission UUID.
CREATE TABLE public.club_join_admissions (
  club_id uuid NOT NULL, member_user_id uuid NOT NULL, admission_id uuid NOT NULL DEFAULT gen_random_uuid(),
  confirmed_at timestamptz NOT NULL DEFAULT clock_timestamp(), closed_at timestamptz,
  inviter_id uuid, admin_requested boolean NOT NULL DEFAULT false,
  reason text NOT NULL DEFAULT 'no_attribution', PRIMARY KEY(club_id,member_user_id,admission_id)
);
CREATE UNIQUE INDEX club_join_open_admission ON public.club_join_admissions(club_id,member_user_id)
 WHERE closed_at IS NULL;
CREATE INDEX club_join_recent ON public.club_join_admissions(confirmed_at DESC);
REVOKE ALL ON TABLE public.club_join_admissions FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.club_join_admissions TO service_role;
ALTER TABLE public.club_join_admissions ENABLE ROW LEVEL SECURITY;
CREATE POLICY join_service_only ON public.club_join_admissions TO service_role USING(true) WITH CHECK(true);

CREATE TABLE public.club_join_deliveries (
  club_id uuid NOT NULL, member_user_id uuid NOT NULL, recipient_user_id uuid NOT NULL,
  admission_id uuid NOT NULL, notification_id uuid NOT NULL UNIQUE,
  recipient_role text NOT NULL CHECK(recipient_role IN ('inviter','agent','super_agent','admin')),
  state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','queued','failed')),
  attempts integer NOT NULL DEFAULT 0 CHECK(attempts>=0),
  created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now(),
  last_attempt_at timestamptz,queued_at timestamptz,last_error text,last_sqlstate text,
  PRIMARY KEY (club_id,member_user_id,recipient_user_id,admission_id),
  CHECK (member_user_id<>recipient_user_id), CHECK ((state='queued')=(queued_at IS NOT NULL)),
  CHECK (state<>'queued' OR (last_error IS NULL AND last_sqlstate IS NULL))
);
CREATE INDEX club_join_member_history ON public.club_join_deliveries(member_user_id,created_at DESC);
REVOKE ALL ON TABLE public.club_join_deliveries FROM PUBLIC,anon,authenticated,service_role;
ALTER TABLE public.club_join_deliveries ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON TABLE public.club_join_deliveries TO service_role;
CREATE POLICY join_receipt_service ON public.club_join_deliveries FOR SELECT TO service_role USING(true);
-- At most one generic email per account per minute. No mailbox or
-- player information stored in the queue, even for declined attempts.
CREATE TABLE public.club_join_email_receipts(
  notification_id uuid PRIMARY KEY, recipient_id uuid NOT NULL,
  slot timestamptz NOT NULL, UNIQUE(recipient_id,slot),
  status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','sending','sent','failed','skipped')),
  claim uuid, attempts integer NOT NULL DEFAULT 0, next_attempt timestamptz NOT NULL DEFAULT now(),
  reason text, provider_id text
);
ALTER TABLE public.club_join_email_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.club_join_email_receipts FROM public, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.club_join_email_receipts TO service_role;
CREATE POLICY join_email_service ON public.club_join_email_receipts FOR SELECT TO service_role USING(true);
CREATE INDEX club_join_email_due ON public.club_join_email_receipts(next_attempt,notification_id)
  WHERE status IN ('pending','sending');

DO $check$
BEGIN
 IF EXISTS (SELECT FROM pg_class WHERE oid IN ('public.club_join_deliveries'::regclass,'public.club_join_admissions'::regclass,
      'public.club_join_email_receipts'::regclass) AND (NOT relrowsecurity OR has_table_privilege('anon',oid,'SELECT')
      OR has_table_privilege('authenticated',oid,'SELECT'))) THEN RAISE EXCEPTION 'private receipts exposed'; END IF;
END $check$;
COMMIT;
