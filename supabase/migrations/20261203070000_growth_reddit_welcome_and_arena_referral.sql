-- ═══════════════════════════════════════════════════════════════════════
-- 20261203070000_growth_reddit_welcome_and_arena_referral.sql
-- ═══════════════════════════════════════════════════════════════════════
-- TIER:        2
-- AUTHOR:      growth agent
-- AFFECTS:     relations: growth_play_chip_grants, arena_invite_codes, arena_invites
--              rpcs: fn_growth_apply_play_grant, fn_growth_grant_reddit_welcome,
--                    fn_growth_bind_arena_invite, fn_growth_settle_arena_referral,
--                    fn_growth_settle_referrer_pending, fn_growth_referral_card
--              rls: the three new relations
-- IRREVERSIBLE: no
--
-- WHY:
--   Reddit visitors and Arena friend invites need a one-time play-chip grant
--   with a ledger row that names the source. The grant has to survive a
--   retry, refuse a second payment, and refuse a player inviting themselves.
--
-- HOW:
--   - Record each grant in growth_play_chip_grants, keyed once.
--   - Move the play chips through the existing fn_promo_disburse door.
--   - Record each Arena invite once per new account, with a daily cap.
--   - Pay both people after the new account has played a hand.
--   - Award the Reddit Founder badge on user_badges when the account qualifies.
--
-- Chips are play chips. This migration does not describe a cash value.
-- ═══════════════════════════════════════════════════════════════════════

BEGIN;
SET LOCAL statement_timeout = '60s';
SET LOCAL lock_timeout = '5s';

DO $$
BEGIN
    IF to_regprocedure('public.fn_promo_disburse(text,uuid,text,uuid,numeric,text,uuid,uuid)') IS NULL THEN
        RAISE EXCEPTION 'pre-flight failed: fn_promo_disburse missing';
    END IF;
    IF to_regprocedure('public.fn_sp_player_has_played(uuid)') IS NULL THEN
        RAISE EXCEPTION 'pre-flight failed: fn_sp_player_has_played missing';
    END IF;
    IF to_regclass('public.user_badges') IS NULL THEN
        RAISE EXCEPTION 'pre-flight failed: user_badges missing';
    END IF;
    IF to_regclass('public.growth_play_chip_grants') IS NOT NULL
        OR to_regclass('public.arena_invite_codes') IS NOT NULL
        OR to_regclass('public.arena_invites') IS NOT NULL THEN
        RAISE EXCEPTION 'pre-flight failed: growth storage already installed';
    END IF;
END $$;

CREATE TABLE public.growth_play_chip_grants (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL,
    amount integer NOT NULL CHECK (amount > 0 AND amount <= 100000),
    source text NOT NULL CHECK (source IN ('reddit_welcome', 'arena_referral_referrer', 'arena_referral_referee')),
    idempotency_key text NOT NULL UNIQUE,
    counterparty_user_id uuid,
    status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'posted', 'pending_club')),
    op_id uuid,
    note text,
    error text,
    created_at timestamptz NOT NULL DEFAULT now(),
    posted_at timestamptz
);

CREATE INDEX growth_play_chip_grants_user_source_idx
    ON public.growth_play_chip_grants (user_id, source);

CREATE TABLE public.arena_invite_codes (
    user_id uuid PRIMARY KEY,
    code text NOT NULL UNIQUE CHECK (code ~ '^[a-z0-9]{8}$'),
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.arena_invites (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    referrer_id uuid NOT NULL,
    referee_id uuid NOT NULL UNIQUE,
    code text NOT NULL CHECK (code ~ '^[a-z0-9]{8}$'),
    status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'rewarded', 'rejected')),
    created_at timestamptz NOT NULL DEFAULT now(),
    rewarded_at timestamptz,
    CONSTRAINT arena_invites_no_self CHECK (referrer_id <> referee_id)
);

CREATE INDEX arena_invites_referrer_day_idx
    ON public.arena_invites (referrer_id, created_at);

ALTER TABLE public.growth_play_chip_grants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.arena_invite_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.arena_invites ENABLE ROW LEVEL SECURITY;

CREATE POLICY growth_play_chip_grants_select_own
    ON public.growth_play_chip_grants
    FOR SELECT
    TO authenticated
    USING (user_id = auth.uid());

CREATE POLICY arena_invite_codes_select_own
    ON public.arena_invite_codes
    FOR SELECT
    TO authenticated
    USING (user_id = auth.uid());

CREATE POLICY arena_invites_select_party
    ON public.arena_invites
    FOR SELECT
    TO authenticated
    USING (referrer_id = auth.uid() OR referee_id = auth.uid());

REVOKE ALL ON public.growth_play_chip_grants, public.arena_invite_codes, public.arena_invites
    FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.growth_play_chip_grants, public.arena_invite_codes, public.arena_invites
    TO authenticated, service_role;

-- One play-chip grant. A posted key returns duplicate and does not disburse again.
CREATE OR REPLACE FUNCTION public.fn_growth_apply_play_grant(
    p_user uuid,
    p_amount integer,
    p_source text,
    p_idempotency_key text,
    p_counterparty uuid,
    p_note text
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $fn$
DECLARE
    v_row public.growth_play_chip_grants%ROWTYPE;
    v_op uuid;
    v_res jsonb;
BEGIN
    IF p_user IS NULL OR p_amount IS NULL OR p_amount <= 0 OR p_amount > 100000
        OR p_source NOT IN ('reddit_welcome', 'arena_referral_referrer', 'arena_referral_referee')
        OR p_idempotency_key IS NULL OR length(p_idempotency_key) < 8 THEN
        RETURN jsonb_build_object('granted', false, 'reason', 'invalid');
    END IF;

    PERFORM pg_advisory_xact_lock(hashtext('growth-grant:' || p_idempotency_key));

    INSERT INTO public.growth_play_chip_grants
        (user_id, amount, source, idempotency_key, counterparty_user_id, note, status)
    VALUES
        (p_user, p_amount, p_source, p_idempotency_key, p_counterparty, p_note, 'pending')
    ON CONFLICT (idempotency_key) DO NOTHING;

    SELECT * INTO v_row
      FROM public.growth_play_chip_grants
     WHERE idempotency_key = p_idempotency_key;

    IF v_row.status = 'posted' THEN
        RETURN jsonb_build_object(
            'granted', false, 'duplicate', true,
            'amount', v_row.amount, 'source', v_row.source, 'status', 'posted'
        );
    END IF;

    v_op := md5('growth:' || p_idempotency_key)::uuid;
    v_res := public.fn_promo_disburse(
        'union',
        'fade0000-0000-0000-0000-000000000001'::uuid,
        'player',
        p_user,
        p_amount,
        COALESCE(p_note, 'Play chip grant'),
        NULL,
        v_op
    );

    IF COALESCE((v_res->>'success')::boolean, false) THEN
        UPDATE public.growth_play_chip_grants
           SET status = 'posted', posted_at = now(), op_id = v_op, error = NULL
         WHERE idempotency_key = p_idempotency_key;
        RETURN jsonb_build_object(
            'granted', true, 'duplicate', false,
            'amount', p_amount, 'source', p_source, 'status', 'posted'
        );
    END IF;

    UPDATE public.growth_play_chip_grants
       SET status = 'pending_club',
           error = COALESCE(v_res->>'error', 'not_in_club'),
           op_id = v_op
     WHERE idempotency_key = p_idempotency_key;
    RETURN jsonb_build_object(
        'granted', false, 'pending', true, 'duplicate', false,
        'reason', COALESCE(v_res->>'error', 'not_in_club'),
        'status', 'pending_club', 'amount', p_amount, 'source', p_source
    );
EXCEPTION WHEN OTHERS THEN
    UPDATE public.growth_play_chip_grants
       SET status = 'pending_club', error = left(SQLERRM, 400)
     WHERE idempotency_key = p_idempotency_key;
    RETURN jsonb_build_object('granted', false, 'pending', true, 'reason', left(SQLERRM, 400), 'status', 'pending_club');
END
$fn$;

CREATE OR REPLACE FUNCTION public.fn_growth_grant_reddit_welcome(p_user uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $fn$
DECLARE
    v_meta jsonb;
    v_grant jsonb;
BEGIN
    IF p_user IS NULL THEN
        RETURN jsonb_build_object('granted', false, 'reason', 'invalid');
    END IF;
    SELECT raw_user_meta_data INTO v_meta FROM auth.users WHERE id = p_user;
    IF NOT (
        COALESCE(v_meta->>'growth_reddit_welcome', '') = '1'
        OR lower(COALESCE(v_meta->>'acquisition_utm_source', '')) = 'reddit'
        OR lower(COALESCE(v_meta->>'promo_code', '')) = 'reddit'
    ) THEN
        RETURN jsonb_build_object('granted', false, 'reason', 'not_eligible');
    END IF;

    v_grant := public.fn_growth_apply_play_grant(
        p_user,
        2500,
        'reddit_welcome',
        'reddit_welcome:' || lower(p_user::text),
        NULL,
        'Reddit Welcome Bonus: 2,500 play chips'
    );

    BEGIN
        INSERT INTO public.user_badges (user_id, badge_key, badge_name, metadata)
        VALUES (p_user, 'reddit_founder', 'Reddit Founder', jsonb_build_object('source', 'reddit_welcome'))
        ON CONFLICT (user_id, badge_key) DO NOTHING;
    EXCEPTION WHEN OTHERS THEN
        NULL;
    END;

    RETURN v_grant;
END
$fn$;

CREATE OR REPLACE FUNCTION public.fn_growth_bind_arena_invite(
    p_referee uuid,
    p_code text,
    p_daily_cap integer
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $fn$
DECLARE
    v_code text := lower(btrim(COALESCE(p_code, '')));
    v_referrer uuid;
    v_cap integer := LEAST(GREATEST(COALESCE(p_daily_cap, 10), 1), 10);
    v_today integer;
    v_existing uuid;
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

    SELECT id INTO v_existing FROM public.arena_invites WHERE referee_id = p_referee;
    IF v_existing IS NOT NULL THEN
        RETURN jsonb_build_object('ok', false, 'reason', 'already_referred');
    END IF;

    PERFORM pg_advisory_xact_lock(hashtext('arena-referrer:' || v_referrer::text));

    SELECT count(*) INTO v_today
      FROM public.arena_invites
     WHERE referrer_id = v_referrer
       AND status IN ('pending', 'rewarded')
       AND created_at >= (date_trunc('day', now() AT TIME ZONE 'utc') AT TIME ZONE 'utc');
    IF v_today >= v_cap THEN
        RETURN jsonb_build_object('ok', false, 'reason', 'daily_cap');
    END IF;

    INSERT INTO public.arena_invites (referrer_id, referee_id, code, status)
    VALUES (v_referrer, p_referee, v_code, 'pending');
    RETURN jsonb_build_object('ok', true, 'reason', 'accepted', 'referrer_id', v_referrer);
EXCEPTION WHEN unique_violation THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'already_referred');
END
$fn$;

CREATE OR REPLACE FUNCTION public.fn_growth_settle_arena_referral(p_referee uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $fn$
DECLARE
    v_inv public.arena_invites%ROWTYPE;
    v_referrer jsonb;
    v_referee jsonb;
    v_referrer_done boolean;
    v_referee_done boolean;
BEGIN
    IF p_referee IS NULL THEN
        RETURN jsonb_build_object('ok', false, 'reason', 'invalid');
    END IF;

    SELECT * INTO v_inv
      FROM public.arena_invites
     WHERE referee_id = p_referee AND status = 'pending';
    IF NOT FOUND THEN
        RETURN jsonb_build_object('ok', true, 'reason', 'nothing_pending');
    END IF;
    IF NOT public.fn_sp_player_has_played(p_referee) THEN
        RETURN jsonb_build_object('ok', true, 'reason', 'waiting_for_hand');
    END IF;

    v_referrer := public.fn_growth_apply_play_grant(
        v_inv.referrer_id,
        1000,
        'arena_referral_referrer',
        'arena_referral_referrer:' || lower(v_inv.referrer_id::text) || ':' || lower(p_referee::text),
        p_referee,
        'Arena Invite: 1,000 play chips for a friend who played a hand'
    );
    v_referee := public.fn_growth_apply_play_grant(
        p_referee,
        1000,
        'arena_referral_referee',
        'arena_referral_referee:' || lower(p_referee::text),
        v_inv.referrer_id,
        'Arena Invite: 1,000 play chips for playing your first hand'
    );

    v_referrer_done := COALESCE(v_referrer->>'status', '') = 'posted' OR COALESCE((v_referrer->>'duplicate')::boolean, false);
    v_referee_done := COALESCE(v_referee->>'status', '') = 'posted' OR COALESCE((v_referee->>'duplicate')::boolean, false);
    IF v_referrer_done AND v_referee_done THEN
        UPDATE public.arena_invites
           SET status = 'rewarded', rewarded_at = now()
         WHERE id = v_inv.id AND status = 'pending';
        RETURN jsonb_build_object('ok', true, 'reason', 'rewarded', 'referrer', v_referrer, 'referee', v_referee);
    END IF;
    RETURN jsonb_build_object('ok', true, 'reason', 'pending_club', 'referrer', v_referrer, 'referee', v_referee);
END
$fn$;

CREATE OR REPLACE FUNCTION public.fn_growth_settle_referrer_pending(p_user uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $fn$
DECLARE
    v_referee uuid;
    v_settled integer := 0;
BEGIN
    IF p_user IS NULL THEN
        RETURN jsonb_build_object('ok', false, 'reason', 'invalid');
    END IF;
    FOR v_referee IN
        SELECT referee_id
          FROM public.arena_invites
         WHERE referrer_id = p_user AND status = 'pending'
         ORDER BY created_at
         LIMIT 25
    LOOP
        PERFORM public.fn_growth_settle_arena_referral(v_referee);
        v_settled := v_settled + 1;
    END LOOP;
    PERFORM public.fn_growth_settle_arena_referral(p_user);
    RETURN jsonb_build_object('ok', true, 'checked', v_settled);
END
$fn$;

CREATE OR REPLACE FUNCTION public.fn_growth_referral_card(p_user uuid, p_code text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $fn$
DECLARE
    v_code text := lower(btrim(COALESCE(p_code, '')));
    v_successful integer;
    v_pending integer;
BEGIN
    IF p_user IS NULL OR v_code !~ '^[a-z0-9]{8}$' THEN
        RETURN jsonb_build_object('ok', false, 'reason', 'invalid');
    END IF;

    INSERT INTO public.arena_invite_codes (user_id, code)
    VALUES (p_user, v_code)
    ON CONFLICT (user_id) DO NOTHING;

    SELECT code INTO v_code FROM public.arena_invite_codes WHERE user_id = p_user;
    SELECT count(*) INTO v_successful
      FROM public.arena_invites
     WHERE referrer_id = p_user AND status = 'rewarded';
    SELECT count(*) INTO v_pending
      FROM public.arena_invites
     WHERE referrer_id = p_user AND status = 'pending';

    RETURN jsonb_build_object(
        'ok', true,
        'code', v_code,
        'successful_invites', v_successful,
        'pending_invites', v_pending
    );
END
$fn$;

REVOKE ALL ON FUNCTION public.fn_growth_apply_play_grant(uuid, integer, text, text, uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_growth_grant_reddit_welcome(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_growth_bind_arena_invite(uuid, text, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_growth_settle_arena_referral(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_growth_settle_referrer_pending(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_growth_referral_card(uuid, text) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.fn_growth_apply_play_grant(uuid, integer, text, text, uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.fn_growth_grant_reddit_welcome(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.fn_growth_bind_arena_invite(uuid, text, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.fn_growth_settle_arena_referral(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.fn_growth_settle_referrer_pending(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.fn_growth_referral_card(uuid, text) TO service_role;

DO $$
BEGIN
    IF to_regclass('public.growth_play_chip_grants') IS NULL
        OR to_regclass('public.arena_invite_codes') IS NULL
        OR to_regclass('public.arena_invites') IS NULL THEN
        RAISE EXCEPTION 'post-apply failed: growth storage missing';
    END IF;
    IF to_regprocedure('public.fn_growth_grant_reddit_welcome(uuid)') IS NULL
        OR to_regprocedure('public.fn_growth_bind_arena_invite(uuid,text,integer)') IS NULL
        OR to_regprocedure('public.fn_growth_settle_arena_referral(uuid)') IS NULL
        OR to_regprocedure('public.fn_growth_referral_card(uuid,text)') IS NULL THEN
        RAISE EXCEPTION 'post-apply failed: growth functions missing';
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM pg_class
         WHERE oid IN (
            'public.growth_play_chip_grants'::regclass,
            'public.arena_invite_codes'::regclass,
            'public.arena_invites'::regclass
         )
           AND relrowsecurity
        HAVING count(*) = 3
    ) THEN
        RAISE EXCEPTION 'post-apply failed: row security is off';
    END IF;
    IF NOT has_table_privilege('authenticated', 'public.growth_play_chip_grants', 'SELECT')
        OR has_table_privilege('anon', 'public.growth_play_chip_grants', 'SELECT')
        OR has_table_privilege('authenticated', 'public.growth_play_chip_grants', 'INSERT') THEN
        RAISE EXCEPTION 'post-apply failed: grant shape is wrong';
    END IF;
END $$;

COMMIT;

-- ROLLBACK (run as a new migration only if this feature is removed before any grant is posted):
-- BEGIN;
-- DROP FUNCTION IF EXISTS public.fn_growth_referral_card(uuid, text);
-- DROP FUNCTION IF EXISTS public.fn_growth_settle_referrer_pending(uuid);
-- DROP FUNCTION IF EXISTS public.fn_growth_settle_arena_referral(uuid);
-- DROP FUNCTION IF EXISTS public.fn_growth_bind_arena_invite(uuid, text, integer);
-- DROP FUNCTION IF EXISTS public.fn_growth_grant_reddit_welcome(uuid);
-- DROP FUNCTION IF EXISTS public.fn_growth_apply_play_grant(uuid, integer, text, text, uuid, text);
-- DROP TABLE IF EXISTS public.arena_invites;
-- DROP TABLE IF EXISTS public.arena_invite_codes;
-- DROP TABLE IF EXISTS public.growth_play_chip_grants;
-- COMMIT;
