-- TIER: 2
-- AUTHOR: Grok
-- AFFECTS: public.diamond_reward_catalog (player_profile_survey)
-- IRREVERSIBLE: no
-- WHY: Owner change 2026-12-22: a quality survey completion pays 1,000 Diamonds
-- once per account. Phone verify stays 500. The survey stays exempt from the
-- player daily cap and is not settled through the offerwall daily cap.
-- HOW: Update the catalog amount. award_diamonds_v2 reads this row.

BEGIN;

UPDATE public.diamond_reward_catalog
   SET diamonds = 1000,
       counts_toward_daily_cap = false,
       lifetime = true,
       active = true,
       updated_at = NOW()
 WHERE action_key = 'player_profile_survey';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.diamond_reward_catalog
     WHERE action_key = 'player_profile_survey'
       AND diamonds = 1000
       AND counts_toward_daily_cap = false
       AND lifetime = true
  ) THEN
    RAISE EXCEPTION 'post-apply failed: survey catalog is not 1000 and cap-exempt';
  END IF;
END $$;

COMMIT;
