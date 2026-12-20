-- Tier 3. Owner-approved first-verification reward for tom5274.
-- The original signup Mint timed out before the supply scan repair. Preserve
-- the 100 referral Diamonds. Reuse the normal key and bound verification.
-- No caller-supplied payee or amount. Installation moves nothing. The service
-- must preview the full transaction before committing the same reviewed facts.
-- See .agent/audits/2026-12-20-phone-receipt-settlement.md.
BEGIN;
SET LOCAL lock_timeout = '2s';

DO $pre$
BEGIN
  IF md5(pg_get_functiondef('public.fn_ca_mint(text,text,uuid,numeric,text,text,text)'::regprocedure))
       IS DISTINCT FROM 'ff54999011854ea4aaed8c2fd6792532'
     OR md5(pg_get_functiondef('public.fn_prepare_phone_diamond_receipt(uuid)'::regprocedure))
       IS DISTINCT FROM '485bebae36bd5a4882c5f1604deabead'
     OR md5(pg_get_functiondef('smarter_private.arena_phone_paid(uuid)'::regprocedure))
       IS DISTINCT FROM '83e38ce0a0f4c7c0a537ea829e6c80c0' THEN
    RAISE EXCEPTION 'Review current phone reward and Mint contracts';
  END IF;
END $pre$;

CREATE FUNCTION public.fn_settle_failed_phone_reward(p_commit boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $settle$
DECLARE
  player uuid;
  op text;
  answer jsonb;
  tx uuid;
  expected CONSTANT bigint := 100;
  proof_time CONSTANT timestamptz := '2026-12-20 19:07:00.670997+00';
  failure_time CONSTANT timestamptz := '2026-12-20 19:15:01.83319+00';
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Verified service only' USING ERRCODE='42501';
  END IF;
  SELECT p.id INTO STRICT player FROM public.profiles p
    JOIN public.arena_onboarding_deliveries d ON d.user_id=p.id
   WHERE p.username='tom5274' AND p.created_at='2026-12-20 19:02:40.849689+00'
     AND d.kind='arena_phone_reward' AND d.created_at=proof_time;
  op := 'signup:'||player;
  PERFORM pg_advisory_xact_lock(hashtextextended('arena-onboarding:'||player,0));
  IF EXISTS (SELECT FROM public.financial_alerts WHERE source='arena_phone_reward_settlement') THEN
    RAISE EXCEPTION 'Existing settlement. Verify its receipts';
  END IF;
  BEGIN
    PERFORM FROM public.arena_onboarding_deliveries d
      WHERE d.user_id=player AND d.kind='arena_phone_reward'
        AND d.created_at=proof_time AND d.decided_at=failure_time
        AND d.status='failed' AND d.reason='PAM01' AND d.attempts=3 AND d.message_id IS NULL
      FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Missing or changed failed receipt'; END IF;

    PERFORM FROM public.profiles p
      JOIN smarter_private.sp_real_humans h ON h.id=p.id
      JOIN public.arena_phone_bindings b ON b.user_id=p.id
      WHERE p.id=player AND p.phone_verified IS TRUE
        AND p.created_at>='2026-09-03 01:53:41+00' AND p.created_at<=proof_time
        AND p.diamonds=expected AND p.diamond_balance=expected
        AND b.phone_hash=encode(extensions.digest('signup-phone:'||substr(p.phone,2),'sha256'),'hex')
      FOR UPDATE OF p;
    IF NOT FOUND THEN RAISE EXCEPTION 'Phone, player or balance changed'; END IF;

    IF EXISTS (SELECT FROM public.ca_op_claims WHERE fn_name='fn_ca_mint' AND op_id IN (op,'seed:'||player))
      OR EXISTS (SELECT FROM public.ca_mint_ledger WHERE op_id IN (op,'seed:'||player))
      OR EXISTS (SELECT FROM public.diamond_transactions WHERE user_id=player
          AND (reference_id=op OR transaction_type='signup_bonus' OR amount=500))
      OR EXISTS (SELECT FROM public.ca_manual_adjustments WHERE target_id=player AND asset='diamonds')
      THEN RAISE EXCEPTION 'Prior or ambiguous Diamond credit'; END IF;
    -- Revalidate the original binding and serialize with the live verifier.
    IF public.fn_prepare_phone_diamond_receipt(player) IS DISTINCT FROM true THEN
      RAISE EXCEPTION 'Phone already used';
    END IF;

    answer := public.fn_ca_mint('diamonds','player',player,500,
        'Phone verification: 500 Diamonds',op,'promotional');
    IF (answer->>'ok')::boolean IS DISTINCT FROM true OR (answer->>'replayed')::boolean IS DISTINCT FROM false
       OR smarter_private.arena_phone_paid(player) IS DISTINCT FROM true
       OR NOT EXISTS (SELECT FROM public.profiles WHERE id=player
            AND diamonds=expected+500 AND diamond_balance=expected+500)
       OR NOT EXISTS (SELECT FROM public.ca_op_claims WHERE fn_name='fn_ca_mint'
            AND op_id=op AND finalized_at IS NOT NULL AND result=answer) THEN
      RAISE EXCEPTION 'Phone reward did not reconcile';
    END IF;
    SELECT t.id INTO STRICT tx FROM public.diamond_transactions t
      JOIN public.ca_mint_ledger m ON m.diamond_tx_id=t.id AND m.holder_id=t.user_id
      WHERE t.user_id=player AND t.reference_id=op AND m.op_id=op
        AND t.issuance_class='promotional' AND t.amount=500 AND m.amount=500
        AND m.balance_before=expected AND m.balance_after=expected+500 AND t.balance_after=expected+500;

    INSERT INTO public.financial_alerts(severity,source,message,context,resolved,resolved_at,resolution)
      VALUES ('info','arena_phone_reward_settlement','First verification had no matching Mint receipt',
        jsonb_build_object('user_id',player,'op_id',op,'transaction',tx,'verified_at',proof_time,
          'failed_at',failure_time,'reason','PAM01','attempts',3,'before',expected,'after',expected+500),
        true,now(),'Paid 500 promotional Diamonds once under the original signup key after verifying the failed receipt, binding and credit history.');
    -- The ordinary sender may now confirm the credit. It cannot issue money.
    UPDATE public.arena_onboarding_deliveries SET status='pending',reason=NULL,attempts=0,
        decided_at=NULL,due_at=now() WHERE user_id=player AND kind='arena_phone_reward'
          AND status='failed' AND reason='PAM01';
    IF NOT FOUND THEN RAISE EXCEPTION 'Receipt moved'; END IF;
    IF NOT EXISTS (SELECT FROM public.financial_alerts WHERE source='arena_phone_reward_settlement'
      AND resolved IS TRUE AND context->>'op_id'=op AND context->>'transaction'=tx::text) THEN
      RAISE EXCEPTION 'Missing resolution';
    END IF;
    IF p_commit IS NOT TRUE THEN RAISE EXCEPTION 'Preview' USING ERRCODE='P5501'; END IF;
  EXCEPTION WHEN SQLSTATE 'P5501' THEN
    IF p_commit IS TRUE OR tx IS NULL THEN RAISE; END IF;
    RETURN jsonb_build_object('committed',false,'before',expected,'diamonds',500,'after',expected+500);
  END;
  RETURN jsonb_build_object('committed',true,'before',expected,'diamonds',500,'after',expected+500);
END $settle$;
REVOKE ALL ON FUNCTION public.fn_settle_failed_phone_reward(boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_settle_failed_phone_reward(boolean) TO service_role;
DO $post$
BEGIN
  IF has_function_privilege('anon','public.fn_settle_failed_phone_reward(boolean)','EXECUTE')
     OR has_function_privilege('authenticated','public.fn_settle_failed_phone_reward(boolean)','EXECUTE')
     OR NOT has_function_privilege('service_role','public.fn_settle_failed_phone_reward(boolean)','EXECUTE') THEN
    RAISE EXCEPTION 'Unexpected settlement privilege';
  END IF;
END $post$;
COMMIT;

-- ROLLBACK as a new migration. Retain receipts and never claw back funds.
-- BEGIN;
-- DROP FUNCTION public.fn_settle_failed_phone_reward(boolean);
-- COMMIT;
