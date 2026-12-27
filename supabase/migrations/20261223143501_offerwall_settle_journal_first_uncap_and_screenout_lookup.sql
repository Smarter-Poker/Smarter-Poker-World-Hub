-- =======================================================================
-- 20261223143501_offerwall_settle_journal_first_uncap_and_screenout_lookup.sql
-- =======================================================================
-- TIER:        3
-- AUTHOR:      db-settlement
-- AFFECTS:     public.fn_offerwall_settle
-- IRREVERSIBLE: no
-- NEEDS:       20261223012501_offerwall_screenout_consolation,
--              20261223143500_offerwall_activity_listed_diamonds_and_missing_claim
--
-- WHY:
--   1. DR6 refusal (#4600 root cause): fn_offerwall_settle updated
--      public.profiles BEFORE inserting into public.diamond_transactions,
--      causing fn_ca_audit_diamond_change (DR6) to refuse every real
--      player payout with P0406.
--   2. Daily earning cap on partner-paid completions: Earn Diamonds
--      supports high-payout multi-milestone completions (up to 130,080+
--      Diamonds) where Smarter.Poker receives 100% partner revenue first.
--      When p_daily_cap IS NULL (new default), partner-paid credits and
--      partner-paid screen-out awards have no daily ceiling, while
--      $0-revenue out-of-pocket screen-out consolations enforce a daily
--      consolation ceiling (default 500 Diamonds/day via consolationDailyCap).
--   3. Screen-out listed_diamonds fallback lookup: Determine v_offer_id
--      before computing v_listed, falling back to
--      offerwall_user_activity.listed_diamonds and
--      micro_task_offers.payout_diamonds so payout=0 screen-out callbacks
--      always pay 50% consolation.
--
-- HOW:
--   - Pin installed fn_offerwall_settle body md5 f5dd25a2411cb89ecf6395cdfc28aec6.
--   - Replace public.fn_offerwall_settle (unchanged signature, SECURITY DEFINER,
--     SET search_path = public, extensions) with journal-before-balance ordering
--     in screenout, credit, and reversal; uncapped partner-paid awards when
--     p_daily_cap IS NULL; 500/day out-of-pocket consolation ceiling; and
--     offer_id-first listed_diamonds lookup.
-- =======================================================================

BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

DO $pre$
BEGIN
  IF to_regprocedure('public.fn_offerwall_settle(text,text,text,uuid,text,integer,numeric,integer,jsonb,jsonb)') IS NULL THEN
    RAISE EXCEPTION 'pre-flight failed: public.fn_offerwall_settle is missing';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'offerwall_user_activity'
      AND column_name = 'listed_diamonds'
  ) THEN
    RAISE EXCEPTION 'pre-flight failed: offerwall_user_activity.listed_diamonds must be installed first';
  END IF;
  -- Exact installed production body read via pg_get_functiondef on 2026-12-23.
  IF md5(pg_get_functiondef('public.fn_offerwall_settle(text,text,text,uuid,text,integer,numeric,integer,jsonb,jsonb)'::regprocedure))
     IS DISTINCT FROM 'f5dd25a2411cb89ecf6395cdfc28aec6' THEN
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
SET search_path = public, extensions
AS $fn$
DECLARE
  v_kind text := lower(coalesce(p_kind, ''));
  v_existing public.offerwall_ledger%ROWTYPE;
  v_credit public.offerwall_ledger%ROWTYPE;
  v_balance integer;
  v_used integer := 0;
  v_consolation_used integer := 0;
  v_consolation_cap integer := 500;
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

    v_offer_id := coalesce(
      nullif(btrim(coalesce(p_raw->>'offerId', '')), ''),
      nullif(btrim(coalesce(p_raw->>'offer_id', '')), ''),
      nullif(btrim(coalesce(p_raw->'query'->>'offerId', '')), ''),
      nullif(btrim(coalesce(p_raw->'query'->>'offer_id', '')), ''),
      nullif(btrim(coalesce(p_raw->'query'->>'offerid', '')), ''),
      nullif(btrim(coalesce(p_raw->'query'->>'of_id', '')), ''),
      nullif(btrim(coalesce(p_raw->'query'->>'OfferId', '')), ''),
      nullif(btrim(coalesce(p_raw->'query'->>'survey_id', '')), ''),
      nullif(btrim(coalesce(p_raw->'query'->>'surveyId', '')), ''),
      nullif(btrim(coalesce(p_raw->'query'->>'lt_campaign_id', '')), ''),
      nullif(btrim(coalesce(p_raw->'query'->>'campaign_id', '')), ''),
      nullif(btrim(coalesce(p_raw->'query'->>'oid', '')), ''),
      nullif(btrim(coalesce(p_raw->'query'->>'v2sid', '')), ''),
      nullif(btrim(coalesce(p_raw->'body'->>'offerId', '')), ''),
      nullif(btrim(coalesce(p_raw->'body'->>'offer_id', '')), ''),
      nullif(btrim(coalesce(p_raw->'body'->>'offerid', '')), ''),
      nullif(btrim(coalesce(p_raw->'body'->>'of_id', '')), ''),
      nullif(btrim(coalesce(p_raw->'body'->>'OfferId', '')), ''),
      nullif(btrim(coalesce(p_raw->'body'->>'survey_id', '')), ''),
      nullif(btrim(coalesce(p_raw->'body'->>'surveyId', '')), ''),
      nullif(btrim(coalesce(p_raw->'body'->>'lt_campaign_id', '')), ''),
      nullif(btrim(coalesce(p_raw->'body'->>'campaign_id', '')), ''),
      nullif(btrim(coalesce(p_raw->'body'->>'oid', '')), ''),
      nullif(btrim(coalesce(p_raw->'body'->>'v2sid', '')), ''),
      p_transaction_id
    );

    v_listed := CASE
      WHEN coalesce(coalesce(p_raw, '{}'::jsonb)->>'listedDiamonds', '') ~ '^[0-9]+$'
        THEN greatest(0, (coalesce(p_raw, '{}'::jsonb)->>'listedDiamonds')::integer)
      ELSE 0
    END;

    IF v_listed <= 0 AND v_offer_id IS NOT NULL AND v_offer_id <> '' THEN
      SELECT oua.listed_diamonds INTO v_listed
        FROM public.offerwall_user_activity oua
       WHERE oua.user_id = p_user_id
         AND oua.provider = p_provider
         AND oua.offer_id = v_offer_id
         AND oua.listed_diamonds IS NOT NULL
         AND oua.listed_diamonds > 0
       ORDER BY oua.created_at DESC
       LIMIT 1;
      v_listed := coalesce(v_listed, 0);
    END IF;

    IF v_listed <= 0 AND v_offer_id IS NOT NULL AND v_offer_id <> '' AND to_regclass('public.micro_task_offers') IS NOT NULL THEN
      SELECT mto.payout_diamonds INTO v_listed
        FROM public.micro_task_offers mto
       WHERE mto.provider = p_provider
         AND mto.offer_id = v_offer_id
         AND mto.payout_diamonds IS NOT NULL
         AND mto.payout_diamonds > 0
       ORDER BY mto.updated_at DESC NULLS LAST
       LIMIT 1;
      v_listed := coalesce(v_listed, 0);
    END IF;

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

    -- Out-of-pocket ($0-revenue) screen-out consolation is bounded by a daily
    -- consolation ceiling (default 500 Diamonds/day) even when partner-paid
    -- completions and partner-paid screen-out awards are uncapped.
    v_consolation_cap := coalesce(
      CASE
        WHEN coalesce(coalesce(p_raw, '{}'::jsonb)->>'consolationDailyCap', '') ~ '^[0-9]+$'
          THEN (coalesce(p_raw, '{}'::jsonb)->>'consolationDailyCap')::integer
        ELSE NULL
      END,
      CASE WHEN p_daily_cap IS NOT NULL AND p_daily_cap > 0 THEN p_daily_cap ELSE NULL END,
      500
    );

    IF v_consolation > 0 THEN
      SELECT coalesce(sum(
        CASE
          WHEN coalesce(raw_payload->>'awardedConsolation', '') ~ '^[0-9]+$'
            THEN (raw_payload->>'awardedConsolation')::integer
          WHEN coalesce(payout_usd, 0) <= 0
            THEN greatest(0, diamonds)
          ELSE 0
        END
      ), 0)
        INTO v_consolation_used
        FROM public.offerwall_ledger
       WHERE user_id = p_user_id
         AND created_at >= v_day_start
         AND kind = 'screenout'
         AND status = 'screened_out'
         AND diamonds > 0;

      v_consolation := least(v_consolation, greatest(0, v_consolation_cap - v_consolation_used));
    END IF;

    v_want := v_consolation + v_provider_award;
    IF p_daily_cap IS NOT NULL AND p_daily_cap > 0 THEN
      SELECT coalesce(sum(diamonds), 0) INTO v_used
        FROM public.offerwall_ledger
       WHERE user_id = p_user_id
         AND created_at >= v_day_start
         AND (
           (kind = 'credit' AND status = 'credited')
           OR (kind = 'screenout' AND status = 'screened_out' AND diamonds > 0)
         );
      v_award := least(v_want, greatest(0, p_daily_cap - v_used));
      v_provider_award := least(v_provider_award, v_award);
      v_consolation := greatest(0, v_award - v_provider_award);
    ELSE
      v_award := v_want;
    END IF;

    IF v_award > 0 THEN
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
      UPDATE public.profiles
         SET diamonds = v_balance + v_award,
             diamond_balance = v_balance + v_award,
             updated_at = now()
       WHERE id = p_user_id;
    END IF;

    INSERT INTO public.offerwall_ledger (
      provider, transaction_id, reference_id, user_id, kind, status,
      payout_usd, diamonds, fraud_flags, raw_payload
    ) VALUES (
      p_provider, p_transaction_id, p_reference_id, p_user_id, 'screenout', 'screened_out',
      coalesce(p_payout_usd, 0), v_award, coalesce(p_fraud_flags, '[]'::jsonb),
      coalesce(p_raw, '{}'::jsonb) || jsonb_build_object(
        'listedDiamonds', v_listed,
        'awardedConsolation', v_consolation,
        'awardedProviderDiamonds', v_provider_award
      )
    );

    INSERT INTO public.offerwall_user_activity (
      user_id, provider, offer_id, event, transaction_id, diamonds, listed_diamonds, title
    ) VALUES (
      p_user_id, p_provider, v_offer_id, 'screened_out', p_transaction_id, v_award,
      CASE WHEN v_listed > 0 THEN v_listed ELSE NULL END,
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

    v_award := greatest(0, coalesce(p_diamonds, 0));
    IF p_daily_cap IS NOT NULL AND p_daily_cap > 0 THEN
      v_day_start := date_trunc('day', timezone('America/Chicago', now())) AT TIME ZONE 'America/Chicago';
      SELECT coalesce(sum(diamonds), 0) INTO v_used
        FROM public.offerwall_ledger
       WHERE user_id = p_user_id
         AND created_at >= v_day_start
         AND (
           (kind = 'credit' AND status = 'credited')
           OR (kind = 'screenout' AND status = 'screened_out' AND diamonds > 0)
         );
      v_award := least(v_award, greatest(0, p_daily_cap - v_used));
    END IF;

    IF v_award <= 0 THEN
      v_status := 'daily_cap';
    ELSE
      v_status := 'credited';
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
      UPDATE public.profiles
         SET diamonds = v_balance + v_award,
             diamond_balance = v_balance + v_award,
             updated_at = now()
       WHERE id = p_user_id;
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
    UPDATE public.profiles
       SET diamonds = v_balance - v_debit,
           diamond_balance = v_balance - v_debit,
           updated_at = now()
     WHERE id = p_user_id;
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
DECLARE
  v_def text;
  v_part text;
  v_parts text[];
BEGIN
  v_def := pg_get_functiondef('public.fn_offerwall_settle(text,text,text,uuid,text,integer,numeric,integer,jsonb,jsonb)'::regprocedure);
  v_parts := regexp_split_to_array(v_def, 'UPDATE public\.profiles');

  IF cardinality(v_parts) <> 4 THEN
    RAISE EXCEPTION 'post-apply failed: expected three balance writes in fn_offerwall_settle, found %', cardinality(v_parts) - 1;
  END IF;
  FOREACH v_part IN ARRAY v_parts[1:3] LOOP
    IF position('INSERT INTO public.diamond_transactions' in v_part) = 0 THEN
      RAISE EXCEPTION 'post-apply failed: a balance write comes before its journal row';
    END IF;
  END LOOP;
  IF position('INSERT INTO public.diamond_transactions' in v_parts[4]) <> 0 THEN
    RAISE EXCEPTION 'post-apply failed: trailing journal insert found after balance write';
  END IF;
  IF position('consolationDailyCap' in v_def) = 0 OR position('micro_task_offers' in v_def) = 0 THEN
    RAISE EXCEPTION 'post-apply failed: screen-out consolation ceiling or catalog fallback lookup is missing';
  END IF;
END
$post$;

NOTIFY pgrst, 'reload schema';

COMMIT;

-- =======================================================================
-- ROLLBACK (Tier 3 — paste into a new _revert_ migration file to undo)
-- =======================================================================
-- BEGIN;
-- SET LOCAL lock_timeout = '5s';
-- SET LOCAL statement_timeout = '30s';
-- -- Reinstall the predecessor fn_offerwall_settle body from
-- -- supabase/migrations/20261223012501_offerwall_screenout_consolation.sql
-- -- after pinning the currently installed md5(pg_get_functiondef(...)).
-- NOTIFY pgrst, 'reload schema';
-- COMMIT;
