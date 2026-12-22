-- =======================================================================
-- 20261222174945_offerwall_diamond_ledger_settle.sql
-- =======================================================================
-- TIER:        2
-- AUTHOR:      offerwall earn diamonds
-- AFFECTS:     public.fn_offerwall_settle
-- IRREVERSIBLE: no
-- NEEDS:       20261222174932_offerwall_diamond_ledger_schema
--
-- WHY:
--   One locked function credits or reverses offerwall diamonds, writes the
--   existing diamond ledger, and records the postback. A retried transaction
--   cannot pay twice. Unknown accounts are logged and not credited.
--   EXECUTE is service_role only.
-- =======================================================================

BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

DO $pre$
BEGIN
  IF to_regclass('public.offerwall_ledger') IS NULL THEN
    RAISE EXCEPTION 'pre-flight failed: public.offerwall_ledger is missing';
  END IF;
  IF to_regprocedure('public.fn_offerwall_settle(text,text,text,uuid,text,integer,numeric,integer,jsonb,jsonb)') IS NOT NULL THEN
    RAISE EXCEPTION 'pre-flight failed: public.fn_offerwall_settle already exists';
  END IF;
END
$pre$;

CREATE OR REPLACE FUNCTION public.fn_offerwall_settle(
  p_provider text,
  p_transaction_id text,
  p_reference_id text,
  p_user_id uuid,
  p_kind text,
  p_diamonds integer,
  p_payout_usd numeric,
  p_daily_cap integer,
  p_fraud_flags jsonb,
  p_raw jsonb
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $fn$
DECLARE
  v_kind text := lower(coalesce(p_kind, ''));
  v_existing public.offerwall_ledger%ROWTYPE;
  v_credit public.offerwall_ledger%ROWTYPE;
  v_balance integer;
  v_used integer := 0;
  v_award integer := 0;
  v_debit integer := 0;
  v_day_start timestamptz;
  v_status text;
  v_ref text;
BEGIN
  IF p_provider IS NULL OR p_transaction_id IS NULL OR p_user_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'status', 'invalid', 'diamonds', 0);
  END IF;
  IF v_kind NOT IN ('credit', 'reversal', 'screenout', 'pending', 'test') THEN
    RETURN jsonb_build_object('ok', false, 'status', 'invalid_kind', 'diamonds', 0);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_user_id) THEN
    INSERT INTO public.offerwall_ledger (
      provider, transaction_id, reference_id, user_id, kind, status,
      payout_usd, diamonds, fraud_flags, raw_payload
    ) VALUES (
      p_provider, p_transaction_id, p_reference_id, NULL, v_kind, 'unknown_user',
      coalesce(p_payout_usd, 0), 0, coalesce(p_fraud_flags, '[]'::jsonb), coalesce(p_raw, '{}'::jsonb)
    )
    ON CONFLICT (provider, transaction_id, kind) DO NOTHING;
    RETURN jsonb_build_object('ok', true, 'status', 'unknown_user', 'diamonds', 0);
  END IF;

  SELECT * INTO v_existing
    FROM public.offerwall_ledger
   WHERE provider = p_provider
     AND transaction_id = p_transaction_id
     AND kind = v_kind;
  IF FOUND THEN
    RETURN jsonb_build_object('ok', true, 'status', 'duplicate', 'diamonds', 0, 'duplicate', true);
  END IF;

  IF v_kind IN ('screenout', 'pending', 'test') THEN
    INSERT INTO public.offerwall_ledger (
      provider, transaction_id, reference_id, user_id, kind, status,
      payout_usd, diamonds, fraud_flags, raw_payload
    ) VALUES (
      p_provider, p_transaction_id, p_reference_id, p_user_id, v_kind, v_kind,
      coalesce(p_payout_usd, 0), 0, coalesce(p_fraud_flags, '[]'::jsonb), coalesce(p_raw, '{}'::jsonb)
    );
    RETURN jsonb_build_object('ok', true, 'status', v_kind, 'diamonds', 0);
  END IF;

  SELECT coalesce(diamonds, 0) INTO v_balance
    FROM public.profiles
   WHERE id = p_user_id
   FOR UPDATE;

  SELECT * INTO v_existing
    FROM public.offerwall_ledger
   WHERE provider = p_provider
     AND transaction_id = p_transaction_id
     AND kind = v_kind;
  IF FOUND THEN
    RETURN jsonb_build_object('ok', true, 'status', 'duplicate', 'diamonds', 0, 'duplicate', true);
  END IF;

  IF v_kind = 'credit' THEN
    IF EXISTS (
      SELECT 1 FROM public.offerwall_ledger
       WHERE provider = p_provider
         AND kind = 'reversal'
         AND (transaction_id = coalesce(p_reference_id, p_transaction_id)
              OR reference_id = p_transaction_id)
         AND status = 'reversed'
    ) THEN
      INSERT INTO public.offerwall_ledger (
        provider, transaction_id, reference_id, user_id, kind, status,
        payout_usd, diamonds, fraud_flags, raw_payload
      ) VALUES (
        p_provider, p_transaction_id, p_reference_id, p_user_id, 'credit', 'already_reversed',
        coalesce(p_payout_usd, 0), 0, coalesce(p_fraud_flags, '[]'::jsonb), coalesce(p_raw, '{}'::jsonb)
      );
      RETURN jsonb_build_object('ok', true, 'status', 'already_reversed', 'diamonds', 0);
    END IF;

    v_day_start := date_trunc('day', timezone('America/Chicago', now())) AT TIME ZONE 'America/Chicago';
    SELECT coalesce(sum(diamonds), 0) INTO v_used
      FROM public.offerwall_ledger
     WHERE user_id = p_user_id
       AND kind = 'credit'
       AND status = 'credited'
       AND created_at >= v_day_start;

    v_award := greatest(0, coalesce(p_diamonds, 0));
    IF p_daily_cap IS NOT NULL AND p_daily_cap >= 0 THEN
      v_award := least(v_award, greatest(0, p_daily_cap - v_used));
    END IF;

    IF v_award <= 0 THEN
      v_status := 'daily_cap';
    ELSE
      v_status := 'credited';
      UPDATE public.profiles
         SET diamonds = v_balance + v_award,
             diamond_balance = v_balance + v_award,
             updated_at = now()
       WHERE id = p_user_id;
      v_ref := 'offerwall:' || p_provider || ':' || p_transaction_id || ':credit';
      INSERT INTO public.diamond_transactions (
        user_id, amount, transaction_type, type, description,
        balance_after, reference_id, metadata
      ) VALUES (
        p_user_id, v_award, 'offerwall_reward', 'offerwall_reward',
        'Offerwall reward from ' || p_provider,
        v_balance + v_award, v_ref,
        jsonb_build_object('provider', p_provider, 'transaction_id', p_transaction_id, 'payout_usd', p_payout_usd)
      );
    END IF;

    INSERT INTO public.offerwall_ledger (
      provider, transaction_id, reference_id, user_id, kind, status,
      payout_usd, diamonds, fraud_flags, raw_payload
    ) VALUES (
      p_provider, p_transaction_id, p_reference_id, p_user_id, 'credit', v_status,
      coalesce(p_payout_usd, 0), v_award, coalesce(p_fraud_flags, '[]'::jsonb), coalesce(p_raw, '{}'::jsonb)
    );
    RETURN jsonb_build_object('ok', true, 'status', v_status, 'diamonds', v_award);
  END IF;

  SELECT * INTO v_credit
    FROM public.offerwall_ledger
   WHERE provider = p_provider
     AND kind = 'credit'
     AND transaction_id = coalesce(nullif(p_reference_id, ''), p_transaction_id)
   FOR UPDATE;

  IF NOT FOUND OR v_credit.status <> 'credited' THEN
    INSERT INTO public.offerwall_ledger (
      provider, transaction_id, reference_id, user_id, kind, status,
      payout_usd, diamonds, fraud_flags, raw_payload
    ) VALUES (
      p_provider, p_transaction_id, p_reference_id, p_user_id, 'reversal', 'reversal_without_credit',
      coalesce(p_payout_usd, 0), 0, coalesce(p_fraud_flags, '[]'::jsonb), coalesce(p_raw, '{}'::jsonb)
    );
    RETURN jsonb_build_object('ok', true, 'status', 'reversal_without_credit', 'diamonds', 0);
  END IF;

  v_debit := least(v_credit.diamonds, greatest(v_balance, 0));
  IF v_debit > 0 THEN
    UPDATE public.profiles
       SET diamonds = v_balance - v_debit,
           diamond_balance = v_balance - v_debit,
           updated_at = now()
     WHERE id = p_user_id;
    v_ref := 'offerwall:' || p_provider || ':' || p_transaction_id || ':reversal';
    INSERT INTO public.diamond_transactions (
      user_id, amount, transaction_type, type, description,
      balance_after, reference_id, metadata
    ) VALUES (
      p_user_id, -v_debit, 'offerwall_reversal', 'offerwall_reversal',
      'Offerwall reversal from ' || p_provider,
      v_balance - v_debit, v_ref,
      jsonb_build_object('provider', p_provider, 'transaction_id', p_transaction_id, 'reference_id', p_reference_id)
    );
  END IF;

  UPDATE public.offerwall_ledger
     SET status = 'reversed'
   WHERE id = v_credit.id;

  INSERT INTO public.offerwall_ledger (
    provider, transaction_id, reference_id, user_id, kind, status,
    payout_usd, diamonds, unrecovered_diamonds, fraud_flags, raw_payload
  ) VALUES (
    p_provider, p_transaction_id, p_reference_id, p_user_id, 'reversal', 'reversed',
    coalesce(p_payout_usd, 0), -v_debit, v_credit.diamonds - v_debit,
    coalesce(p_fraud_flags, '[]'::jsonb), coalesce(p_raw, '{}'::jsonb)
  );

  RETURN jsonb_build_object(
    'ok', true,
    'status', 'reversed',
    'diamonds', -v_debit,
    'unrecovered', v_credit.diamonds - v_debit
  );
END
$fn$;

REVOKE ALL ON FUNCTION public.fn_offerwall_settle(text, text, text, uuid, text, integer, numeric, integer, jsonb, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_offerwall_settle(text, text, text, uuid, text, integer, numeric, integer, jsonb, jsonb) TO service_role;

DO $post$
BEGIN
  IF to_regprocedure('public.fn_offerwall_settle(text,text,text,uuid,text,integer,numeric,integer,jsonb,jsonb)') IS NULL THEN
    RAISE EXCEPTION 'post-apply failed: fn_offerwall_settle missing';
  END IF;
END
$post$;

NOTIFY pgrst, 'reload schema';

COMMIT;
