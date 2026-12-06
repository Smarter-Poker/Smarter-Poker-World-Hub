-- Reddit attribution uses the shared one-time signup award and bankroll challenge.
-- Past growth receipts remain evidence of what was originally paid.
CREATE OR REPLACE FUNCTION public.fn_growth_grant_reddit_welcome(p_user uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE
    v_meta jsonb;
    v_award jsonb;
BEGIN
    IF NOT public.fn_caller_is_engine() THEN
        RAISE EXCEPTION 'Service access required' USING ERRCODE = '42501';
    END IF;
    IF p_user IS NULL THEN
        RETURN jsonb_build_object('granted', false, 'reason', 'invalid');
    END IF;
    SELECT raw_user_meta_data INTO v_meta FROM auth.users WHERE id = p_user;
    IF NOT (COALESCE(v_meta->>'growth_reddit_welcome', '') = '1'
        OR lower(COALESCE(v_meta->>'acquisition_utm_source', '')) = 'reddit'
        OR lower(COALESCE(v_meta->>'promo_code', '')) = 'reddit') THEN
        RETURN jsonb_build_object('granted', false, 'reason', 'not_eligible');
    END IF;

    v_award := public.fn_ca_signup_bonus(p_user);
    IF COALESCE((v_award->>'amount')::numeric, 0) > 25 THEN
        RAISE EXCEPTION 'Signup chip award exceeds 25';
    END IF;
    BEGIN
        INSERT INTO public.user_badges(user_id, badge_key, badge_name, metadata)
        VALUES(p_user, 'reddit_founder', 'Reddit Founder', '{"source":"reddit_welcome"}'::jsonb)
        ON CONFLICT (user_id, badge_key) DO NOTHING;
    EXCEPTION WHEN OTHERS THEN
        RAISE WARNING 'Reddit badge award failed: %', SQLSTATE;
    END;
    RETURN v_award || jsonb_build_object(
        'source', 'reddit_welcome',
        'granted', COALESCE(v_award->>'status' = 'granted', false),
        'duplicate', COALESCE(v_award->>'status' = 'already_claimed', false),
        'reason', v_award->>'status',
        'status', CASE WHEN v_award->>'status' IN ('granted','already_claimed')
                       THEN 'posted' ELSE v_award->>'status' END);
END;
$function$;

REVOKE ALL ON FUNCTION public.fn_growth_grant_reddit_welcome(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_growth_grant_reddit_welcome(uuid) TO service_role;

-- Disable the second payment channel even for a stale server-side caller.
DO $guard$
DECLARE
    v_def text := pg_get_functiondef('public.fn_growth_apply_play_grant(uuid,integer,text,text,uuid,text)'::regprocedure);
    v_old text := $needle$p_source NOT IN ('reddit_welcome', 'arena_referral_referrer', 'arena_referral_referee')$needle$;
BEGIN
    IF strpos(v_def, v_old) = 0 THEN
        RAISE EXCEPTION 'Unexpected growth grant definition';
    END IF;
    EXECUTE replace(v_def, v_old,
        $replacement$p_source IS NULL OR p_source NOT IN ('arena_referral_referrer', 'arena_referral_referee')$replacement$);
END;
$guard$;

ALTER TABLE public.growth_play_chip_grants
    ADD CONSTRAINT growth_no_separate_reddit_signup_payment CHECK (source <> 'reddit_welcome') NOT VALID;

-- Both standard signup paths record the receipt in the same transaction as payment.
ALTER TABLE public.sp_signup_welcome_back_awards
    ADD CONSTRAINT signup_award_maximum_25 CHECK (status <> 'awarded' OR (amount IS NOT NULL AND amount > 0 AND amount <= 25)) NOT VALID;
ALTER TABLE public.sp_signup_welcome_back_awards VALIDATE CONSTRAINT signup_award_maximum_25;

