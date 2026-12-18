-- ═══════════════════════════════════════════════════════════════════════
-- 20261218045322_vip_is_only_ever_bought_signup_and_heal_grant_no_vip_vip_pro.sql
-- ═══════════════════════════════════════════════════════════════════════
-- TIER:        3 (entitlement grant paths; no money moves, no row is shortened)
-- AUTHOR:      Claude (World Hub, PR "VIP is only ever bought")
-- AFFECTS:     public.initialize_player_profile(uuid,text,text,text,text,text,text)
--              public.heal_auth_integrity()
--              public.promo_codes (three rows; CHECK promo_codes_never_an_active_vip_reward)
-- IRREVERSIBLE: no (rollback below)
--
-- WHY:
--   Dan, 2026-12-17 22:46 CT, verbatim: "$1 VIP ONLY COVERS EVERYTHING".
--   Earlier the same evening: "eliminate the 'verify your phone number' for
--   one month free vip, that doesn't exist anymore, its $1 VIP Only." VIP is
--   only ever bought ($1 first month, $10 comeback, $20 monthly Card, paid
--   Diamond/gift terms, Lifetime). Nothing may grant VIP time for free, and
--   nobody who already holds VIP loses any of it.
--
--   Read from production on 2026-12-18 (read-only execute_sql):
--   1. initialize_player_profile inserted every new profile with
--      is_vip = true, vip_tier = 'monthly', vip_expires_at = now() + 30 days,
--      and its ON CONFLICT branch turned ANY non-VIP profile it touched into
--      a 30-day VIP (is_vip false -> true, NULL expiry -> now() + 30 days).
--      No app code calls it today (service_role only, zero calls in
--      pg_stat_user_functions), so the grant is latent - this removes it.
--   2. heal_auth_integrity (called by /api/cron/auth-integrity-audit?heal=1)
--      creates a missing profile with the same free 30-day VIP.
--      public.handle_new_user, the real signup trigger, already creates a
--      profile with no VIP; these two were left over from the "every signup
--      gets a 30-Day VIP Card" era.
--   3. promo_codes still held three codes whose reward is VIP:
--        VIP30                    vip_days 30, active, 0/100 used
--        TODDERFORLIFE            lifetime_commander_club_vip, active, 1/1 used
--        WELCOME_BACK_3WK_202611  vip_days 30, active, unlimited - this row is
--          the welcome-back offer's one-time claim lock, but because it was
--          active anyone could type it into /api/promo/redeem and get 30 days
--          of VIP.
--      The app now refuses VIP reward types (promoRewardGrantsVip); this
--      also retires the rows so no code that grants VIP is live.
--
-- HOW (one transaction):
--   - Pre-flight: both function bodies are byte-identical (md5) to what was
--     read on 2026-12-18; the three promo rows exist with the VIP reward
--     read above. A fingerprint of every profile's VIP entitlement is taken.
--   - CREATE OR REPLACE both functions. Each body is the live body with only
--     the VIP values changed: insert is_vip false / vip_tier NULL /
--     vip_expires_at NULL; the ON CONFLICT branch no longer writes any VIP
--     column (an existing profile's VIP is left exactly as it is).
--     CREATE OR REPLACE keeps owner, SECURITY and grants.
--   - UPDATE the three promo rows: VIP30 and TODDERFORLIFE inactive;
--     WELCOME_BACK_3WK_202611 becomes reward diamonds 500 (what the offer
--     pays), inactive, description without VIP. The welcome-back flow takes
--     its lock on promo_code_redemptions directly and never reads is_active,
--     so the offer keeps working.
--   - Post-apply: neither body grants VIP; no active promo code carries a VIP
--     reward type; the profile VIP fingerprint is unchanged (nobody gained or
--     lost a second of VIP inside this transaction).
--
-- ROLLBACK: ALTER TABLE public.promo_codes DROP CONSTRAINT
--   promo_codes_never_an_active_vip_reward; re-create both functions from their 2026-12-18 bodies
--   (supabase/migrations history) and restore the three promo rows
--   (VIP30 vip_days 30 active; TODDERFORLIFE active; WELCOME_BACK_3WK_202611
--   vip_days 30 active). Rolling back re-opens free VIP; Dan's ruling forbids it.
-- ═══════════════════════════════════════════════════════════════════════

BEGIN;

-- One snapshot for the before/after VIP fingerprint, so a purchase landing
-- concurrently cannot make the comparison read two different moments.
SET TRANSACTION ISOLATION LEVEL REPEATABLE READ;

SET LOCAL lock_timeout = '2s';

CREATE TEMP TABLE _vip_fingerprint_before ON COMMIT DROP AS
SELECT count(*) FILTER (WHERE COALESCE(is_vip, false))                        AS vip_rows,
       count(*) FILTER (WHERE vip_expires_at IS NOT NULL)                     AS dated_rows,
       COALESCE(sum(extract(epoch FROM vip_expires_at))::numeric, 0)          AS expiry_sum,
       md5(COALESCE(string_agg(id::text || ':' || COALESCE(is_vip::text, '-') || ':' ||
           COALESCE(vip_tier, '-') || ':' || COALESCE(vip_expires_at::text, '-'), ',' ORDER BY id), '')) AS digest
  FROM public.profiles;

DO $$
DECLARE
    v_md5 text;
    v_n   integer;
BEGIN
    SELECT md5(pg_get_functiondef(p.oid)) INTO v_md5
      FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public' AND p.proname = 'initialize_player_profile';
    IF v_md5 IS DISTINCT FROM '20e3299e784d7f120d8e7eeba4fcb0a7' THEN
        RAISE EXCEPTION 'pre-flight failed: initialize_player_profile changed since 2026-12-18 (md5 %)', v_md5;
    END IF;
    SELECT md5(pg_get_functiondef(p.oid)) INTO v_md5
      FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public' AND p.proname = 'heal_auth_integrity';
    IF v_md5 IS DISTINCT FROM '3c77ec4056ac4ba771ebf53bd753beb8' THEN
        RAISE EXCEPTION 'pre-flight failed: heal_auth_integrity changed since 2026-12-18 (md5 %)', v_md5;
    END IF;
    SELECT count(*) INTO v_n FROM public.promo_codes
     WHERE (code = 'VIP30' AND reward_type = 'vip_days')
        OR (code = 'TODDERFORLIFE' AND reward_type = 'lifetime_commander_club_vip')
        OR (code = 'WELCOME_BACK_3WK_202611' AND reward_type = 'vip_days');
    IF v_n <> 3 THEN
        RAISE EXCEPTION 'pre-flight failed: expected the three VIP promo rows, found %', v_n;
    END IF;
END $$;

CREATE OR REPLACE FUNCTION public.initialize_player_profile(p_user_id uuid, p_full_name text DEFAULT NULL::text, p_email text DEFAULT NULL::text, p_phone text DEFAULT NULL::text, p_city text DEFAULT NULL::text, p_state text DEFAULT NULL::text, p_username text DEFAULT NULL::text)
 RETURNS TABLE(player_number bigint, success boolean, message text)
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
DECLARE
    v_player_number TEXT;
    v_is_restricted BOOLEAN;
    v_access_tier TEXT;
    v_is_employee BOOLEAN;
    v_first_name TEXT;
    v_last_name TEXT;
BEGIN
    -- Split full_name into first/last
    v_first_name := split_part(COALESCE(p_full_name, ''), ' ', 1);
    v_last_name := CASE
      WHEN position(' ' in COALESCE(p_full_name, '')) > 0
      THEN substring(COALESCE(p_full_name, '') from position(' ' in COALESCE(p_full_name, '')) + 1)
      ELSE ''
    END;

    -- Check if this is an employee
    v_is_employee := (COALESCE(p_email, '') ILIKE '%@smarter.poker');

    -- Assign player number (cast NEXTVAL to TEXT to match column type)
    IF v_is_employee THEN
        DECLARE v_tries int := 0;
        BEGIN
            LOOP
                v_player_number := NEXTVAL('employee_number_seq')::TEXT;
                EXIT WHEN NOT EXISTS (
                    SELECT 1 FROM public.profiles WHERE player_number = v_player_number
                );
                v_tries := v_tries + 1;
                IF v_tries > 1000 THEN
                    RAISE EXCEPTION 'initialize_player_profile: no free employee number after 1000 attempts';
                END IF;
            END LOOP;
        END;
    ELSE
        v_player_number := public.fn_next_player_number();
    END IF;

    -- Check restricted states
    v_is_restricted := COALESCE(p_state, '') IN ('WA', 'ID', 'MI', 'NV', 'CA');
    v_access_tier := CASE WHEN v_is_restricted THEN 'Restricted_Tier' ELSE 'Full_Access' END;

    -- Insert or update profile. A profile is born with NO VIP: VIP is only
    -- ever bought (Dan, 2026-12-17: "$1 VIP ONLY COVERS EVERYTHING"). Until
    -- 20261218045322 this inserted a free 30-day VIP and the ON CONFLICT branch
    -- made any non-VIP profile a 30-day VIP. The update branch now never
    -- touches a VIP column, so an existing member keeps exactly what they hold.
    INSERT INTO profiles (
        id, player_number, full_name, first_name, last_name,
        email, phone, city, state, username,
        diamonds, diamond_balance, diamond_multiplier, streak_count,
        skill_tier, access_tier, email_verified, phone_verified,
        is_vip, vip_tier, vip_expires_at,
        created_at, last_login
    ) VALUES (
        p_user_id, v_player_number, p_full_name, v_first_name, v_last_name,
        p_email, p_phone, p_city, p_state, p_username,
        0, 0, 1.0, 0,
        'Newcomer', v_access_tier, false, false,
        false, NULL, NULL,
        NOW(), NOW()
    )
    ON CONFLICT (id) DO UPDATE SET
        full_name = EXCLUDED.full_name,
        first_name = EXCLUDED.first_name,
        last_name = EXCLUDED.last_name,
        email = EXCLUDED.email,
        phone = EXCLUDED.phone,
        city = EXCLUDED.city,
        state = EXCLUDED.state,
        username = EXCLUDED.username,
        access_tier = EXCLUDED.access_tier,
        last_login = NOW(),
        player_number = COALESCE(profiles.player_number, EXCLUDED.player_number);

    -- The welcome 500 are issued by the Mint under signup:<id> (DIAMOND-RULINGS 17), never
    -- inserted into the row. Idempotent: a register row under signup: or seed: means the
    -- grant was already made by another door.
    IF NOT EXISTS (SELECT 1 FROM public.ca_mint_ledger m
                    WHERE m.op_id IN ('signup:' || p_user_id::text, 'seed:' || p_user_id::text)) THEN
        PERFORM public.fn_ca_mint('diamonds', 'player', p_user_id, 500, 'signup grant',
                                  'signup:' || p_user_id::text, 'promotional');
    END IF;

    -- Get the actual player_number (cast TEXT to BIGINT for return type)
    RETURN QUERY
        SELECT p.player_number::BIGINT, true::BOOLEAN, 'Profile initialized'::TEXT
        FROM profiles p
        WHERE p.id = p_user_id;

EXCEPTION WHEN OTHERS THEN
    RETURN QUERY SELECT 0::BIGINT, false::BOOLEAN, SQLERRM::TEXT;
END;
$function$;

CREATE OR REPLACE FUNCTION public.heal_auth_integrity()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    healed_profiles  int := 0;
    healed_wallets   int := 0;
    healed_diamonds  int := 0;
    v_healed_ids     uuid[] := '{}';
    v_id             uuid;
BEGIN
    -- Heal missing profiles (real users only). A healed profile is born with
    -- NO VIP, exactly like handle_new_user: VIP is only ever bought (Dan,
    -- 2026-12-17). Until 20261218045322 it was born with a free 30-day VIP.
    WITH inserted AS (
        INSERT INTO public.profiles (
            id, email, username, player_number, diamonds, diamond_multiplier,
            streak_count, skill_tier, access_tier, is_vip, vip_tier, vip_expires_at,
            created_at, updated_at, last_login, last_active
        )
        SELECT
            u.id,
            u.email,
            COALESCE(u.raw_user_meta_data->>'poker_alias',
                     SPLIT_PART(u.email, '@', 1),
                     'Player' || nextval('public.profiles_player_number_seq')),
            nextval('public.profiles_player_number_seq'),
            0, 1.0, 0, 'Newcomer', 'Full_Access', false, NULL,
            NULL,
            COALESCE(u.created_at, NOW()),
            NOW(), NOW(), NOW()
        FROM auth.users u
        WHERE u.deleted_at IS NULL
          AND NOT public.is_system_user(u.email)
          AND NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = u.id)
        ON CONFLICT (id) DO NOTHING
        RETURNING id
    )
    SELECT count(*), COALESCE(array_agg(id), '{}') INTO healed_profiles, v_healed_ids FROM inserted;

    -- A healed profile is born holding 0; its welcome 500 come from the Mint under the same
    -- signup:<id> op id every other door uses (DIAMOND-RULINGS 17).
    FOREACH v_id IN ARRAY v_healed_ids LOOP
        IF NOT EXISTS (SELECT 1 FROM public.ca_mint_ledger m
                        WHERE m.op_id IN ('signup:' || v_id::text, 'seed:' || v_id::text)) THEN
            PERFORM public.fn_ca_mint('diamonds', 'player', v_id, 500, 'signup grant',
                                      'signup:' || v_id::text, 'promotional');
        END IF;
    END LOOP;

    -- Heal missing PLAYER wallets
    WITH inserted AS (
        INSERT INTO public.wallets (user_id, wallet_type, balance, locked_balance)
        SELECT u.id, 'PLAYER', 0, 0
        FROM auth.users u
        WHERE u.deleted_at IS NULL
          AND NOT public.is_system_user(u.email)
          AND NOT EXISTS (SELECT 1 FROM public.wallets w WHERE w.user_id = u.id AND w.wallet_type = 'PLAYER')
        ON CONFLICT (user_id, wallet_type) DO NOTHING
        RETURNING 1
    )
    SELECT count(*) INTO healed_wallets FROM inserted;

    -- Heal missing user_diamonds
    WITH inserted AS (
        INSERT INTO public.user_diamonds (user_id, balance, lifetime_earned)
        SELECT u.id, 100, 100
        FROM auth.users u
        WHERE u.deleted_at IS NULL
          AND NOT public.is_system_user(u.email)
          AND NOT EXISTS (SELECT 1 FROM public.user_diamonds d WHERE d.user_id = u.id)
        ON CONFLICT (user_id) DO NOTHING
        RETURNING 1
    )
    SELECT count(*) INTO healed_diamonds FROM inserted;

    RETURN jsonb_build_object(
        'healed_profiles',  healed_profiles,
        'healed_wallets',   healed_wallets,
        'healed_diamonds',  healed_diamonds,
        'healed_at', now()
    );
END;
$function$;

DO $$
DECLARE
    v_changed integer;
BEGIN
    UPDATE public.promo_codes
       SET is_active = false
     WHERE code IN ('VIP30', 'TODDERFORLIFE')
       AND reward_type IN ('vip_days', 'lifetime_commander_club_vip');
    GET DIAGNOSTICS v_changed = ROW_COUNT;
    IF v_changed <> 2 THEN
        RAISE EXCEPTION 'expected to retire VIP30 and TODDERFORLIFE, changed % rows', v_changed;
    END IF;

    UPDATE public.promo_codes
       SET reward_type  = 'diamonds',
           reward_value = 500,
           is_active    = false,
           description  = '3-Week Inactive Player Welcome-Back Offer (25 Free Chips + 500 Free Diamonds)'
     WHERE code = 'WELCOME_BACK_3WK_202611'
       AND reward_type = 'vip_days';
    GET DIAGNOSTICS v_changed = ROW_COUNT;
    IF v_changed <> 1 THEN
        RAISE EXCEPTION 'expected to retire the welcome-back VIP reward, changed % rows', v_changed;
    END IF;
END $$;

-- Hardening: the database itself refuses an active promo code whose reward
-- is VIP time, so no admin screen, script or later migration can bring one
-- back (the app refuses VIP reward types too: VIP_PROMO_REWARD_TYPES in
-- src/lib/promo/promoRedemption.js; the law test pins both lists equal).
ALTER TABLE public.promo_codes
    ADD CONSTRAINT promo_codes_never_an_active_vip_reward
    CHECK (NOT (is_active AND reward_type IN ('vip_days', 'vip_trial', 'free_trial', 'lifetime_commander_club_vip')));

DO $$
DECLARE
    v_def     text;
    v_n       integer;
    v_before  record;
    v_after   record;
BEGIN
    SELECT pg_get_functiondef(p.oid) INTO v_def
      FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public' AND p.proname = 'initialize_player_profile';
    IF v_def ~* 'interval\s*''30 days''' OR v_def ~* 'is_vip\s*=' OR v_def ~* 'vip_expires_at\s*=' OR v_def !~* 'false,\s*NULL,\s*NULL' THEN
        RAISE EXCEPTION 'post-apply failed: initialize_player_profile still grants VIP';
    END IF;
    SELECT pg_get_functiondef(p.oid) INTO v_def
      FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public' AND p.proname = 'heal_auth_integrity';
    IF v_def ~* 'interval\s*''30 days''' OR v_def ~* '''Full_Access'',\s*true' THEN
        RAISE EXCEPTION 'post-apply failed: heal_auth_integrity still grants VIP';
    END IF;

    SELECT count(*) INTO v_n FROM public.promo_codes
     WHERE is_active AND reward_type IN ('vip_days', 'vip_trial', 'free_trial', 'lifetime_commander_club_vip');
    IF v_n <> 0 THEN
        RAISE EXCEPTION 'post-apply failed: % active promo codes still grant VIP', v_n;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint
                    WHERE conrelid = 'public.promo_codes'::regclass
                      AND conname = 'promo_codes_never_an_active_vip_reward'
                      AND convalidated) THEN
        RAISE EXCEPTION 'post-apply failed: promo_codes_never_an_active_vip_reward is missing or not validated';
    END IF;

    SELECT * INTO v_before FROM _vip_fingerprint_before;
    SELECT count(*) FILTER (WHERE COALESCE(is_vip, false)) AS vip_rows,
           count(*) FILTER (WHERE vip_expires_at IS NOT NULL) AS dated_rows,
           COALESCE(sum(extract(epoch FROM vip_expires_at))::numeric, 0) AS expiry_sum,
           md5(COALESCE(string_agg(id::text || ':' || COALESCE(is_vip::text, '-') || ':' ||
               COALESCE(vip_tier, '-') || ':' || COALESCE(vip_expires_at::text, '-'), ',' ORDER BY id), '')) AS digest
      INTO v_after FROM public.profiles;
    IF v_after.digest IS DISTINCT FROM v_before.digest THEN
        RAISE EXCEPTION 'post-apply failed: a profile''s VIP changed inside this migration (% -> % VIP rows)',
            v_before.vip_rows, v_after.vip_rows;
    END IF;
END $$;

COMMIT;
