-- TIER:         3
-- AUTHOR:       Claude (owner order, 2026-12-31)
-- AFFECTS:      public.vip_renewal_promo_awards (chips default and check)
-- IRREVERSIBLE: no (ROLLBACK below)
--
-- WHY: Dan, 2026-12-31: every VIP renewal pays 25 chips and 500 Diamonds, not
-- 20 chips. The receipt row could only say 20.
-- HOW: The row can only say 25. No renewal had ever been recorded, so nothing
-- stored changes; it refuses if that stopped being true. The payer follows at
-- once in 20261231174500.
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '20s';
LOCK TABLE public.vip_renewal_promo_awards IN ACCESS EXCLUSIVE MODE;
DO $rows$
BEGIN
  IF EXISTS (SELECT 1 FROM public.vip_renewal_promo_awards) THEN
    RAISE EXCEPTION 'pre-flight failed: a renewal was recorded at 20 chips; decide what it is owed first';
  END IF;
END $rows$;

ALTER TABLE public.vip_renewal_promo_awards DROP CONSTRAINT vip_renewal_promo_awards_chips_check;
ALTER TABLE public.vip_renewal_promo_awards ALTER COLUMN chips SET DEFAULT 25;
ALTER TABLE public.vip_renewal_promo_awards ADD CONSTRAINT vip_renewal_promo_awards_chips_check CHECK (chips = 25::numeric);

COMMIT;

-- ROLLBACK, before any renewal is recorded: the same three statements with 20.
