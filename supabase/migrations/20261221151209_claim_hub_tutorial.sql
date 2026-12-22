-- TIER: 2. AUTHOR: Codex. IRREVERSIBLE: no.
-- AFFECTS: Service-only claim RPC and activation of the tutorial cutoff.
-- WHY: Cleared browser storage, parallel tabs and direct club links cannot
-- determine whether this player has already received a tour.
-- HOW: One receipt per account and world. Poker uses the existing first
-- sign-in counter, while Training and Social use their own first visits.
-- No writes to auth, login counts, profiles, rewards or invitations.
-- @live-proof: to_regprocedure('public.claim_hub_tutorial(uuid,text)') IS NOT NULL
BEGIN;
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '8s';

DO $pre$
BEGIN
  IF to_regclass('public.hub_tutorial_launch') IS NULL
     OR to_regclass('public.hub_tutorial_claims') IS NULL
     OR to_regclass('smarter_private.player_login_counts') IS NULL
     OR to_regclass('auth.users') IS NULL
     OR EXISTS (SELECT FROM pg_proc WHERE pronamespace = 'public'::regnamespace
                AND proname = 'claim_hub_tutorial') THEN
    RAISE EXCEPTION 'Hub tutorial prerequisites changed';
  END IF;
END $pre$;

INSERT INTO public.hub_tutorial_launch VALUES (true, clock_timestamp());

-- Only the server may supply an identity after authenticating the live session.
CREATE FUNCTION public.claim_hub_tutorial(p_user_id uuid, p_world text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, extensions
AS $fn$
BEGIN
  IF p_user_id IS NULL OR p_world IS NULL OR p_world NOT IN ('poker','training','media') THEN
    RETURN false;
  END IF;

  IF p_world = 'poker' THEN
    -- Lock only the counter. Recheck it if a concurrent sign-in has advanced
    -- it, without taking a row lock on auth.users. Measure from sign-in, not
    -- account creation: an email code may have been confirmed much later.
    -- record_player_login groups quick successive auth events into one login.
    PERFORM 1 FROM smarter_private.player_login_counts AS l
      JOIN auth.users AS u ON u.id = l.user_id
      JOIN public.hub_tutorial_launch AS launch ON launch.singleton
     WHERE l.user_id = p_user_id
       AND u.created_at >= launch.activated_at
       AND u.is_anonymous IS FALSE AND u.deleted_at IS NULL
       AND l.logins = 1
       AND l.last_sign_in_at = u.last_sign_in_at
       AND l.last_sign_in_at >= u.created_at
       AND l.last_sign_in_at > statement_timestamp() - interval '30 minutes'
       AND l.last_sign_in_at <= statement_timestamp()
     FOR SHARE OF l;
  ELSE
    PERFORM 1 FROM auth.users
     WHERE id = p_user_id AND is_anonymous IS FALSE AND deleted_at IS NULL
       AND last_sign_in_at <= statement_timestamp();
  END IF;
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
     OR NOT EXISTS (SELECT FROM public.hub_tutorial_launch WHERE singleton)
     OR public.claim_hub_tutorial(NULL, 'poker') IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'Hub tutorial RPC access or activation invalid';
  END IF;
END $post$;
NOTIFY pgrst, 'reload schema';
COMMIT;
