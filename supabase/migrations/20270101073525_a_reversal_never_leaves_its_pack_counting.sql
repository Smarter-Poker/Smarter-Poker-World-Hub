-- =======================================================================
-- 20270101073525_a_reversal_never_leaves_its_pack_counting.sql
-- =======================================================================
-- TIER:        3
-- AUTHOR:      diamond rulings (Ruling 27, Club Arena #15599)
-- AFFECTS:     public.fn_offerwall_settle
-- IRREVERSIBLE: no
--
-- WHY:
--   A partner's reversal lowers the wallet itself and told nobody about the
--   packs a player bought by card (diamond_purchase_lots). When it takes more
--   than the player's reward Diamonds, a pack went on counting Diamonds that
--   were gone. The next reward credit this function writes then read as
--   purchased, and a Diamond Spin paid regular chips for it.
--   0 reversals had happened when this was written.
--
-- HOW:
--   One line after the reversal's wallet update: fn_ca_clip_purchase_lots, the
--   function every other door uses. Reward Diamonds go first; a pack gives up
--   only what the wallet no longer holds. What the reversal takes, and every
--   other branch, is unchanged.
--
-- ORDER: after Club Arena 20270101034500, which creates that function.
--
-- ROLLBACK (a new migration): restore the body pinned below.
-- =======================================================================

BEGIN;

SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

DO $settle$
DECLARE
  signature constant text := 'public.fn_offerwall_settle(text,text,text,uuid,text,integer,numeric,integer,jsonb,jsonb)';
  body text;
  prior_acl aclitem[];
  old_text constant text := $a$           diamond_balance = v_balance - v_debit,
           updated_at = now()
     WHERE id = p_user_id;$a$;
BEGIN
  IF to_regprocedure('public.fn_ca_clip_purchase_lots(uuid)') IS NULL THEN
    RAISE EXCEPTION 'pre-flight failed: install Club Arena 20270101034500 first';
  END IF;
  body := pg_get_functiondef(signature::regprocedure);
  SELECT p.proacl INTO prior_acl FROM pg_proc p WHERE p.oid = signature::regprocedure;
  IF md5(body) IS DISTINCT FROM 'fb5901f4ca9820bc32e15c04168d1cb1' THEN
    RAISE EXCEPTION 'pre-flight failed: fn_offerwall_settle changed since it was read (md5 %)', md5(body);
  END IF;
  IF (length(body) - length(replace(body, old_text, ''))) / length(old_text) <> 1 THEN
    RAISE EXCEPTION 'pre-flight failed: the reversal is not found exactly once';
  END IF;
  EXECUTE replace(body, old_text, old_text || $b$
    -- A pack never counts Diamonds the wallet no longer holds (Ruling 27).
    PERFORM public.fn_ca_clip_purchase_lots(p_user_id);$b$);
  IF (SELECT p.proacl FROM pg_proc p WHERE p.oid = signature::regprocedure) IS DISTINCT FROM prior_acl THEN
    RAISE EXCEPTION 'post-flight failed: the grants changed';
  END IF;
  IF md5(pg_get_functiondef(signature::regprocedure)) IS DISTINCT FROM '0598eeb275fbf70f768b5c6eddeb2a89' THEN
    RAISE EXCEPTION 'post-flight failed: fn_offerwall_settle is %', md5(pg_get_functiondef(signature::regprocedure));
  END IF;
END
$settle$;

COMMIT;
