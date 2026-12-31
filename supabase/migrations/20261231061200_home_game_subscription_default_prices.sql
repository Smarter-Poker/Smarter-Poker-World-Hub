-- TIER: 2
-- AFFECTS: set_subscription_tier_features (two default prices) and the unpaid
--   home_game trial rows of commander_subscriptions (one on 2026-12-31, venue 3485).
-- IRREVERSIBLE: the rows' old price (99), status and trial end are not kept;
--   on 2026-12-31 the one row's trial had ended on 2026-09-03.
-- periodic-work: none.
-- @live-proof: md5(pg_get_functiondef('public.set_subscription_tier_features()'::regprocedure)) = '7b1535a93904510b9e3d47633235c151'
-- @live-proof: NOT EXISTS (SELECT 1 FROM public.commander_subscriptions WHERE tier = 'home_game' AND stripe_subscription_id IS NULL AND status = 'trialing' AND monthly_price > 0)
-- @probe-exempt: public.set_subscription_tier_features is a trigger function and cannot be called directly; World Hub's PostgreSQL test drives it.
--
-- WHY: a subscription written with no price fell back to 99 for a home game and
-- 399 for a club. The owner's prices are 0 and 299; charity stays 199. A price
-- the caller sends is still kept. One unpaid home game row still carried 99 and
-- a trial that ended in September.
-- The update names no tier, and the update trigger runs only when the tier
-- changes, so features keeps every key, an agreement or invitation receipt
-- included. That is asserted below.
--
-- ROLLBACK: put 99.00 and 399.00 back in the two COALESCE calls.
BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='30s';

DO $migration$
DECLARE body text := pg_get_functiondef('public.set_subscription_tier_features()'::regprocedure); was text; becomes text; kept text;
BEGIN
 IF md5(body) <> '54d48096e1cfdfe131e543764cba82cb' THEN
  RAISE EXCEPTION 'HOME_GAMES_PREIMAGE_CHANGED: set_subscription_tier_features' USING ERRCODE='55000'; END IF;
 FOREACH was IN ARRAY ARRAY['COALESCE(NEW.monthly_price, 99.00)', 'COALESCE(NEW.monthly_price, 399.00)'] LOOP
  becomes := CASE WHEN was LIKE '% 99.00)' THEN 'COALESCE(NEW.monthly_price, 0)' ELSE 'COALESCE(NEW.monthly_price, 299.00)' END;
  IF (length(body) - length(replace(body, was, ''))) / length(was) <> 1 THEN
   RAISE EXCEPTION 'HOME_GAMES_PREIMAGE_CHANGED: %', was USING ERRCODE='55000'; END IF;
  body := replace(body, was, becomes);
 END LOOP;
 EXECUTE body;
 IF md5(pg_get_functiondef('public.set_subscription_tier_features()'::regprocedure)) IS DISTINCT FROM '7b1535a93904510b9e3d47633235c151' THEN
  RAISE EXCEPTION 'Post-image differs for set_subscription_tier_features (%)', md5(pg_get_functiondef('public.set_subscription_tier_features()'::regprocedure)); END IF;

 SELECT md5(coalesce(string_agg(s.id::text || coalesce(s.features::text, ''), '|' ORDER BY s.id), '')) INTO kept FROM public.commander_subscriptions s;
 UPDATE public.commander_subscriptions SET status = 'active', monthly_price = 0, trial_ends_at = NULL, updated_at = now()
  WHERE tier = 'home_game' AND stripe_subscription_id IS NULL AND status = 'trialing';
 IF kept IS DISTINCT FROM (SELECT md5(coalesce(string_agg(s.id::text || coalesce(s.features::text, ''), '|' ORDER BY s.id), '')) FROM public.commander_subscriptions s) THEN
  RAISE EXCEPTION 'post-apply assertion failed: a subscription lost its features'; END IF;
END $migration$;
COMMIT;
