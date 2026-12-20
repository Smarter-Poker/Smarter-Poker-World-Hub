-- Tier 2. Onboarding measurement only. No signup, credit or messaging writes.
-- Clicks require a server receipt plus membership of the actual inbox. Keep
-- the first time for each action even across devices or an HTTP retry.
BEGIN;
SET LOCAL lock_timeout='2s';
CREATE TABLE public.arena_onboarding_clicks (
  message_id uuid NOT NULL,
  action text NOT NULL CHECK(action IN ('verify','spin','rewards','help')),
  clicked_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(message_id,action)
);
ALTER TABLE public.arena_onboarding_clicks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.arena_onboarding_clicks FROM PUBLIC,anon,authenticated,service_role;

DO $post$
BEGIN
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid='public.arena_onboarding_clicks'::regclass)
     OR has_table_privilege('authenticated','public.arena_onboarding_clicks','SELECT,INSERT')
     OR has_table_privilege('anon','public.arena_onboarding_clicks','SELECT,INSERT')
  THEN RAISE EXCEPTION 'Unexpected access to click data'; END IF;
END $post$;
COMMIT;
