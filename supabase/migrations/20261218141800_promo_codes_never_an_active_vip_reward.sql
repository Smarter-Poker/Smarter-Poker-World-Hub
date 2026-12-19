-- ═══════════════════════════════════════════════════════════════════════
-- 20261218141800_promo_codes_never_an_active_vip_reward.sql
-- ═══════════════════════════════════════════════════════════════════════
-- TIER:        2 (one CHECK on a small admin table; no row changes)
-- AUTHOR:      Claude (World Hub, PR "VIP is only ever bought", database half)
-- AFFECTS:     public.promo_codes (CHECK promo_codes_never_an_active_vip_reward)
-- IRREVERSIBLE: no (ALTER TABLE public.promo_codes DROP CONSTRAINT
--               promo_codes_never_an_active_vip_reward)
--
-- WHY:
--   Dan, 2026-12-17: "$1 VIP ONLY COVERS EVERYTHING". 20261218045322 retired
--   the three promo codes that granted VIP time (VIP30, TODDERFORLIFE and the
--   unlimited WELCOME_BACK_3WK_202611 that anyone could type). The app refuses
--   VIP reward types (VIP_PROMO_REWARD_TYPES in src/lib/promo/promoRedemption.js),
--   but an admin screen, a script or a later migration could still switch such
--   a row back on. This makes the database refuse it: an ACTIVE promo code can
--   never carry a VIP reward type. Inactive history rows stay as they are.
--
--   Its own file because production refuses table DDL in any message that also
--   names a live table (smarter_private.fn_ca_live_tables_refuse_manual_ddl),
--   and 20261218045322 rewrites two functions that write player rows. This file
--   must never name one: __tests__/vip-free-grants-removed-from-profile-sql.law.test.mjs
--   runs the same scanner as the Home Games guard law over it.
--
-- HOW: pre-flight that no active row would violate it (20261218045322 is
--   installed first); add the CHECK (validated); post-apply read it back.
-- ═══════════════════════════════════════════════════════════════════════

BEGIN;

SET LOCAL lock_timeout = '2s';

DO $$
DECLARE
    v_n integer;
BEGIN
    SELECT count(*) INTO v_n FROM public.promo_codes
     WHERE is_active AND reward_type IN ('vip_days', 'vip_trial', 'free_trial', 'lifetime_commander_club_vip');
    IF v_n <> 0 THEN
        RAISE EXCEPTION 'pre-flight failed: % active VIP promo codes; install 20261218045322 first', v_n;
    END IF;
END $$;

ALTER TABLE public.promo_codes
    ADD CONSTRAINT promo_codes_never_an_active_vip_reward
    CHECK (NOT (is_active AND reward_type IN ('vip_days', 'vip_trial', 'free_trial', 'lifetime_commander_club_vip')));

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint
                    WHERE conrelid = 'public.promo_codes'::regclass
                      AND conname = 'promo_codes_never_an_active_vip_reward'
                      AND convalidated) THEN
        RAISE EXCEPTION 'post-apply failed: promo_codes_never_an_active_vip_reward is missing or not validated';
    END IF;
END $$;

COMMIT;
