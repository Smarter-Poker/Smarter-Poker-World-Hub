-- Allow each Arena invite link to bind any number of distinct players.
-- Keep the previous signature for deployed clients. New callers omit p_daily_cap.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

DO $$
BEGIN
    IF to_regprocedure('public.fn_growth_bind_arena_invite(uuid,text,integer)') IS NULL THEN
        RAISE EXCEPTION 'Expected the existing Arena referral function';
    END IF;
END $$;

CREATE OR REPLACE FUNCTION public.fn_growth_bind_arena_invite(
    p_referee uuid,
    p_code text,
    p_daily_cap integer DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $fn$
DECLARE
    v_code text := lower(btrim(COALESCE(p_code, '')));
    v_referrer uuid;
BEGIN
    IF p_referee IS NULL OR v_code !~ '^[a-z0-9]{8}$' THEN
        RETURN jsonb_build_object('ok', false, 'reason', 'invalid_code');
    END IF;

    SELECT user_id INTO v_referrer FROM public.arena_invite_codes WHERE code = v_code;
    IF v_referrer IS NULL THEN
        RETURN jsonb_build_object('ok', false, 'reason', 'unknown_code');
    END IF;
    IF v_referrer = p_referee THEN
        RETURN jsonb_build_object('ok', false, 'reason', 'self_referral');
    END IF;

    -- Elect one inviter per new account, including simultaneous competing links.
    INSERT INTO public.arena_invites (referrer_id, referee_id, code, status)
    VALUES (v_referrer, p_referee, v_code, 'pending')
    ON CONFLICT (referee_id) DO NOTHING;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('ok', false, 'reason', 'already_referred');
    END IF;
    RETURN jsonb_build_object('ok', true, 'reason', 'accepted', 'referrer_id', v_referrer);
END
$fn$;

REVOKE ALL ON FUNCTION public.fn_growth_bind_arena_invite(uuid,text,integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_growth_bind_arena_invite(uuid,text,integer) TO service_role;
NOTIFY pgrst, 'reload schema';
COMMIT;
