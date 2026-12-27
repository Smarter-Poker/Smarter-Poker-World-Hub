-- =======================================================================
-- 20261224200749_offerwall_settle_names_a_payout_below_one_diamond.sql
-- =======================================================================
-- TIER:        3
-- AUTHOR:      Earn Diamonds
-- AFFECTS:     public.fn_offerwall_settle
-- IRREVERSIBLE: no
-- NEEDS:       the reader of 'below_one_diamond' in src/lib/offerwall/activity.mjs
--              live first, or a finished task that paid nothing stays on the feed
--
-- WHY:
--   A credit that awards 0 Diamonds was always written as 'daily_cap', even
--   with no cap set. The first real postback paid 0.007 USD. At 100 Diamonds
--   per USD, floored, that is 0 Diamonds, and the ledger blamed a cap that
--   does not exist. Payouts under one Diamond could not be counted.
--
-- HOW:
--   One line changes. An award that was already 0 before the cap is
--   'below_one_diamond'. 'daily_cap' is left for an award the cap took to 0.
--   offerwall_ledger.status has no CHECK. No amount, balance or journal write
--   changes, and stored rows are left as they are.
-- =======================================================================

BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

DO $settle$
DECLARE
  signature constant text := 'public.fn_offerwall_settle(text,text,text,uuid,text,integer,numeric,integer,jsonb,jsonb)';
  before_text constant text := $a$      v_status := 'daily_cap';$a$;
  after_text constant text := $a$      v_status := CASE WHEN coalesce(p_diamonds, 0) <= 0 THEN 'below_one_diamond' ELSE 'daily_cap' END;$a$;
  installed text;
  prior_acl aclitem[];
BEGIN
  IF to_regprocedure(signature) IS NULL THEN
    RAISE EXCEPTION 'pre-flight failed: fn_offerwall_settle is missing';
  END IF;
  installed := pg_get_functiondef(signature::regprocedure);
  SELECT p.proacl INTO prior_acl FROM pg_proc p WHERE p.oid = signature::regprocedure;
  -- The body 20261223143501 installs.
  IF md5(installed) IS DISTINCT FROM '5c7228b4528f5b6f8d79c4ab4f0f0781' THEN
    RAISE EXCEPTION 'pre-flight failed: fn_offerwall_settle changed since it was read (md5 %)', md5(installed);
  END IF;
  IF length(installed) - length(replace(installed, before_text, '')) <> length(before_text) THEN
    RAISE EXCEPTION 'pre-flight failed: the daily_cap line was not found exactly once';
  END IF;

  EXECUTE replace(installed, before_text, after_text);

  IF md5(pg_get_functiondef(signature::regprocedure)) IS DISTINCT FROM 'e8e018d4a396e23addeeb7f427490446' THEN
    RAISE EXCEPTION 'post-apply failed: fn_offerwall_settle differs from the tested build';
  END IF;
  IF (SELECT p.proacl FROM pg_proc p WHERE p.oid = signature::regprocedure) IS DISTINCT FROM prior_acl THEN
    RAISE EXCEPTION 'post-apply failed: the grants on fn_offerwall_settle changed';
  END IF;
END
$settle$;

COMMIT;

-- =======================================================================
-- ROLLBACK (Tier 3: paste into a new _revert_ migration file to undo)
-- =======================================================================
-- BEGIN;
-- DO $revert$
-- BEGIN
--   EXECUTE replace(
--     pg_get_functiondef('public.fn_offerwall_settle(text,text,text,uuid,text,integer,numeric,integer,jsonb,jsonb)'::regprocedure),
--     $a$CASE WHEN coalesce(p_diamonds, 0) <= 0 THEN 'below_one_diamond' ELSE 'daily_cap' END;$a$,
--     $a$'daily_cap';$a$);
-- END
-- $revert$;
-- COMMIT;
