-- TIER: 2. AUTHOR: Claude. IRREVERSIBLE: no.
-- AFFECTS: new table public.welcome_flow_steps.
-- WHY: The new-player screens (CLAUDE.md 10.73) remembered "already seen" only in
-- the browser, so a second device showed them again, and nothing recorded where
-- new players stop. One row per player per step answers both.
-- HOW: The first time each account reaches each step. Written and read only by
-- the server (/api/hub/welcome-progress) after it has authenticated the session.
-- WHY TWO FILES: smarter_private.fn_ca_live_tables_refuse_manual_ddl reads the
-- whole message; the summary function that reads player accounts ships next.
-- @live-proof: to_regclass('public.welcome_flow_steps') IS NOT NULL
BEGIN;
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '8s';

CREATE TABLE public.welcome_flow_steps (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  step text NOT NULL CHECK (step IN (
    'opening', 'tutorial', 'offer', 'welcome_card', 'claim', 'first_stop_card',
    'kings_club', 'training', 'poker_near_me', 'skip')),
  first_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, step)
);
CREATE INDEX welcome_flow_steps_first_at_idx ON public.welcome_flow_steps (first_at);
ALTER TABLE public.welcome_flow_steps ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.welcome_flow_steps FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON public.welcome_flow_steps TO service_role;
COMMENT ON TABLE public.welcome_flow_steps IS
  'First time each new player reached each first-sign-in step. Server only. CLAUDE.md 10.73.';

DO $post$
BEGIN
  IF has_table_privilege('anon', 'public.welcome_flow_steps', 'SELECT')
     OR has_table_privilege('authenticated', 'public.welcome_flow_steps', 'SELECT')
     OR has_table_privilege('authenticated', 'public.welcome_flow_steps', 'INSERT')
     OR NOT has_table_privilege('service_role', 'public.welcome_flow_steps', 'INSERT')
     OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.welcome_flow_steps'::regclass) THEN
    RAISE EXCEPTION 'Welcome flow access invalid';
  END IF;
END $post$;
NOTIFY pgrst, 'reload schema';
COMMIT;
