-- =======================================================================
-- 20261223012501_offerwall_screenout_consolation.sql
-- =======================================================================
-- TIER:        3
-- AUTHOR:      survey screen-out consolation hotfix
-- AFFECTS:     public.fn_offerwall_settle
-- IRREVERSIBLE: no
-- NEEDS:       20261223012500_offerwall_activity_screened_out
--
-- WHY:
--   A player who is screened out of a survey currently receives nothing.
--   The owner hit that on a CPX Research survey inside Offerwall.GG.
--   When a provider reports screen-out, disqualification, or terminate,
--   credit 50% of the Diamonds the offer listed, floored, once per provider
--   transaction id. If the listed payout is missing, consolation is 0.
--   If the provider actually paid a screen-out amount, credit that too.
--   The whole screen-out credit counts inside the ordinary 5000 Diamonds
--   per day cap. Record activity event screened_out. Diamonds are play
--   money with no cash value.
--
-- ROLLBACK:
--   Reinstall the function body from
--   20261222204116_offerwall_admantum_reversal_lookup.sql after confirming
--   that body is still the intended predecessor. The installed body read
--   before this replacement is pinned below.
-- =======================================================================

BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

DO $pre$
BEGIN
  IF to_regprocedure('public.fn_offerwall_settle(text,text,text,uuid,text,integer,numeric,integer,jsonb,jsonb)') IS NULL THEN
    RAISE EXCEPTION 'pre-flight failed: public.fn_offerwall_settle is missing';
  END IF;
  IF to_regclass('public.offerwall_user_activity') IS NULL THEN
    RAISE EXCEPTION 'pre-flight failed: public.offerwall_user_activity is missing';
  END IF;
  -- Body installed in production, read back before this replacement.
  IF md5(pg_get_functiondef('public.fn_offerwall_settle(text,text,text,uuid,text,integer,numeric,integer,jsonb,jsonb)'::regprocedure))
     IS DISTINCT FROM 'd5163eeb81e247c10f3ca47289902c38' THEN
    RAISE EXCEPTION 'pre-flight failed: fn_offerwall_settle changed since it was read';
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
  v_reference text;
  v_offer text;
  v_amount text;
  v_provider_award integer := 0;
  v_consolation integer := 0;
  v_listed integer := 0;
  v_want integer := 0;
  v_offer_id text;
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

  IF v_kind IN ('pending', 'test') THEN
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

  IF v_kind = 'screenout' THEN
    v_day_start := date_trunc('day', timezone('America/Chicago', now())) AT TIME ZONE 'America/Chicago';

    v_listed := greatest(0, coalesce(nullif(coalesce(p_raw, '{}'::jsonb)->>'listedDiamonds', '')::integer, 0));
    IF v_listed > 0 THEN
      v_consolation := floor(v_listed * 0.5);
    ELSE
      v_consolation := 0;
    END IF;

    -- Provider screen-out pay is separate, and only when the provider
    -- actually paid. A missing listed amount does not invent a consolation.
    IF greatest(0, coalesce(p_diamonds, 0)) > 0 OR coalesce(p_payout_usd, 0) > 0 THEN
      v_provider_award := greatest(0, coalesce(p_diamonds, 0));
    ELSE
      v_provider_award := 0;
    END IF;

    v_want := v_consolation + v_provider_award;
    SELECT coalesce(sum(diamonds), 0) INTO v_used
      FROM public.offerwall_ledger
     WHERE user_id = p_user_id
       AND created_at >= v_day_start
       AND (
         (kind = 'credit' AND status = 'credited')
         OR (kind = 'screenout' AND status = 'screened_out' AND diamonds > 0)
       );
    IF p_daily_cap IS NOT NULL AND p_daily_cap >= 0 THEN
      v_award := least(v_want, greatest(0, p_daily_cap - v_used));
    ELSE
      v_award := v_want;
    END IF;

    IF v_award > 0 THEN
      UPDATE public.profiles
         SET diamonds = v_balance + v_award,
             diamond_balance = v_balance + v_award,
             updated_at = now()
       WHERE id = p_user_id;
      v_ref := 'offerwall:' || p_provider || ':' || p_transaction_id || ':screenout';
      INSERT INTO public.diamond_transactions (
        user_id, amount, transaction_type, type, description,
        balance_after, reference_id, metadata
      ) VALUES (
        p_user_id, v_award, 'offerwall_screenout', 'offerwall_screenout',
        'Survey screen-out credit',
        v_balance + v_award, v_ref,
        jsonb_build_object(
          'provider', p_provider,
          'transaction_id', p_transaction_id,
          'listed_diamonds', v_listed,
          'consolation', v_consolation,
          'provider_diamonds', v_provider_award,
          'payout_usd', p_payout_usd
        )
      );
    END IF;

    INSERT INTO public.offerwall_ledger (
      provider, transaction_id, reference_id, user_id, kind, status,
      payout_usd, diamonds, fraud_flags, raw_payload
    ) VALUES (
      p_provider, p_transaction_id, p_reference_id, p_user_id, 'screenout', 'screened_out',
      coalesce(p_payout_usd, 0), v_award, coalesce(p_fraud_flags, '[]'::jsonb), coalesce(p_raw, '{}'::jsonb)
    );

    v_offer_id := coalesce(
      nullif(p_raw->'query'->>'offerId', ''),
      nullif(p_raw->'query'->>'offer_id', ''),
      nullif(p_raw->'query'->>'of_id', ''),
      nullif(p_raw->'body'->>'offerId', ''),
      nullif(p_raw->'body'->>'offer_id', ''),
      nullif(p_raw->'body'->>'of_id', ''),
      nullif(p_raw->'query'->>'survey_id', ''),
      p_transaction_id
    );
    INSERT INTO public.offerwall_user_activity (
      user_id, provider, offer_id, event, transaction_id, diamonds, title
    ) VALUES (
      p_user_id, p_provider, v_offer_id, 'screened_out', p_transaction_id, v_award,
      'Survey screen-out'
    )
    ON CONFLICT DO NOTHING;

    RETURN jsonb_build_object(
      'ok', true,
      'status', 'screened_out',
      'diamonds', v_award,
      'consolation', v_consolation,
      'provider_diamonds', v_provider_award
    );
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
       AND created_at >= v_day_start
       AND (
         (kind = 'credit' AND status = 'credited')
         OR (kind = 'screenout' AND status = 'screened_out' AND diamonds > 0)
       );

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

  v_reference := coalesce(nullif(p_reference_id, ''), p_transaction_id);

  SELECT * INTO v_credit
    FROM public.offerwall_ledger
   WHERE provider = p_provider
     AND kind = 'credit'
     AND transaction_id = v_reference
   FOR UPDATE;

  -- AdMantum reversals arrive with a new transaction id. Match the still-credited
  -- row for this user and offer, and the same virtual-currency amount when sent.
  IF NOT FOUND AND p_provider = 'admantum' THEN
    v_offer := coalesce(
      nullif(p_raw->'query'->>'offer_id', ''),
      nullif(p_raw->'body'->>'offer_id', ''),
      nullif(p_raw->'query'->>'of_id', ''),
      nullif(p_raw->'body'->>'of_id', ''),
      ''
    );
    v_amount := coalesce(
      nullif(p_raw->'query'->>'amount', ''),
      nullif(p_raw->'body'->>'amount', ''),
      nullif(p_raw->'query'->>'virtual_currency', ''),
      nullif(p_raw->'body'->>'virtual_currency', ''),
      ''
    );
    IF v_offer <> '' THEN
      SELECT * INTO v_credit
        FROM public.offerwall_ledger
       WHERE provider = 'admantum'
         AND user_id = p_user_id
         AND kind = 'credit'
         AND status = 'credited'
         AND coalesce(
           nullif(raw_payload->'query'->>'offer_id', ''),
           nullif(raw_payload->'body'->>'offer_id', ''),
           nullif(raw_payload->'query'->>'of_id', ''),
           nullif(raw_payload->'body'->>'of_id', ''),
           ''
         ) = v_offer
         AND (
           v_amount = ''
           OR coalesce(
             nullif(raw_payload->'query'->>'amount', ''),
             nullif(raw_payload->'body'->>'amount', ''),
             nullif(raw_payload->'query'->>'virtual_currency', ''),
             nullif(raw_payload->'body'->>'virtual_currency', ''),
             ''
           ) = v_amount
         )
       ORDER BY created_at DESC
       LIMIT 1
       FOR UPDATE;
      IF FOUND THEN
        v_reference := v_credit.transaction_id;
      END IF;
    END IF;
  END IF;

  IF NOT FOUND OR v_credit.status <> 'credited' THEN
    INSERT INTO public.offerwall_ledger (
      provider, transaction_id, reference_id, user_id, kind, status,
      payout_usd, diamonds, fraud_flags, raw_payload
    ) VALUES (
      p_provider, p_transaction_id, v_reference, p_user_id, 'reversal', 'reversal_without_credit',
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
      jsonb_build_object('provider', p_provider, 'transaction_id', p_transaction_id, 'reference_id', v_reference)
    );
  END IF;

  UPDATE public.offerwall_ledger
     SET status = 'reversed'
   WHERE id = v_credit.id;

  INSERT INTO public.offerwall_ledger (
    provider, transaction_id, reference_id, user_id, kind, status,
    payout_usd, diamonds, unrecovered_diamonds, fraud_flags, raw_payload
  ) VALUES (
    p_provider, p_transaction_id, v_reference, p_user_id, 'reversal', 'reversed',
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
  IF position('listedDiamonds' in pg_get_functiondef('public.fn_offerwall_settle(text,text,text,uuid,text,integer,numeric,integer,jsonb,jsonb)'::regprocedure)) = 0 THEN
    RAISE EXCEPTION 'post-apply failed: screen-out consolation is missing';
  END IF;
  IF position('floor(v_listed * 0.5)' in pg_get_functiondef('public.fn_offerwall_settle(text,text,text,uuid,text,integer,numeric,integer,jsonb,jsonb)'::regprocedure)) = 0 THEN
    RAISE EXCEPTION 'post-apply failed: half-listed screen-out consolation is missing';
  END IF;
  IF position('admantum' in pg_get_functiondef('public.fn_offerwall_settle(text,text,text,uuid,text,integer,numeric,integer,jsonb,jsonb)'::regprocedure)) = 0 THEN
    RAISE EXCEPTION 'post-apply failed: AdMantum reversal lookup is missing';
  END IF;
END
$post$;

NOTIFY pgrst, 'reload schema';

COMMIT;
