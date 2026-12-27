-- =======================================================================
-- micro_task_fraud_holds_need_owner_review.sql
-- =======================================================================
-- TIER:        3
-- AUTHOR:      micro tasks fraud protection
-- AFFECTS:     public.fn_offerwall_settle, public.fn_offerwall_release_due_holds,
--              public.fn_offerwall_review_fraud_hold
-- IRREVERSIBLE: no
--
-- WHY:
--   Micro Tasks paid a verified partner credit at once unless it was 5,000
--   Diamonds or more. Partner fraud flags were stored and ignored. A farmed
--   conversion could be paid, then clawed back, which is how publisher
--   accounts get closed. A fraud hold must keep the existing 7-day large
--   reward hold, the $1 = 100 Diamonds rate, and the 500/day screen-out cap.
--
-- HOW:
--   fn_offerwall_settle holds a credit when p_raw.fraudHold is true, using
--   the same held status and a release_at, and does not credit the balance.
--   fn_offerwall_release_due_holds skips those rows. A new review function
--   releases or rejects one hold once, under the player lock.
--   Payment amounts, consolation caps and dedup are unchanged.
--
-- ROLLBACK (a new migration): restore the pinned settle and release bodies,
--   then DROP FUNCTION public.fn_offerwall_review_fraud_hold(uuid, text).
-- =======================================================================

BEGIN;

SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

DO $settle$
DECLARE
  signature constant text := 'public.fn_offerwall_settle(text,text,text,uuid,text,integer,numeric,integer,jsonb,jsonb)';
  body text;
  prior_acl aclitem[];
  prior_config text[];
  old_text text := $a$    ELSIF v_award >= 5000 AND NOT EXISTS ($a$;
  new_text text := $b$    ELSIF coalesce(p_raw->>'fraudHold', '') = 'true' OR (v_award >= 5000 AND NOT EXISTS ($b$;
BEGIN
  IF to_regprocedure(signature) IS NULL THEN
    RAISE EXCEPTION 'pre-flight failed: fn_offerwall_settle is missing';
  END IF;
  body := pg_get_functiondef(signature::regprocedure);
  SELECT p.proacl, p.proconfig INTO prior_acl, prior_config FROM pg_proc p WHERE p.oid = signature::regprocedure;
  IF md5(body) IS DISTINCT FROM 'bad2242021d31a1e81ed428a3cff6a6b' THEN
    RAISE EXCEPTION 'pre-flight failed: fn_offerwall_settle changed since it was read (md5 %)', md5(body);
  END IF;
  IF (length(body) - length(replace(body, old_text, ''))) / length(old_text) <> 1 THEN
    RAISE EXCEPTION 'pre-flight failed: fraud-hold edit is not found exactly once';
  END IF;
  -- The extra opening parenthesis needs a matching close on the EXISTS clause.
  body := replace(body, old_text, new_text);
  old_text := $a$         AND oua.offer_id IN (btrim(p_raw->>'offerId'), p_provider || ':' || btrim(p_raw->>'offerId'))
    ) THEN
      v_status := 'held';
      v_release_at := now() + interval '7 days';$a$;
  new_text := $b$         AND oua.offer_id IN (btrim(p_raw->>'offerId'), p_provider || ':' || btrim(p_raw->>'offerId'))
    )) THEN
      v_status := 'held';
      v_release_at := now() + interval '7 days';$b$;
  IF (length(body) - length(replace(body, old_text, ''))) / length(old_text) <> 1 THEN
    RAISE EXCEPTION 'pre-flight failed: fraud-hold close edit is not found exactly once';
  END IF;
  body := replace(body, old_text, new_text);
  EXECUTE body;
  IF position('fraudHold' in pg_get_functiondef(signature::regprocedure)) = 0 THEN
    RAISE EXCEPTION 'post-apply failed: fn_offerwall_settle does not hold fraud credits';
  END IF;
  IF position('v_award >= 5000' in pg_get_functiondef(signature::regprocedure)) = 0 THEN
    RAISE EXCEPTION 'post-apply failed: the 5000 Diamond hold was removed';
  END IF;
  IF (SELECT p.proacl IS DISTINCT FROM prior_acl OR p.proconfig IS DISTINCT FROM prior_config
        FROM pg_proc p WHERE p.oid = signature::regprocedure) THEN
    RAISE EXCEPTION 'post-apply failed: fn_offerwall_settle grants or settings changed';
  END IF;
END
$settle$;

DO $release$
DECLARE
  signature constant text := 'public.fn_offerwall_release_due_holds(uuid)';
  body text;
  prior_acl aclitem[];
  prior_config text[];
  old_text text := $a$       AND status = 'held'
       AND release_at <= now()$a$;
  new_text text := $b$       AND status = 'held'
       AND release_at <= now()
       AND coalesce(raw_payload->>'fraudHold', '') <> 'true'$b$;
BEGIN
  IF to_regprocedure(signature) IS NULL THEN
    RAISE EXCEPTION 'pre-flight failed: fn_offerwall_release_due_holds is missing';
  END IF;
  body := pg_get_functiondef(signature::regprocedure);
  SELECT p.proacl, p.proconfig INTO prior_acl, prior_config FROM pg_proc p WHERE p.oid = signature::regprocedure;
  IF md5(body) IS DISTINCT FROM 'b1c393bab5ecbcdd9d6beba7e1940fe4' THEN
    RAISE EXCEPTION 'pre-flight failed: fn_offerwall_release_due_holds changed since it was read (md5 %)', md5(body);
  END IF;
  IF (length(body) - length(replace(body, old_text, ''))) / length(old_text) <> 1 THEN
    RAISE EXCEPTION 'pre-flight failed: fraud-hold skip is not found exactly once';
  END IF;
  body := replace(body, old_text, new_text);
  EXECUTE body;
  IF position('fraudHold' in pg_get_functiondef(signature::regprocedure)) = 0 THEN
    RAISE EXCEPTION 'post-apply failed: due-hold release still pays fraud holds';
  END IF;
  IF (SELECT p.proacl IS DISTINCT FROM prior_acl OR p.proconfig IS DISTINCT FROM prior_config
        FROM pg_proc p WHERE p.oid = signature::regprocedure) THEN
    RAISE EXCEPTION 'post-apply failed: fn_offerwall_release_due_holds grants or settings changed';
  END IF;
END
$release$;

DO $new$
BEGIN
  IF to_regprocedure('public.fn_offerwall_review_fraud_hold(uuid,text)') IS NOT NULL THEN
    RAISE EXCEPTION 'pre-flight failed: fn_offerwall_review_fraud_hold already exists';
  END IF;
END
$new$;

CREATE FUNCTION public.fn_offerwall_review_fraud_hold(p_ledger_id uuid, p_action text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'extensions'
AS $function$
DECLARE
  v_row public.offerwall_ledger%ROWTYPE;
  v_balance bigint;
  v_action text := lower(coalesce(p_action, ''));
BEGIN
  IF p_ledger_id IS NULL OR v_action NOT IN ('release', 'reject') THEN
    RETURN jsonb_build_object('ok', false, 'status', 'invalid', 'diamonds', 0);
  END IF;

  SELECT * INTO v_row
    FROM public.offerwall_ledger
   WHERE id = p_ledger_id
   FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'status', 'missing', 'diamonds', 0);
  END IF;
  IF v_row.kind <> 'credit' OR v_row.status <> 'held' OR coalesce(v_row.raw_payload->>'fraudHold', '') <> 'true' THEN
    RETURN jsonb_build_object('ok', false, 'status', 'not_a_fraud_hold', 'diamonds', 0);
  END IF;

  SELECT coalesce(diamonds, 0) INTO v_balance
    FROM public.profiles
   WHERE id = v_row.user_id
   FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'status', 'unknown_user', 'diamonds', 0);
  END IF;

  -- Re-read under the player lock so a reversal and a review cannot both win.
  SELECT * INTO v_row
    FROM public.offerwall_ledger
   WHERE id = p_ledger_id
   FOR UPDATE;
  IF v_row.status <> 'held' OR coalesce(v_row.raw_payload->>'fraudHold', '') <> 'true' THEN
    RETURN jsonb_build_object('ok', true, 'status', 'duplicate', 'diamonds', 0, 'duplicate', true);
  END IF;

  IF v_action = 'reject' THEN
    UPDATE public.offerwall_ledger
       SET status = 'reversed',
           raw_payload = coalesce(raw_payload, '{}'::jsonb) || jsonb_build_object('fraudReview', 'rejected')
     WHERE id = v_row.id;
    RETURN jsonb_build_object('ok', true, 'status', 'rejected', 'diamonds', 0);
  END IF;

  v_balance := v_balance + v_row.diamonds;
  INSERT INTO public.diamond_transactions (
    user_id, amount, transaction_type, type, description,
    balance_after, reference_id, metadata
  ) VALUES (
    v_row.user_id, v_row.diamonds, 'offerwall_reward', 'offerwall_reward',
    'Offerwall reward from ' || v_row.provider,
    v_balance, 'offerwall:' || v_row.provider || ':' || v_row.transaction_id || ':credit',
    jsonb_build_object(
      'provider', v_row.provider,
      'transaction_id', v_row.transaction_id,
      'payout_usd', v_row.payout_usd,
      'held_since', v_row.created_at,
      'fraud_review', 'released'
    )
  );
  UPDATE public.profiles
     SET diamonds = v_balance,
         diamond_balance = v_balance,
         updated_at = now()
   WHERE id = v_row.user_id;
  UPDATE public.offerwall_ledger
     SET status = 'credited',
         raw_payload = coalesce(raw_payload, '{}'::jsonb) || jsonb_build_object('fraudReview', 'released')
   WHERE id = v_row.id;

  RETURN jsonb_build_object(
    'ok', true,
    'status', 'credited',
    'diamonds', v_row.diamonds,
    'user_id', v_row.user_id,
    'provider', v_row.provider,
    'transaction_id', v_row.transaction_id
  );
END
$function$;

REVOKE ALL ON FUNCTION public.fn_offerwall_review_fraud_hold(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_offerwall_review_fraud_hold(uuid, text) TO service_role;

COMMIT;
