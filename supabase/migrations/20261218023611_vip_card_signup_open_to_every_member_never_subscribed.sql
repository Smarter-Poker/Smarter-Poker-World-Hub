-- ===========================================================================
-- 20261218023611_vip_card_signup_open_to_every_member_never_subscribed.sql
-- ===========================================================================
-- TIER:         3
-- AUTHOR:       Claude (World Hub, VIP $1 signup for every member who never took it)
-- AFFECTS:      functions claim_vip_subscription_checkout and
--               admit_vip_subscription_checkout (running-term rule; admit's
--               Diamond-row overlap test), reverse_vip_gift_atomic and
--               fn_ca_void_test_funded_vip_purchase (never revoke a live Card
--               month). Adds read-only helpers
--               vip_running_term_blocks_card_checkout(uuid) and
--               vip_live_card_term(uuid). No table, column, index, constraint,
--               trigger or row changes. No money moves.
-- IRREVERSIBLE: no (pasteable rollback at the bottom)
--
-- OWNER RULING (Dan, 2026-12-17): a member whose VIP is already running may
--   still take the $1 first month (500 Diamonds, 25 chips) if they never took
--   it. No VIP time is added; the renewal falls one month after the signup.
--   "make sure if they have never signed up for the $1 vip it is never hidden."
--
-- WHY IT BROKE: 20261127074620 opened Card checkout only to a term that
--   vip_running_term_is_complimentary() could PROVE free. A term paid for on
--   another rail (Diamonds, a redeemed gift) or of unknown provenance still
--   refused with 'vip_entitlement_active', although that member had never
--   subscribed by Card. The rule answered "is this time free?" when the
--   question is "has this account already subscribed?". The same rule was
--   copied into JavaScript for the displays, so the two could drift.
--
-- THE RULE NOW (fails closed, NULL refuses): a running term refuses Card
--   checkout only for Lifetime, Lifetime provenance (whose reversal restores a
--   pre-Lifetime term), or an account that already holds or held a Card or
--   in-app subscription (vip_subscriptions row that is not 'diamond_').
--   vip_running_term_blocks_card_checkout() is that rule; claim, admit and
--   every display (via /api/store/vip-membership-status) call it.
--
-- THE TIME (unchanged writer): apply_vip_subscription_projection keeps the
--   later of the running term and the paid period end. Two reversal writers
--   could still take the paid month back when the prepaid term outlasted it
--   (the profile trigger clear_stale_vip_gift_provenance only clears the gift
--   marker when the dates change): a gift refund/dispute restored the pre-gift
--   term, and the test-funding void set VIP off. Both now floor at the live
--   Card period (vip_live_card_term). With no live Card subscription they
--   write exactly what they wrote before.
--
-- HOW: each replaced body is the installed body (md5 of pg_get_functiondef
--   pinned below) with only the commented hunks changed. Grants, SECURITY
--   DEFINER, search_path, lock order and the Phase 7 marker are unchanged.
-- ===========================================================================

BEGIN;

-- 1. PRE-FLIGHT: the installed bodies are exactly the ones this file edits.
DO $precheck$
BEGIN
  IF md5(pg_get_functiondef('public.claim_vip_subscription_checkout(uuid,text,text,integer)'::regprocedure))
     IS DISTINCT FROM 'e451e92fb1ad3039bf92856c25743584' THEN
    RAISE EXCEPTION 'pre-flight failed: claim_vip_subscription_checkout changed since it was read';
  END IF;
  IF md5(pg_get_functiondef('public.admit_vip_subscription_checkout(uuid,text,text,text,text)'::regprocedure))
     IS DISTINCT FROM 'b1a947e59a748fd1472984bab09cd071' THEN
    RAISE EXCEPTION 'pre-flight failed: admit_vip_subscription_checkout changed since it was read';
  END IF;
  IF md5(pg_get_functiondef('public.reverse_vip_gift_atomic(uuid,integer,text,text)'::regprocedure))
     IS DISTINCT FROM 'c2edd6c895c4d8ad53206c09305da8fe' THEN
    RAISE EXCEPTION 'pre-flight failed: reverse_vip_gift_atomic changed since it was read';
  END IF;
  IF md5(pg_get_functiondef('public.fn_ca_void_test_funded_vip_purchase(text,text,text,text)'::regprocedure))
     IS DISTINCT FROM '7e19a205e63c9c742c4b2ea8ecf7d102' THEN
    RAISE EXCEPTION 'pre-flight failed: fn_ca_void_test_funded_vip_purchase changed since it was read';
  END IF;
  IF to_regprocedure('public.vip_running_term_blocks_card_checkout(uuid)') IS NOT NULL THEN
    RAISE EXCEPTION 'pre-flight failed: vip_running_term_blocks_card_checkout already exists';
  END IF;
  IF to_regprocedure('public.vip_live_card_term(uuid)') IS NOT NULL THEN
    RAISE EXCEPTION 'pre-flight failed: vip_live_card_term already exists';
  END IF;
  IF public.marketplace_phase7_vip_acquisition_mutex_version()
     IS DISTINCT FROM 'marketplace_phase7_vip_acquisition_mutex:v1' THEN
    RAISE EXCEPTION 'pre-flight failed: Phase 7 VIP acquisition marker is not current';
  END IF;
END
$precheck$;

-- 2. THE RULE, ONE PLACE.
CREATE FUNCTION public.vip_running_term_blocks_card_checkout(p_user_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'extensions'
AS $function$
  SELECT COALESCE((
    SELECT
      profile.vip_tier IS NOT DISTINCT FROM 'lifetime'
      OR (
        profile.vip_expires_at IS NOT NULL
        AND profile.vip_expires_at > now()
        AND (
          -- Already held a Card or in-app subscription: not a first month,
          -- and overlapping paid time is not sold.
          EXISTS (
            SELECT 1 FROM public.vip_subscriptions subscription
             WHERE subscription.user_id = profile.id
               AND subscription.stripe_subscription_id IS NOT NULL
               AND left(subscription.stripe_subscription_id, 8) <> 'diamond_'
          )
          -- Lifetime provenance: its reversal restores a pre-Lifetime term.
          OR profile.vip_lifetime_card_purchase_id IS NOT NULL
          OR profile.lifetime_vip_since IS NOT NULL
          OR EXISTS (
            SELECT 1 FROM public.vip_lifetime_purchases lifetime_purchase
             WHERE lifetime_purchase.user_id = profile.id
               AND (
                 lifetime_purchase.status IN ('completed', 'refunded')
                 OR lifetime_purchase.completed_at IS NOT NULL
                 OR lifetime_purchase.entitlement_acquired_at IS NOT NULL
               )
          )
        )
      )
      FROM public.profiles profile
     WHERE profile.id = p_user_id
  ), true)
$function$;

COMMENT ON FUNCTION public.vip_running_term_blocks_card_checkout(uuid)
  IS 'vip_card_checkout_term_rule:v1 - TRUE refuses Card checkout; NULL user or missing profile refuses';
REVOKE ALL ON FUNCTION public.vip_running_term_blocks_card_checkout(uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.vip_running_term_blocks_card_checkout(uuid)
  TO service_role;

CREATE FUNCTION public.vip_live_card_term(p_user_id uuid)
 RETURNS TABLE(tier text, period_end timestamp with time zone)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'extensions'
AS $function$
  SELECT subscription.tier, subscription.current_period_end
    FROM public.vip_subscriptions subscription
   WHERE subscription.user_id = p_user_id
     AND subscription.stripe_subscription_id IS NOT NULL
     AND left(subscription.stripe_subscription_id, 8) <> 'diamond_'
     AND subscription.status IN ('active', 'trialing')
     AND subscription.current_period_end > now()
   ORDER BY subscription.current_period_end DESC
   LIMIT 1
$function$;

COMMENT ON FUNCTION public.vip_live_card_term(uuid)
  IS 'vip_live_card_term:v1 - the paid period of a live Card or in-app subscription, if any';
REVOKE ALL ON FUNCTION public.vip_live_card_term(uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.vip_live_card_term(uuid)
  TO service_role;

-- 3. CHECKOUT: claim and admit read the rule.
CREATE OR REPLACE FUNCTION public.claim_vip_subscription_checkout(p_user_id uuid, p_request_id text, p_intent_hash text, p_lease_seconds integer DEFAULT 300)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE
  v_claim public.vip_subscription_checkout_claims%ROWTYPE;
  v_profile public.profiles%ROWTYPE;
BEGIN
  IF p_request_id IS NULL OR p_intent_hash !~ '^[a-f0-9]{64}$' THEN
    RETURN jsonb_build_object('claimed', false, 'state', 'invalid');
  END IF;

  -- Both purchase methods take this same row lock before inspecting the
  -- opposite rail. Whichever transaction commits first leaves durable state
  -- that makes the other transaction fail closed.
  SELECT * INTO v_profile
    FROM public.profiles
   WHERE id = p_user_id
   FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('claimed', false, 'state', 'profile_not_found');
  END IF;

  -- Preserve existing Card claim replay and conflict behavior before testing
  -- whether a new Card acquisition may begin.
  SELECT * INTO v_claim
    FROM public.vip_subscription_checkout_claims
   WHERE user_id = p_user_id
   FOR UPDATE;
  IF FOUND AND (
    v_claim.state = 'admitting'
    OR v_claim.expires_at > now()
  ) THEN
    IF v_claim.request_id = p_request_id AND v_claim.intent_hash = p_intent_hash THEN
      IF v_claim.state IN ('initializing', 'admitting') THEN
        UPDATE public.vip_subscription_checkout_claims
           SET expires_at = GREATEST(
                 expires_at,
                 now() + make_interval(secs => GREATEST(60, p_lease_seconds))
               ),
               updated_at = now()
         WHERE user_id = p_user_id
           AND request_id = p_request_id
           AND intent_hash = p_intent_hash
        RETURNING * INTO v_claim;
      END IF;
      RETURN jsonb_build_object(
        'claimed', false,
        'state', v_claim.state,
        'session_id', v_claim.session_id,
        'session_url', v_claim.session_url
      );
    END IF;
    RETURN jsonb_build_object('claimed', false, 'state', 'conflict');
  END IF;

  DELETE FROM public.vip_subscription_checkout_claims
   WHERE user_id = p_user_id
     AND state <> 'admitting';

  -- Do not sell overlapping time. This covers current v3 Diamond purchases,
  -- older Diamond grants, promotional prepaid terms, and any legacy active
  -- profile that predates the durable Diamond request table.
  -- One rule, shared with every display (vip_running_term_blocks_card_checkout,
  -- 2026-12-17): a running term refuses only Lifetime, or an account that has
  -- already held a Card or in-app subscription. NULL refuses.
  IF public.vip_running_term_blocks_card_checkout(p_user_id) IS NOT FALSE THEN
    RETURN jsonb_build_object('claimed', false, 'state', 'vip_entitlement_active');
  END IF;

  INSERT INTO public.vip_subscription_checkout_claims(
    user_id, request_id, intent_hash, state, expires_at
  ) VALUES (
    p_user_id,
    p_request_id,
    p_intent_hash,
    'initializing',
    now() + make_interval(secs => GREATEST(60, p_lease_seconds))
  );
  RETURN jsonb_build_object('claimed', true, 'state', 'initializing');
END;
$function$;

CREATE OR REPLACE FUNCTION public.admit_vip_subscription_checkout(p_user_id uuid, p_stripe_subscription_id text, p_request_id text, p_intent_hash text, p_session_id text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE
  v_profile public.profiles%ROWTYPE;
  v_claim public.vip_subscription_checkout_claims%ROWTYPE;
  v_subscription public.vip_subscriptions%ROWTYPE;
  v_prior_subscription public.vip_subscriptions%ROWTYPE;
  v_claim_found boolean := false;
  v_barrier_expires_at timestamptz := now() + interval '7 days';
BEGIN
  IF p_user_id IS NULL
     OR p_stripe_subscription_id IS NULL
     OR btrim(p_stripe_subscription_id) = ''
     OR length(p_stripe_subscription_id) > 255
     OR p_request_id IS NULL
     OR btrim(p_request_id) = ''
     OR length(p_request_id) > 200
     OR p_intent_hash IS NULL
     OR p_intent_hash !~ '^[a-f0-9]{64}$'
     OR (p_session_id IS NOT NULL AND (
       btrim(p_session_id) = '' OR length(p_session_id) > 255
     )) THEN
    RETURN jsonb_build_object(
      'success', false,
      'admitted', false,
      'state', 'invalid'
    );
  END IF;

  -- All Card and Diamond admissions serialize on this same row first.
  SELECT * INTO v_profile
    FROM public.profiles
   WHERE id = p_user_id
   FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'success', false,
      'admitted', false,
      'state', 'profile_not_found'
    );
  END IF;

  -- Preserve the shared lock order: profile, Card claim, subscription ledger.
  SELECT * INTO v_claim
    FROM public.vip_subscription_checkout_claims
   WHERE user_id = p_user_id
   FOR UPDATE;
  v_claim_found := FOUND;

  SELECT * INTO v_subscription
    FROM public.vip_subscriptions
   WHERE stripe_subscription_id = p_stripe_subscription_id
   FOR UPDATE;
  IF FOUND THEN
    IF v_subscription.user_id IS DISTINCT FROM p_user_id THEN
      RETURN jsonb_build_object(
        'success', false,
        'admitted', false,
        'state', 'subscription_conflict'
      );
    END IF;
    IF v_claim_found
       AND v_claim.state = 'admitting'
       AND (
         v_claim.request_id <> p_request_id
         OR v_claim.intent_hash <> p_intent_hash
       ) THEN
      RETURN jsonb_build_object(
        'success', false,
        'admitted', false,
        'state', 'claim_conflict'
      );
    END IF;
    IF v_claim_found
       AND v_claim.request_id = p_request_id
       AND v_claim.intent_hash = p_intent_hash THEN
      IF v_claim.session_id IS NOT NULL
         AND p_session_id IS DISTINCT FROM v_claim.session_id THEN
        RETURN jsonb_build_object(
          'success', false,
          'admitted', false,
          'state', 'session_conflict'
        );
      END IF;
      IF v_claim.state <> 'admitting' THEN
        UPDATE public.vip_subscription_checkout_claims
           SET state = 'admitting',
               session_id = COALESCE(session_id, p_session_id),
               expires_at = GREATEST(expires_at, v_barrier_expires_at),
               updated_at = now()
         WHERE user_id = p_user_id
           AND request_id = p_request_id
           AND intent_hash = p_intent_hash;
        IF NOT FOUND THEN
          RAISE EXCEPTION 'VIP subscription replay barrier disappeared while locked';
        END IF;
      END IF;
    END IF;
    RETURN jsonb_build_object(
      'success', true,
      'admitted', false,
      'state', 'replay',
      'finalize_required', (
        v_claim_found
        AND v_claim.request_id = p_request_id
        AND v_claim.intent_hash = p_intent_hash
      ),
      'stripe_subscription_id', p_stripe_subscription_id
    );
  END IF;

  -- Production intentionally keeps one current subscription row per user.
  -- Lock that row now. A live Card obligation or unexpired Diamond grant is an
  -- overlap; an expired/terminal row is recycled only after every entitlement
  -- and claim check below succeeds, inside this same admission transaction.
  SELECT * INTO v_prior_subscription
    FROM public.vip_subscriptions subscription
   WHERE subscription.user_id = p_user_id
     AND subscription.stripe_subscription_id IS DISTINCT FROM p_stripe_subscription_id
   FOR UPDATE;
  IF FOUND AND (
    (
      v_prior_subscription.stripe_subscription_id IS NOT NULL
      AND left(v_prior_subscription.stripe_subscription_id, 8) <> 'diamond_'
      AND v_prior_subscription.status IN (
        'active', 'trialing', 'past_due', 'unpaid', 'incomplete', 'paused'
      )
    ) OR (
      -- A running Diamond-synthetic term no longer refuses (2026-12-17): the
      -- projection keeps the later end date, so nothing prepaid is lost and
      -- nothing is added. Only a Diamond Lifetime row still refuses.
      v_prior_subscription.stripe_subscription_id IS NOT NULL
      AND left(v_prior_subscription.stripe_subscription_id, 8) = 'diamond_'
      AND v_prior_subscription.status IN ('active', 'trialing')
      AND v_prior_subscription.tier = 'lifetime'
    )
  ) THEN
    RETURN jsonb_build_object(
      'success', false,
      'admitted', false,
      'state', 'vip_entitlement_active'
    );
  END IF;

  -- One rule, shared with every display (vip_running_term_blocks_card_checkout,
  -- 2026-12-17): a running term refuses only Lifetime, or an account that has
  -- already held a Card or in-app subscription. NULL refuses.
  IF public.vip_running_term_blocks_card_checkout(p_user_id) IS NOT FALSE THEN
    RETURN jsonb_build_object(
      'success', false,
      'admitted', false,
      'state', 'vip_entitlement_active'
    );
  END IF;

  IF v_claim_found THEN
    IF v_claim.request_id = p_request_id
       AND v_claim.intent_hash = p_intent_hash THEN
      IF v_claim.session_id IS NOT NULL
         AND p_session_id IS DISTINCT FROM v_claim.session_id THEN
        RETURN jsonb_build_object(
          'success', false,
          'admitted', false,
          'state', 'session_conflict'
        );
      END IF;

      UPDATE public.vip_subscription_checkout_claims
         SET state = 'admitting',
             session_id = COALESCE(session_id, p_session_id),
             expires_at = GREATEST(expires_at, v_barrier_expires_at),
             updated_at = now()
       WHERE user_id = p_user_id
         AND request_id = p_request_id
         AND intent_hash = p_intent_hash;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'VIP subscription admission barrier disappeared while locked';
      END IF;
      IF v_prior_subscription.id IS NOT NULL THEN
        UPDATE public.vip_subscriptions
           SET stripe_subscription_id = p_stripe_subscription_id,
               updated_at = now()
         WHERE id = v_prior_subscription.id;
        IF NOT FOUND THEN
          RAISE EXCEPTION 'Terminal VIP subscription row disappeared while locked';
        END IF;
      END IF;
      RETURN jsonb_build_object(
        'success', true,
        'admitted', true,
        'state', 'admitted',
        'finalize_required', true,
        'claim_adopted', true,
        'barrier_expires_at', v_barrier_expires_at,
        'stripe_subscription_id', p_stripe_subscription_id
      );
    END IF;

    IF v_claim.state = 'admitting'
       OR v_claim.expires_at > now() THEN
      RETURN jsonb_build_object(
        'success', false,
        'admitted', false,
        'state', 'claim_conflict'
      );
    END IF;

    DELETE FROM public.vip_subscription_checkout_claims
     WHERE user_id = p_user_id
       AND state <> 'admitting';
  END IF;

  -- A classified legacy subscription can supply a deterministic synthetic
  -- request/hash. It is safe to establish that barrier only after proving no
  -- active entitlement and no unexpired conflicting claim above.
  INSERT INTO public.vip_subscription_checkout_claims(
    user_id,
    request_id,
    intent_hash,
    state,
    session_id,
    expires_at,
    updated_at
  ) VALUES (
    p_user_id,
    p_request_id,
    p_intent_hash,
    'admitting',
    p_session_id,
    v_barrier_expires_at,
    now()
  );

  IF v_prior_subscription.id IS NOT NULL THEN
    UPDATE public.vip_subscriptions
       SET stripe_subscription_id = p_stripe_subscription_id,
           updated_at = now()
     WHERE id = v_prior_subscription.id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Terminal VIP subscription row disappeared while locked';
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'admitted', true,
    'state', 'admitted',
    'finalize_required', true,
    'claim_adopted', false,
    'barrier_expires_at', v_barrier_expires_at,
    'stripe_subscription_id', p_stripe_subscription_id
  );
END;
$function$;

-- 4. REVERSALS: never take back a live Card month.
CREATE OR REPLACE FUNCTION public.reverse_vip_gift_atomic(p_gift uuid, p_refunded integer, p_dispute text DEFAULT NULL::text, p_dispute_id text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE g public.vip_gifts%ROWTYPE; blocked boolean; v_card_tier text; v_card_end timestamptz; v_card_wins boolean;
BEGIN
 SELECT * INTO g FROM public.vip_gifts WHERE id=p_gift FOR UPDATE;
 IF NOT FOUND OR g.method<>'card' OR p_refunded IS NULL OR p_refunded<0 OR p_refunded>g.amount OR
    (p_dispute IS NOT NULL AND p_dispute NOT IN('open','won','lost')) THEN
   RETURN jsonb_build_object('success',false,'error','invalid_reversal'); END IF;
 -- Refunds are monotonic. A late created event cannot reopen a closed dispute.
 UPDATE public.vip_gifts SET refunded_amount=greatest(refunded_amount,p_refunded),
   dispute_id=COALESCE(p_dispute_id,dispute_id),
   dispute_status=CASE WHEN dispute_status IN('won','lost') AND p_dispute='open' THEN dispute_status
                       ELSE COALESCE(p_dispute,dispute_status) END WHERE id=g.id RETURNING * INTO g;
 blocked:=g.refunded_amount>=g.amount OR g.dispute_status IN('open','lost');
 IF blocked THEN
   -- Same profile lock as redemption and self checkout. Never revoke a later independent grant.
   PERFORM 1 FROM public.profiles WHERE id=g.recipient_id FOR UPDATE;
   -- Never take back a month a live Card subscription paid for (2026-12-17):
   -- the restored term is the later of the pre-gift term and the paid period.
   SELECT t.tier,t.period_end INTO v_card_tier,v_card_end FROM public.vip_live_card_term(g.recipient_id) t;
   v_card_wins:=v_card_end IS NOT NULL AND COALESCE(g.previous_entitlement->>'tier','')<>'lifetime' AND
     v_card_end>COALESCE((g.previous_entitlement->>'expires_at')::timestamptz,'-infinity'::timestamptz);
   UPDATE public.profiles SET is_vip=CASE WHEN v_card_wins THEN true ELSE COALESCE((g.previous_entitlement->>'is_vip')::boolean,false) END,
     vip_tier=CASE WHEN v_card_wins THEN v_card_tier ELSE g.previous_entitlement->>'tier' END,
     vip_expires_at=CASE WHEN v_card_wins THEN v_card_end ELSE (g.previous_entitlement->>'expires_at')::timestamptz END,
     vip_gift_id=NULL,updated_at=now()
   WHERE id=g.recipient_id AND vip_gift_id=g.id;
   UPDATE public.vip_gifts SET status=CASE WHEN refunded_amount>=amount THEN 'refunded' ELSE 'disputed' END WHERE id=g.id;
 ELSIF g.status='disputed' THEN
   -- A won dispute makes the card redeemable again. A previous redeemed term
   -- is restored only if no subsequent writer changed its exact snapshot.
   IF g.redeemed_at IS NULL THEN
     UPDATE public.vip_gifts SET status='available' WHERE id=g.id;
   ELSE
     PERFORM 1 FROM public.profiles WHERE id=g.recipient_id FOR UPDATE;
     UPDATE public.profiles SET is_vip=true,vip_tier=g.granted_entitlement->>'tier',
       vip_expires_at=(g.granted_entitlement->>'expires_at')::timestamptz,vip_gift_id=g.id,updated_at=now()
     WHERE id=g.recipient_id AND vip_gift_id IS NULL AND
       (is_vip,vip_tier,vip_expires_at) IS NOT DISTINCT FROM
       ((g.previous_entitlement->>'is_vip')::boolean,g.previous_entitlement->>'tier',
        (g.previous_entitlement->>'expires_at')::timestamptz);
     UPDATE public.vip_gifts SET status='redeemed' WHERE id=g.id;
   END IF;
 END IF;
 RETURN jsonb_build_object('success',true);
END $function$;

CREATE OR REPLACE FUNCTION public.fn_ca_void_test_funded_vip_purchase(p_reference_id text, p_operator text, p_reason text, p_op_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_prior     public.ca_test_funded_spend_voids%ROWTYPE;
  v_req       public.vip_diamond_purchase_requests%ROWTYPE;
  v_spend     public.diamond_transactions%ROWTYPE;
  v_spends    integer;
  v_profile   record;
  v_mint_ids  uuid[];
  v_mint_refs text[];
  v_minted    integer;
  v_other     integer;
  v_tier      text;
  v_expires   timestamptz;
  v_before    jsonb;
  v_after     jsonb;
  v_now       timestamptz := now();
  v_row       public.ca_test_funded_spend_voids%ROWTYPE;
  v_card_tier text;
  v_card_end  timestamptz;
BEGIN
  IF COALESCE(btrim(p_reference_id), '') = '' OR COALESCE(btrim(p_operator), '') = ''
     OR COALESCE(btrim(p_op_id), '') = '' OR length(btrim(COALESCE(p_reason, ''))) < 20 THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'invalid_arguments');
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('ca_test_funded_spend_void:' || p_reference_id, 0));

  SELECT * INTO v_prior FROM public.ca_test_funded_spend_voids WHERE reference_id = p_reference_id;
  IF FOUND THEN
    RETURN jsonb_build_object('ok', true, 'replayed', true, 'void', to_jsonb(v_prior));
  END IF;
  IF EXISTS (SELECT 1 FROM public.ca_test_funded_spend_voids WHERE op_id = p_op_id) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'op_id_used_for_another_purchase');
  END IF;

  SELECT * INTO v_req FROM public.vip_diamond_purchase_requests WHERE reference_id = p_reference_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'purchase_not_found');
  END IF;

  SELECT count(*) INTO v_spends FROM public.diamond_transactions
   WHERE reference_id = p_reference_id AND user_id = v_req.user_id;
  SELECT * INTO v_spend FROM public.diamond_transactions
   WHERE reference_id = p_reference_id AND user_id = v_req.user_id
     AND transaction_type = 'vip_membership' AND amount < 0;
  IF v_spends <> 1 OR v_spend.id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'purchase_debit_not_found');
  END IF;

  SELECT array_agg(t.id ORDER BY t.created_at), array_agg(t.reference_id ORDER BY t.created_at),
         COALESCE(sum(t.amount), 0)::integer
    INTO v_mint_ids, v_mint_refs, v_minted
    FROM public.diamond_transactions t
   WHERE t.user_id = v_req.user_id AND t.amount > 0 AND t.created_at <= v_spend.created_at
     AND t.transaction_type = 'mint' AND t.issuance_class = 'admin';
  SELECT COALESCE(sum(t.amount), 0)::integer INTO v_other
    FROM public.diamond_transactions t
   WHERE t.user_id = v_req.user_id AND t.amount > 0 AND t.created_at <= v_spend.created_at
     AND NOT (t.transaction_type = 'mint' AND t.issuance_class = 'admin');
  IF v_other <> 0 OR v_minted < -v_spend.amount THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_paid_for_with_admin_minted_test_funding',
                              'admin_minted', v_minted, 'other_credits', v_other);
  END IF;

  SELECT p.is_vip, p.vip_tier, p.vip_expires_at INTO v_profile
    FROM public.profiles p WHERE p.id = v_req.user_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'profile_not_found');
  END IF;
  v_before := jsonb_build_object('is_vip', v_profile.is_vip, 'vip_tier', v_profile.vip_tier,
                                 'vip_expires_at', v_profile.vip_expires_at);
  v_tier := v_req.response ->> 'tier';
  v_expires := NULLIF(v_req.response ->> 'expires_at', '')::timestamptz;

  IF v_profile.is_vip IS TRUE AND v_profile.vip_expires_at IS NOT NULL AND v_profile.vip_expires_at > v_now THEN
    IF v_tier IS DISTINCT FROM v_profile.vip_tier OR v_expires IS DISTINCT FROM v_profile.vip_expires_at THEN
      RETURN jsonb_build_object('ok', false, 'reason', 'entitlement_changed_since_purchase', 'entitlement', v_before);
    END IF;
    -- The voided Diamond term ends; a live Card subscription's paid period does
    -- not (2026-12-17). Without one this is exactly the old write.
    SELECT t.tier, t.period_end INTO v_card_tier, v_card_end FROM public.vip_live_card_term(v_req.user_id) t;
    UPDATE public.profiles
       SET is_vip = v_card_end IS NOT NULL, vip_tier = v_card_tier,
           vip_expires_at = COALESCE(v_card_end, v_now), updated_at = v_now
     WHERE id = v_req.user_id AND vip_tier = v_tier AND vip_expires_at = v_expires;
  ELSIF v_profile.is_vip IS TRUE AND v_profile.vip_expires_at IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'entitlement_changed_since_purchase', 'entitlement', v_before);
  END IF;

  SELECT jsonb_build_object('is_vip', p.is_vip, 'vip_tier', p.vip_tier, 'vip_expires_at', p.vip_expires_at)
    INTO v_after FROM public.profiles p WHERE p.id = v_req.user_id;

  INSERT INTO public.ca_test_funded_spend_voids
    (reference_id, op_id, user_id, spend_transaction_id, amount, recognized_to, reclassified_as,
     funding_mint_ids, funding_mint_refs, funding_mint_total, entitlement_before, entitlement_after, operator, reason)
  VALUES
    (p_reference_id, p_op_id, v_req.user_id, v_spend.id, -v_spend.amount,
     COALESCE(v_spend.counterparty, 'revenue:vip_membership'),
     'unauthorized_test_funding_not_consumption',
     v_mint_ids, v_mint_refs, v_minted, v_before, v_after, btrim(p_operator), btrim(p_reason))
  RETURNING * INTO v_row;

  RETURN jsonb_build_object('ok', true, 'replayed', false, 'void', to_jsonb(v_row));
END
$function$;

-- 5. POST-APPLY.
DO $postcheck$
DECLARE
  v_fn text;
BEGIN
  IF (SELECT md5(prosrc) FROM pg_proc WHERE oid = 'public.claim_vip_subscription_checkout(uuid,text,text,integer)'::regprocedure)
     IS DISTINCT FROM 'e8de206745d31605b7b573e8015428ee' THEN
    RAISE EXCEPTION 'post-apply failed: claim_vip_subscription_checkout body mismatch';
  END IF;
  IF (SELECT md5(prosrc) FROM pg_proc WHERE oid = 'public.admit_vip_subscription_checkout(uuid,text,text,text,text)'::regprocedure)
     IS DISTINCT FROM 'f81df3b8d418313ee6a5f9edca65c427' THEN
    RAISE EXCEPTION 'post-apply failed: admit_vip_subscription_checkout body mismatch';
  END IF;
  IF (SELECT md5(prosrc) FROM pg_proc WHERE oid = 'public.reverse_vip_gift_atomic(uuid,integer,text,text)'::regprocedure)
     IS DISTINCT FROM '76968256f53f4036b31b11d69193c2f2' THEN
    RAISE EXCEPTION 'post-apply failed: reverse_vip_gift_atomic body mismatch';
  END IF;
  IF (SELECT md5(prosrc) FROM pg_proc WHERE oid = 'public.fn_ca_void_test_funded_vip_purchase(text,text,text,text)'::regprocedure)
     IS DISTINCT FROM '97d3a92651333f3d8ecc2489b3a6b925' THEN
    RAISE EXCEPTION 'post-apply failed: fn_ca_void_test_funded_vip_purchase body mismatch';
  END IF;
  IF (SELECT md5(prosrc) FROM pg_proc WHERE oid = 'public.vip_running_term_blocks_card_checkout(uuid)'::regprocedure)
     IS DISTINCT FROM 'cce311492ae35fc0515b24868f782df3' THEN
    RAISE EXCEPTION 'post-apply failed: public.vip_running_term_blocks_card_checkout(uuid) body mismatch';
  END IF;
  IF (SELECT md5(prosrc) FROM pg_proc WHERE oid = 'public.vip_live_card_term(uuid)'::regprocedure)
     IS DISTINCT FROM '8c3d86361a37d03f53e06d1329a34e51' THEN
    RAISE EXCEPTION 'post-apply failed: public.vip_live_card_term(uuid) body mismatch';
  END IF;
  IF public.marketplace_phase7_vip_acquisition_mutex_version()
     IS DISTINCT FROM 'marketplace_phase7_vip_acquisition_mutex:v1' THEN
    RAISE EXCEPTION 'post-apply failed: Phase 7 VIP acquisition marker went stale';
  END IF;
  FOREACH v_fn IN ARRAY ARRAY[
    'public.vip_running_term_blocks_card_checkout(uuid)',
    'public.vip_live_card_term(uuid)',
    'public.claim_vip_subscription_checkout(uuid,text,text,integer)',
    'public.admit_vip_subscription_checkout(uuid,text,text,text,text)',
    'public.reverse_vip_gift_atomic(uuid,integer,text,text)',
    'public.fn_ca_void_test_funded_vip_purchase(text,text,text,text)'
  ] LOOP
    IF has_function_privilege('anon', v_fn, 'EXECUTE')
       OR has_function_privilege('authenticated', v_fn, 'EXECUTE')
       OR NOT has_function_privilege('service_role', v_fn, 'EXECUTE') THEN
      RAISE EXCEPTION 'post-apply failed: % is not service-only', v_fn;
    END IF;
  END LOOP;
  IF public.vip_running_term_blocks_card_checkout(NULL) IS NOT TRUE
     OR public.vip_running_term_blocks_card_checkout(gen_random_uuid()) IS NOT TRUE THEN
    RAISE EXCEPTION 'post-apply failed: the rule did not fail closed';
  END IF;
END
$postcheck$;

COMMIT;

-- ===========================================================================
-- ROLLBACK (Tier 3: paste into a NEW _revert_ migration to restore the prior bodies)
-- ===========================================================================
-- BEGIN;
-- CREATE OR REPLACE FUNCTION public.claim_vip_subscription_checkout(p_user_id uuid, p_request_id text, p_intent_hash text, p_lease_seconds integer DEFAULT 300)
--  RETURNS jsonb
--  LANGUAGE plpgsql
--  SECURITY DEFINER
--  SET search_path TO 'public', 'extensions'
-- AS $function$
-- DECLARE
--   v_claim public.vip_subscription_checkout_claims%ROWTYPE;
--   v_profile public.profiles%ROWTYPE;
-- BEGIN
--   IF p_request_id IS NULL OR p_intent_hash !~ '^[a-f0-9]{64}$' THEN
--     RETURN jsonb_build_object('claimed', false, 'state', 'invalid');
--   END IF;
--
--   -- Both purchase methods take this same row lock before inspecting the
--   -- opposite rail. Whichever transaction commits first leaves durable state
--   -- that makes the other transaction fail closed.
--   SELECT * INTO v_profile
--     FROM public.profiles
--    WHERE id = p_user_id
--    FOR UPDATE;
--   IF NOT FOUND THEN
--     RETURN jsonb_build_object('claimed', false, 'state', 'profile_not_found');
--   END IF;
--
--   -- Preserve existing Card claim replay and conflict behavior before testing
--   -- whether a new Card acquisition may begin.
--   SELECT * INTO v_claim
--     FROM public.vip_subscription_checkout_claims
--    WHERE user_id = p_user_id
--    FOR UPDATE;
--   IF FOUND AND (
--     v_claim.state = 'admitting'
--     OR v_claim.expires_at > now()
--   ) THEN
--     IF v_claim.request_id = p_request_id AND v_claim.intent_hash = p_intent_hash THEN
--       IF v_claim.state IN ('initializing', 'admitting') THEN
--         UPDATE public.vip_subscription_checkout_claims
--            SET expires_at = GREATEST(
--                  expires_at,
--                  now() + make_interval(secs => GREATEST(60, p_lease_seconds))
--                ),
--                updated_at = now()
--          WHERE user_id = p_user_id
--            AND request_id = p_request_id
--            AND intent_hash = p_intent_hash
--         RETURNING * INTO v_claim;
--       END IF;
--       RETURN jsonb_build_object(
--         'claimed', false,
--         'state', v_claim.state,
--         'session_id', v_claim.session_id,
--         'session_url', v_claim.session_url
--       );
--     END IF;
--     RETURN jsonb_build_object('claimed', false, 'state', 'conflict');
--   END IF;
--
--   DELETE FROM public.vip_subscription_checkout_claims
--    WHERE user_id = p_user_id
--      AND state <> 'admitting';
--
--   -- Do not sell overlapping time. This covers current v3 Diamond purchases,
--   -- older Diamond grants, promotional prepaid terms, and any legacy active
--   -- profile that predates the durable Diamond request table.
--   -- A running term still refuses Card Checkout unless it is positively a
--   -- complimentary one (signup, phone-verification or promotional grant on an
--   -- account with no paid VIP record on any rail). Unknown provenance keeps
--   -- refusing: vip_running_term_is_complimentary() answers TRUE only on proof.
--   IF v_profile.vip_tier = 'lifetime'
--      OR (
--        v_profile.vip_expires_at IS NOT NULL
--        AND v_profile.vip_expires_at > now()
--        AND public.vip_running_term_is_complimentary(p_user_id) IS NOT TRUE
--      ) THEN
--     RETURN jsonb_build_object('claimed', false, 'state', 'vip_entitlement_active');
--   END IF;
--
--   INSERT INTO public.vip_subscription_checkout_claims(
--     user_id, request_id, intent_hash, state, expires_at
--   ) VALUES (
--     p_user_id,
--     p_request_id,
--     p_intent_hash,
--     'initializing',
--     now() + make_interval(secs => GREATEST(60, p_lease_seconds))
--   );
--   RETURN jsonb_build_object('claimed', true, 'state', 'initializing');
-- END;
-- $function$;
--
-- CREATE OR REPLACE FUNCTION public.admit_vip_subscription_checkout(p_user_id uuid, p_stripe_subscription_id text, p_request_id text, p_intent_hash text, p_session_id text DEFAULT NULL::text)
--  RETURNS jsonb
--  LANGUAGE plpgsql
--  SECURITY DEFINER
--  SET search_path TO 'public', 'extensions'
-- AS $function$
-- DECLARE
--   v_profile public.profiles%ROWTYPE;
--   v_claim public.vip_subscription_checkout_claims%ROWTYPE;
--   v_subscription public.vip_subscriptions%ROWTYPE;
--   v_prior_subscription public.vip_subscriptions%ROWTYPE;
--   v_claim_found boolean := false;
--   v_barrier_expires_at timestamptz := now() + interval '7 days';
-- BEGIN
--   IF p_user_id IS NULL
--      OR p_stripe_subscription_id IS NULL
--      OR btrim(p_stripe_subscription_id) = ''
--      OR length(p_stripe_subscription_id) > 255
--      OR p_request_id IS NULL
--      OR btrim(p_request_id) = ''
--      OR length(p_request_id) > 200
--      OR p_intent_hash IS NULL
--      OR p_intent_hash !~ '^[a-f0-9]{64}$'
--      OR (p_session_id IS NOT NULL AND (
--        btrim(p_session_id) = '' OR length(p_session_id) > 255
--      )) THEN
--     RETURN jsonb_build_object(
--       'success', false,
--       'admitted', false,
--       'state', 'invalid'
--     );
--   END IF;
--
--   -- All Card and Diamond admissions serialize on this same row first.
--   SELECT * INTO v_profile
--     FROM public.profiles
--    WHERE id = p_user_id
--    FOR UPDATE;
--   IF NOT FOUND THEN
--     RETURN jsonb_build_object(
--       'success', false,
--       'admitted', false,
--       'state', 'profile_not_found'
--     );
--   END IF;
--
--   -- Preserve the shared lock order: profile, Card claim, subscription ledger.
--   SELECT * INTO v_claim
--     FROM public.vip_subscription_checkout_claims
--    WHERE user_id = p_user_id
--    FOR UPDATE;
--   v_claim_found := FOUND;
--
--   SELECT * INTO v_subscription
--     FROM public.vip_subscriptions
--    WHERE stripe_subscription_id = p_stripe_subscription_id
--    FOR UPDATE;
--   IF FOUND THEN
--     IF v_subscription.user_id IS DISTINCT FROM p_user_id THEN
--       RETURN jsonb_build_object(
--         'success', false,
--         'admitted', false,
--         'state', 'subscription_conflict'
--       );
--     END IF;
--     IF v_claim_found
--        AND v_claim.state = 'admitting'
--        AND (
--          v_claim.request_id <> p_request_id
--          OR v_claim.intent_hash <> p_intent_hash
--        ) THEN
--       RETURN jsonb_build_object(
--         'success', false,
--         'admitted', false,
--         'state', 'claim_conflict'
--       );
--     END IF;
--     IF v_claim_found
--        AND v_claim.request_id = p_request_id
--        AND v_claim.intent_hash = p_intent_hash THEN
--       IF v_claim.session_id IS NOT NULL
--          AND p_session_id IS DISTINCT FROM v_claim.session_id THEN
--         RETURN jsonb_build_object(
--           'success', false,
--           'admitted', false,
--           'state', 'session_conflict'
--         );
--       END IF;
--       IF v_claim.state <> 'admitting' THEN
--         UPDATE public.vip_subscription_checkout_claims
--            SET state = 'admitting',
--                session_id = COALESCE(session_id, p_session_id),
--                expires_at = GREATEST(expires_at, v_barrier_expires_at),
--                updated_at = now()
--          WHERE user_id = p_user_id
--            AND request_id = p_request_id
--            AND intent_hash = p_intent_hash;
--         IF NOT FOUND THEN
--           RAISE EXCEPTION 'VIP subscription replay barrier disappeared while locked';
--         END IF;
--       END IF;
--     END IF;
--     RETURN jsonb_build_object(
--       'success', true,
--       'admitted', false,
--       'state', 'replay',
--       'finalize_required', (
--         v_claim_found
--         AND v_claim.request_id = p_request_id
--         AND v_claim.intent_hash = p_intent_hash
--       ),
--       'stripe_subscription_id', p_stripe_subscription_id
--     );
--   END IF;
--
--   -- Production intentionally keeps one current subscription row per user.
--   -- Lock that row now. A live Card obligation or unexpired Diamond grant is an
--   -- overlap; an expired/terminal row is recycled only after every entitlement
--   -- and claim check below succeeds, inside this same admission transaction.
--   SELECT * INTO v_prior_subscription
--     FROM public.vip_subscriptions subscription
--    WHERE subscription.user_id = p_user_id
--      AND subscription.stripe_subscription_id IS DISTINCT FROM p_stripe_subscription_id
--    FOR UPDATE;
--   IF FOUND AND (
--     (
--       v_prior_subscription.stripe_subscription_id IS NOT NULL
--       AND left(v_prior_subscription.stripe_subscription_id, 8) <> 'diamond_'
--       AND v_prior_subscription.status IN (
--         'active', 'trialing', 'past_due', 'unpaid', 'incomplete', 'paused'
--       )
--     ) OR (
--       v_prior_subscription.stripe_subscription_id IS NOT NULL
--       AND left(v_prior_subscription.stripe_subscription_id, 8) = 'diamond_'
--       AND v_prior_subscription.status IN ('active', 'trialing')
--       AND (
--         v_prior_subscription.tier = 'lifetime'
--         OR v_prior_subscription.current_period_end > now()
--       )
--     )
--   ) THEN
--     RETURN jsonb_build_object(
--       'success', false,
--       'admitted', false,
--       'state', 'vip_entitlement_active'
--     );
--   END IF;
--
--   -- A running term still refuses Card Checkout unless it is positively a
--   -- complimentary one (signup, phone-verification or promotional grant on an
--   -- account with no paid VIP record on any rail). Unknown provenance keeps
--   -- refusing: vip_running_term_is_complimentary() answers TRUE only on proof.
--   IF v_profile.vip_tier = 'lifetime'
--      OR (
--        v_profile.vip_expires_at IS NOT NULL
--        AND v_profile.vip_expires_at > now()
--        AND public.vip_running_term_is_complimentary(p_user_id) IS NOT TRUE
--      ) THEN
--     RETURN jsonb_build_object(
--       'success', false,
--       'admitted', false,
--       'state', 'vip_entitlement_active'
--     );
--   END IF;
--
--   IF v_claim_found THEN
--     IF v_claim.request_id = p_request_id
--        AND v_claim.intent_hash = p_intent_hash THEN
--       IF v_claim.session_id IS NOT NULL
--          AND p_session_id IS DISTINCT FROM v_claim.session_id THEN
--         RETURN jsonb_build_object(
--           'success', false,
--           'admitted', false,
--           'state', 'session_conflict'
--         );
--       END IF;
--
--       UPDATE public.vip_subscription_checkout_claims
--          SET state = 'admitting',
--              session_id = COALESCE(session_id, p_session_id),
--              expires_at = GREATEST(expires_at, v_barrier_expires_at),
--              updated_at = now()
--        WHERE user_id = p_user_id
--          AND request_id = p_request_id
--          AND intent_hash = p_intent_hash;
--       IF NOT FOUND THEN
--         RAISE EXCEPTION 'VIP subscription admission barrier disappeared while locked';
--       END IF;
--       IF v_prior_subscription.id IS NOT NULL THEN
--         UPDATE public.vip_subscriptions
--            SET stripe_subscription_id = p_stripe_subscription_id,
--                updated_at = now()
--          WHERE id = v_prior_subscription.id;
--         IF NOT FOUND THEN
--           RAISE EXCEPTION 'Terminal VIP subscription row disappeared while locked';
--         END IF;
--       END IF;
--       RETURN jsonb_build_object(
--         'success', true,
--         'admitted', true,
--         'state', 'admitted',
--         'finalize_required', true,
--         'claim_adopted', true,
--         'barrier_expires_at', v_barrier_expires_at,
--         'stripe_subscription_id', p_stripe_subscription_id
--       );
--     END IF;
--
--     IF v_claim.state = 'admitting'
--        OR v_claim.expires_at > now() THEN
--       RETURN jsonb_build_object(
--         'success', false,
--         'admitted', false,
--         'state', 'claim_conflict'
--       );
--     END IF;
--
--     DELETE FROM public.vip_subscription_checkout_claims
--      WHERE user_id = p_user_id
--        AND state <> 'admitting';
--   END IF;
--
--   -- A classified legacy subscription can supply a deterministic synthetic
--   -- request/hash. It is safe to establish that barrier only after proving no
--   -- active entitlement and no unexpired conflicting claim above.
--   INSERT INTO public.vip_subscription_checkout_claims(
--     user_id,
--     request_id,
--     intent_hash,
--     state,
--     session_id,
--     expires_at,
--     updated_at
--   ) VALUES (
--     p_user_id,
--     p_request_id,
--     p_intent_hash,
--     'admitting',
--     p_session_id,
--     v_barrier_expires_at,
--     now()
--   );
--
--   IF v_prior_subscription.id IS NOT NULL THEN
--     UPDATE public.vip_subscriptions
--        SET stripe_subscription_id = p_stripe_subscription_id,
--            updated_at = now()
--      WHERE id = v_prior_subscription.id;
--     IF NOT FOUND THEN
--       RAISE EXCEPTION 'Terminal VIP subscription row disappeared while locked';
--     END IF;
--   END IF;
--
--   RETURN jsonb_build_object(
--     'success', true,
--     'admitted', true,
--     'state', 'admitted',
--     'finalize_required', true,
--     'claim_adopted', false,
--     'barrier_expires_at', v_barrier_expires_at,
--     'stripe_subscription_id', p_stripe_subscription_id
--   );
-- END;
-- $function$;
--
-- CREATE OR REPLACE FUNCTION public.reverse_vip_gift_atomic(p_gift uuid, p_refunded integer, p_dispute text DEFAULT NULL::text, p_dispute_id text DEFAULT NULL::text)
--  RETURNS jsonb
--  LANGUAGE plpgsql
--  SECURITY DEFINER
--  SET search_path TO 'public', 'extensions'
-- AS $function$
-- DECLARE g public.vip_gifts%ROWTYPE; blocked boolean;
-- BEGIN
--  SELECT * INTO g FROM public.vip_gifts WHERE id=p_gift FOR UPDATE;
--  IF NOT FOUND OR g.method<>'card' OR p_refunded IS NULL OR p_refunded<0 OR p_refunded>g.amount OR
--     (p_dispute IS NOT NULL AND p_dispute NOT IN('open','won','lost')) THEN
--    RETURN jsonb_build_object('success',false,'error','invalid_reversal'); END IF;
--  -- Refunds are monotonic. A late created event cannot reopen a closed dispute.
--  UPDATE public.vip_gifts SET refunded_amount=greatest(refunded_amount,p_refunded),
--    dispute_id=COALESCE(p_dispute_id,dispute_id),
--    dispute_status=CASE WHEN dispute_status IN('won','lost') AND p_dispute='open' THEN dispute_status
--                        ELSE COALESCE(p_dispute,dispute_status) END WHERE id=g.id RETURNING * INTO g;
--  blocked:=g.refunded_amount>=g.amount OR g.dispute_status IN('open','lost');
--  IF blocked THEN
--    -- Same profile lock as redemption and self checkout. Never revoke a later independent grant.
--    PERFORM 1 FROM public.profiles WHERE id=g.recipient_id FOR UPDATE;
--    UPDATE public.profiles SET is_vip=COALESCE((g.previous_entitlement->>'is_vip')::boolean,false),
--      vip_tier=g.previous_entitlement->>'tier',
--      vip_expires_at=(g.previous_entitlement->>'expires_at')::timestamptz,
--      vip_gift_id=NULL,updated_at=now()
--    WHERE id=g.recipient_id AND vip_gift_id=g.id;
--    UPDATE public.vip_gifts SET status=CASE WHEN refunded_amount>=amount THEN 'refunded' ELSE 'disputed' END WHERE id=g.id;
--  ELSIF g.status='disputed' THEN
--    -- A won dispute makes the card redeemable again. A previous redeemed term
--    -- is restored only if no subsequent writer changed its exact snapshot.
--    IF g.redeemed_at IS NULL THEN
--      UPDATE public.vip_gifts SET status='available' WHERE id=g.id;
--    ELSE
--      PERFORM 1 FROM public.profiles WHERE id=g.recipient_id FOR UPDATE;
--      UPDATE public.profiles SET is_vip=true,vip_tier=g.granted_entitlement->>'tier',
--        vip_expires_at=(g.granted_entitlement->>'expires_at')::timestamptz,vip_gift_id=g.id,updated_at=now()
--      WHERE id=g.recipient_id AND vip_gift_id IS NULL AND
--        (is_vip,vip_tier,vip_expires_at) IS NOT DISTINCT FROM
--        ((g.previous_entitlement->>'is_vip')::boolean,g.previous_entitlement->>'tier',
--         (g.previous_entitlement->>'expires_at')::timestamptz);
--      UPDATE public.vip_gifts SET status='redeemed' WHERE id=g.id;
--    END IF;
--  END IF;
--  RETURN jsonb_build_object('success',true);
-- END $function$;
--
-- CREATE OR REPLACE FUNCTION public.fn_ca_void_test_funded_vip_purchase(p_reference_id text, p_operator text, p_reason text, p_op_id text)
--  RETURNS jsonb
--  LANGUAGE plpgsql
--  SECURITY DEFINER
--  SET search_path TO 'public', 'pg_temp'
-- AS $function$
-- DECLARE
--   v_prior     public.ca_test_funded_spend_voids%ROWTYPE;
--   v_req       public.vip_diamond_purchase_requests%ROWTYPE;
--   v_spend     public.diamond_transactions%ROWTYPE;
--   v_spends    integer;
--   v_profile   record;
--   v_mint_ids  uuid[];
--   v_mint_refs text[];
--   v_minted    integer;
--   v_other     integer;
--   v_tier      text;
--   v_expires   timestamptz;
--   v_before    jsonb;
--   v_after     jsonb;
--   v_now       timestamptz := now();
--   v_row       public.ca_test_funded_spend_voids%ROWTYPE;
-- BEGIN
--   IF COALESCE(btrim(p_reference_id), '') = '' OR COALESCE(btrim(p_operator), '') = ''
--      OR COALESCE(btrim(p_op_id), '') = '' OR length(btrim(COALESCE(p_reason, ''))) < 20 THEN
--     RETURN jsonb_build_object('ok', false, 'reason', 'invalid_arguments');
--   END IF;
--
--   PERFORM pg_advisory_xact_lock(hashtextextended('ca_test_funded_spend_void:' || p_reference_id, 0));
--
--   SELECT * INTO v_prior FROM public.ca_test_funded_spend_voids WHERE reference_id = p_reference_id;
--   IF FOUND THEN
--     RETURN jsonb_build_object('ok', true, 'replayed', true, 'void', to_jsonb(v_prior));
--   END IF;
--   IF EXISTS (SELECT 1 FROM public.ca_test_funded_spend_voids WHERE op_id = p_op_id) THEN
--     RETURN jsonb_build_object('ok', false, 'reason', 'op_id_used_for_another_purchase');
--   END IF;
--
--   SELECT * INTO v_req FROM public.vip_diamond_purchase_requests WHERE reference_id = p_reference_id;
--   IF NOT FOUND THEN
--     RETURN jsonb_build_object('ok', false, 'reason', 'purchase_not_found');
--   END IF;
--
--   SELECT count(*) INTO v_spends FROM public.diamond_transactions
--    WHERE reference_id = p_reference_id AND user_id = v_req.user_id;
--   SELECT * INTO v_spend FROM public.diamond_transactions
--    WHERE reference_id = p_reference_id AND user_id = v_req.user_id
--      AND transaction_type = 'vip_membership' AND amount < 0;
--   IF v_spends <> 1 OR v_spend.id IS NULL THEN
--     RETURN jsonb_build_object('ok', false, 'reason', 'purchase_debit_not_found');
--   END IF;
--
--   SELECT array_agg(t.id ORDER BY t.created_at), array_agg(t.reference_id ORDER BY t.created_at),
--          COALESCE(sum(t.amount), 0)::integer
--     INTO v_mint_ids, v_mint_refs, v_minted
--     FROM public.diamond_transactions t
--    WHERE t.user_id = v_req.user_id AND t.amount > 0 AND t.created_at <= v_spend.created_at
--      AND t.transaction_type = 'mint' AND t.issuance_class = 'admin';
--   SELECT COALESCE(sum(t.amount), 0)::integer INTO v_other
--     FROM public.diamond_transactions t
--    WHERE t.user_id = v_req.user_id AND t.amount > 0 AND t.created_at <= v_spend.created_at
--      AND NOT (t.transaction_type = 'mint' AND t.issuance_class = 'admin');
--   IF v_other <> 0 OR v_minted < -v_spend.amount THEN
--     RETURN jsonb_build_object('ok', false, 'reason', 'not_paid_for_with_admin_minted_test_funding',
--                               'admin_minted', v_minted, 'other_credits', v_other);
--   END IF;
--
--   SELECT p.is_vip, p.vip_tier, p.vip_expires_at INTO v_profile
--     FROM public.profiles p WHERE p.id = v_req.user_id FOR UPDATE;
--   IF NOT FOUND THEN
--     RETURN jsonb_build_object('ok', false, 'reason', 'profile_not_found');
--   END IF;
--   v_before := jsonb_build_object('is_vip', v_profile.is_vip, 'vip_tier', v_profile.vip_tier,
--                                  'vip_expires_at', v_profile.vip_expires_at);
--   v_tier := v_req.response ->> 'tier';
--   v_expires := NULLIF(v_req.response ->> 'expires_at', '')::timestamptz;
--
--   IF v_profile.is_vip IS TRUE AND v_profile.vip_expires_at IS NOT NULL AND v_profile.vip_expires_at > v_now THEN
--     IF v_tier IS DISTINCT FROM v_profile.vip_tier OR v_expires IS DISTINCT FROM v_profile.vip_expires_at THEN
--       RETURN jsonb_build_object('ok', false, 'reason', 'entitlement_changed_since_purchase', 'entitlement', v_before);
--     END IF;
--     UPDATE public.profiles
--        SET is_vip = false, vip_tier = NULL, vip_expires_at = v_now, updated_at = v_now
--      WHERE id = v_req.user_id AND vip_tier = v_tier AND vip_expires_at = v_expires;
--   ELSIF v_profile.is_vip IS TRUE AND v_profile.vip_expires_at IS NULL THEN
--     RETURN jsonb_build_object('ok', false, 'reason', 'entitlement_changed_since_purchase', 'entitlement', v_before);
--   END IF;
--
--   SELECT jsonb_build_object('is_vip', p.is_vip, 'vip_tier', p.vip_tier, 'vip_expires_at', p.vip_expires_at)
--     INTO v_after FROM public.profiles p WHERE p.id = v_req.user_id;
--
--   INSERT INTO public.ca_test_funded_spend_voids
--     (reference_id, op_id, user_id, spend_transaction_id, amount, recognized_to, reclassified_as,
--      funding_mint_ids, funding_mint_refs, funding_mint_total, entitlement_before, entitlement_after, operator, reason)
--   VALUES
--     (p_reference_id, p_op_id, v_req.user_id, v_spend.id, -v_spend.amount,
--      COALESCE(v_spend.counterparty, 'revenue:vip_membership'),
--      'unauthorized_test_funding_not_consumption',
--      v_mint_ids, v_mint_refs, v_minted, v_before, v_after, btrim(p_operator), btrim(p_reason))
--   RETURNING * INTO v_row;
--
--   RETURN jsonb_build_object('ok', true, 'replayed', false, 'void', to_jsonb(v_row));
-- END
-- $function$;
--
-- DROP FUNCTION IF EXISTS public.vip_running_term_blocks_card_checkout(uuid);
-- DROP FUNCTION IF EXISTS public.vip_live_card_term(uuid);
-- COMMIT;
