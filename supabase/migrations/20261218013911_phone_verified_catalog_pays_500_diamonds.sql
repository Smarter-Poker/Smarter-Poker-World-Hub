-- ═══════════════════════════════════════════════════════════════════════
-- 20261218013911_phone_verified_catalog_pays_500_diamonds.sql
-- ═══════════════════════════════════════════════════════════════════════
-- TIER:        1
-- AUTHOR:      Claude (World Hub, PR "Phone verification pays 500 Diamonds, not a VIP month")
-- AFFECTS:     public.diamond_reward_catalog (one row, DML only, no DDL)
-- IRREVERSIBLE: no (rollback below)
--
-- WHY:
--   Dan, 2026-12-17: "eliminate the 'verify your phone number' for one month
--   free vip, that doesn't exist anymore, its $1 VIP Only." and then "no
--   don't retire it completly, they can still get 500 diamonds for verifying
--   there phone number... make that the promo and thing to do to get more
--   phone number validations."
--
--   Phone verification now pays 500 promotional Diamonds once per account,
--   minted by pages/api/sms/verify-otp.js through fn_ca_mint under op
--   signup:<uid>. src/config/diamondRewards.js shows phone_verified as 500 to
--   match what the player is paid, and scripts/check-reward-catalog-drift.mjs
--   (Pre-Deploy Safety Checks) requires the catalog row to agree with the
--   config. The catalog still said 25 from 20260726120000.
--
--   Nothing calls award_diamonds_v2 with 'phone_verified' any more (verify-otp
--   stopped on 2026-12-14; the last catalog payment row is 2026-12-14
--   21:59 UTC; no installed function calls it; /api/rewards/claim refuses
--   serverOnly actions). Pinned by
--   __tests__/phone-verification-pays-diamonds-not-vip.law.test.mjs, so this
--   figure can never pay on top of the 500 mint.
--
-- HOW:
--   - Pre-flight: exactly one phone_verified row exists and it still pays 25.
--   - UPDATE that row to 500; assert exactly one row changed.
--   - Post-apply: the row reads 500, lifetime, max 1 a day, outside the
--     daily cap, active.
--   The catalog has no label or description columns (read from
--   information_schema on 2026-12-18), so the words live only in the config.
-- ═══════════════════════════════════════════════════════════════════════

BEGIN;

DO $$
DECLARE
    v_count integer;
    v_diamonds integer;
BEGIN
    SELECT count(*), max(diamonds) INTO v_count, v_diamonds
      FROM public.diamond_reward_catalog
     WHERE action_key = 'phone_verified';
    IF v_count <> 1 THEN
        RAISE EXCEPTION 'pre-flight failed: expected one phone_verified catalog row, found %', v_count;
    END IF;
    IF v_diamonds <> 25 THEN
        RAISE EXCEPTION 'pre-flight failed: phone_verified pays % in the catalog, expected 25', v_diamonds;
    END IF;
END $$;

DO $$
DECLARE
    v_changed integer;
BEGIN
    UPDATE public.diamond_reward_catalog
       SET diamonds = 500,
           updated_at = now()
     WHERE action_key = 'phone_verified'
       AND diamonds = 25;
    GET DIAGNOSTICS v_changed = ROW_COUNT;
    IF v_changed <> 1 THEN
        RAISE EXCEPTION 'update failed: % phone_verified rows changed, expected exactly 1', v_changed;
    END IF;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM public.diamond_reward_catalog
         WHERE action_key = 'phone_verified'
           AND diamonds = 500
           AND lifetime = true
           AND max_per_day = 1
           AND counts_toward_daily_cap = false
           AND active = true
    ) THEN
        RAISE EXCEPTION 'post-apply assertion failed: phone_verified does not read 500 / lifetime / 1 a day / uncapped / active';
    END IF;
END $$;

COMMIT;

-- ═══════════════════════════════════════════════════════════════════════
-- ROLLBACK (paste into a new _revert_ migration if ever needed)
-- ═══════════════════════════════════════════════════════════════════════
-- BEGIN;
-- UPDATE public.diamond_reward_catalog SET diamonds = 25, updated_at = now()
--  WHERE action_key = 'phone_verified' AND diamonds = 500;
-- COMMIT;
