-- TIER: 2. No live table is altered. Keep the service-only data store independent of profile-reading functions.
-- @live-proof: to_regclass('public.organizer_invitations') IS NOT NULL
-- ROLLBACK: after removing dependent functions, only if empty
-- BEGIN;
-- DROP TABLE public.organizer_invitations;
-- COMMIT;
BEGIN;
SET LOCAL lock_timeout='3s';
CREATE TABLE public.organizer_invitations (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), request_id uuid UNIQUE NOT NULL,
 kind text NOT NULL CHECK(kind IN ('venue','group','import','lead','social')),
 target_id text NOT NULL, email text NOT NULL CHECK(email=lower(btrim(email))),
 proof_hash text UNIQUE CHECK(proof_hash ~ '^[0-9a-f]{64}$'),
 issued_by uuid NOT NULL, evidence text NOT NULL CHECK(length(evidence) BETWEEN 10 AND 500),
 issued_at timestamptz NOT NULL DEFAULT now(), expires_at timestamptz NOT NULL DEFAULT now()+interval '7 days',
 revoked_at timestamptz, revoked_by uuid, accepted_at timestamptz, accepted_by uuid,
 contact_name text, contact_phone text, listing jsonb NOT NULL, claim_id uuid,
 started_at timestamptz, completed_venue_id integer, completed_at timestamptz,
 CHECK (accepted_by IS DISTINCT FROM issued_by),
 CHECK ((accepted_at IS NULL)=(accepted_by IS NULL)),
 CHECK ((revoked_at IS NULL)=(revoked_by IS NULL)),
 CHECK (revoked_at IS NULL OR accepted_at IS NULL),
 CHECK ((proof_hash IS NOT NULL)=(revoked_at IS NULL AND accepted_at IS NULL)),
 CHECK (started_at IS NULL OR accepted_at IS NOT NULL),
 CHECK ((completed_at IS NULL)=(completed_venue_id IS NULL)),
 CHECK (completed_at IS NULL OR started_at IS NOT NULL)
);
CREATE UNIQUE INDEX organizer_invite_active ON public.organizer_invitations(kind,target_id) WHERE revoked_at IS NULL;
CREATE INDEX organizer_invite_history ON public.organizer_invitations(kind,target_id,issued_at DESC);
ALTER TABLE public.organizer_invitations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.organizer_invitations FROM PUBLIC,anon,authenticated,service_role;
-- RPCs are the only data path. No browser or service client has direct access.
CREATE POLICY organizer_private ON public.organizer_invitations FOR ALL TO service_role USING (false) WITH CHECK (false);

DO $check$
BEGIN
 IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid='public.organizer_invitations'::regclass)
 OR has_table_privilege('authenticated','public.organizer_invitations','SELECT')
 OR has_table_privilege('anon','public.organizer_invitations','SELECT')
 THEN RAISE EXCEPTION 'Organizer invitations must be private'; END IF;
END $check$;
COMMIT;
