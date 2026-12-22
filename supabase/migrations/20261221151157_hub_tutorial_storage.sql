-- TIER: 2. AUTHOR: Codex. IRREVERSIBLE: no.
-- AFFECTS: Two service-only tables. No changes to existing tables.
-- WHY: Keep cross-device admissions durable without exposing account history.
-- HOW: Store each account/world at most once. The RPC migration activates
-- the launch cutoff and owns the only write path for the application.
-- @live-proof: to_regclass('public.hub_tutorial_claims') IS NOT NULL
BEGIN;
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '8s';

DO $pre$
BEGIN
  IF to_regclass('public.hub_tutorial_launch') IS NOT NULL
     OR to_regclass('public.hub_tutorial_claims') IS NOT NULL THEN
    RAISE EXCEPTION 'Hub tutorial storage already exists';
  END IF;
END $pre$;

-- Use the original installation time, never a browser or later release clock.
CREATE TABLE public.hub_tutorial_launch (
  singleton boolean PRIMARY KEY CHECK (singleton),
  activated_at timestamptz NOT NULL
);
ALTER TABLE public.hub_tutorial_launch ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.hub_tutorial_launch FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.hub_tutorial_launch TO service_role;
CREATE POLICY hub_tutorial_launch_reader ON public.hub_tutorial_launch FOR SELECT TO service_role USING (true);

CREATE TABLE public.hub_tutorial_claims (
  user_id uuid NOT NULL,
  world text NOT NULL CHECK (world IN ('poker','training','media')),
  claimed_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  PRIMARY KEY (user_id, world)
);
ALTER TABLE public.hub_tutorial_claims ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.hub_tutorial_claims FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.hub_tutorial_claims TO service_role;
CREATE POLICY hub_tutorial_claim_reader ON public.hub_tutorial_claims FOR SELECT TO service_role USING (true);

DO $post$
DECLARE
  rel regclass;
BEGIN
  FOREACH rel IN ARRAY ARRAY['public.hub_tutorial_claims'::regclass, 'public.hub_tutorial_launch'::regclass] LOOP
    IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = rel)
       OR EXISTS (SELECT FROM pg_roles WHERE rolname IN ('anon','authenticated')
                  AND has_table_privilege(oid,rel,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE'))
       OR has_table_privilege('service_role',rel,'INSERT,UPDATE,DELETE,TRUNCATE')
       OR NOT has_table_privilege('service_role',rel,'SELECT') THEN
      RAISE EXCEPTION 'Hub tutorial storage access invalid';
    END IF;
  END LOOP;
END $post$;
COMMIT;
