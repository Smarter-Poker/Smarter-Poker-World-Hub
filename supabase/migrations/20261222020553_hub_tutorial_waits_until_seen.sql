-- TIER: 2. AUTHOR: Claude. IRREVERSIBLE: no.
-- AFFECTS: Body of service-only public.claim_hub_tutorial(uuid,text). No table,
-- grant, signature or receipt changes.
-- WHY: The Poker tour was offered only during login number one and within 30
-- minutes of signing in. A new player who tapped away while it loaded, went
-- straight to a table or came back later was refused forever. On the first day
-- live, new club members had already lost it this way without ever seeing it.
-- HOW: An account created since launch stays eligible until its one receipt
-- exists. The receipt, not the login clock, is what makes the tour play once.
-- Accounts from before launch are still never interrupted.
-- @live-proof: strpos(pg_get_functiondef('public.claim_hub_tutorial(uuid,text)'::regprocedure), 'player_login_counts') = 0
BEGIN;
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '8s';

DO $pre$
BEGIN
  IF to_regclass('public.hub_tutorial_launch') IS NULL
     OR to_regclass('public.hub_tutorial_claims') IS NULL
     OR to_regprocedure('public.claim_hub_tutorial(uuid,text)') IS NULL
     OR (SELECT count(*) FROM pg_proc WHERE pronamespace = 'public'::regnamespace
         AND proname = 'claim_hub_tutorial') <> 1 THEN
    RAISE EXCEPTION 'Hub tutorial prerequisites changed';
  END IF;
END $pre$;

CREATE OR REPLACE FUNCTION public.claim_hub_tutorial(p_user_id uuid, p_world text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, extensions
AS $fn$
BEGIN
  IF p_user_id IS NULL OR p_world IS NULL OR p_world NOT IN ('poker','training','media') THEN
    RETURN false;
  END IF;

  PERFORM 1 FROM auth.users AS u
   WHERE u.id = p_user_id AND u.is_anonymous IS FALSE AND u.deleted_at IS NULL
     AND u.last_sign_in_at <= statement_timestamp()
     -- Training and Social welcome every player on a first visit. Poker is for
     -- accounts created since the tour launched.
     AND (p_world <> 'poker' OR u.created_at >= (
       SELECT launch.activated_at FROM public.hub_tutorial_launch AS launch WHERE launch.singleton));
  IF NOT FOUND THEN RETURN false; END IF;

  INSERT INTO public.hub_tutorial_claims (user_id, world) VALUES (p_user_id, p_world)
  ON CONFLICT (user_id, world) DO NOTHING;
  RETURN FOUND;
END $fn$;
REVOKE ALL ON FUNCTION public.claim_hub_tutorial(uuid,text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.claim_hub_tutorial(uuid,text) TO service_role;

-- @probe-for: public.claim_hub_tutorial
DO $post$
DECLARE
  rpc regprocedure := 'public.claim_hub_tutorial(uuid,text)'::regprocedure;
BEGIN
  IF has_function_privilege('anon',rpc,'EXECUTE')
     OR has_function_privilege('authenticated',rpc,'EXECUTE')
     OR NOT has_function_privilege('service_role',rpc,'EXECUTE')
     OR strpos(pg_get_functiondef(rpc), 'player_login_counts') > 0
     OR public.claim_hub_tutorial(NULL, 'poker') IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'Hub tutorial RPC access or rule invalid';
  END IF;
END $post$;
COMMIT;
