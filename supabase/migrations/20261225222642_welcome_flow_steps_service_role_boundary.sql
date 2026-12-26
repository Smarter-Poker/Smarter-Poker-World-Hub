-- TIER: 2. AUTHOR: Claude. IRREVERSIBLE: no.
-- AFFECTS: grants on public.welcome_flow_steps only.
-- WHY: 20261225220717 granted service_role SELECT and INSERT without first
-- revoking the default grants, so it also held UPDATE, DELETE and TRUNCATE. A
-- first time is never rewritten, so the server needs neither.
-- NEEDS: welcome_flow_steps.
BEGIN;
SET LOCAL lock_timeout = '2s';
REVOKE ALL ON TABLE public.welcome_flow_steps FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT ON TABLE public.welcome_flow_steps TO service_role;
DO $post$
BEGIN
  IF has_table_privilege('service_role', 'public.welcome_flow_steps', 'UPDATE')
     OR has_table_privilege('service_role', 'public.welcome_flow_steps', 'DELETE')
     OR NOT has_table_privilege('service_role', 'public.welcome_flow_steps', 'SELECT')
     OR NOT has_table_privilege('service_role', 'public.welcome_flow_steps', 'INSERT') THEN
    RAISE EXCEPTION 'Welcome flow server access invalid';
  END IF;
END $post$;
COMMIT;
