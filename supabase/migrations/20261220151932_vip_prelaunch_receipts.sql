-- Tier 3 | Owner-approved extension of the paid VIP bundle to two pre-launch invoices.
-- Slimmons and BLACKBET each had an existing posted 25-chip credit. Honor it
-- as instructed, paying only 500 Diamonds per verified $1 signup. The private
-- alert evidence contains the matched Stripe invoice and original chip entry.
-- No generated customer, player or ledger IDs in source. No new VIP time.
-- The mint and receipt share the normal signup account lock and replay key.
-- Irreversible once committed. Never claw back an issued promotional credit.
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '12s';
-- The authorized service supplies verified Stripe facts at execution. Dry run
-- rolls the entire settlement back, including minted balances and notices.
DO $pre$
BEGIN
  IF md5(pg_get_functiondef('public.fn_sp_vip_signup_promo_award(uuid,text,text,integer,timestamptz)'::regprocedure))
      IS DISTINCT FROM '3730367d2d3ab19508665bddc786c893' THEN
    RAISE EXCEPTION 'Signup grant has changed';
  END IF;
END;
$pre$;
CREATE FUNCTION public.fn_sp_vip_prelaunch_receipts(p_verified jsonb, p_commit boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public
AS $settle$
DECLARE
  totals jsonb := '[]';
  r record;
  previous_balance bigint;
  previous_chips bigint;
  answer jsonb;
  applied integer := 0;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Verified service only' USING ERRCODE = '42501';
  END IF;
  IF jsonb_typeof(p_verified) IS DISTINCT FROM 'array' OR jsonb_array_length(p_verified) <> 2 THEN
    RAISE EXCEPTION 'Expected exactly two verified invoices';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('vip_intro_bundle_extension',0));
  IF EXISTS (SELECT 1 FROM public.financial_alerts WHERE source = 'vip_intro_bundle_extension') THEN
    RAISE EXCEPTION 'Check existing settlement receipts before retrying';
  END IF;
  BEGIN
    INSERT INTO public.financial_alerts(severity, source, message, context)
    SELECT 'info', 'vip_intro_bundle_extension', 'Pre-launch VIP signup extension. Preserve posted 25 chips.',
      jsonb_build_object('user_id',p.id,'stripe_customer_id',s.stripe_customer_id,
        'stripe_subscription_id',s.stripe_subscription_id,'stripe_invoice_id',x.invoice,
        'paid_at',x.paid_at,'amount_paid_cents',100,'chip_ledger_id',l.id)
    FROM jsonb_to_recordset(p_verified) x(uid uuid, customer text, sub text, invoice text,
      paid_at timestamptz, chip_at timestamptz, cents integer)
    JOIN public.profiles p ON p.id=x.uid AND p.stripe_customer_id=x.customer
    JOIN public.vip_subscriptions s ON s.user_id=p.id AND s.stripe_subscription_id=x.sub
      AND s.stripe_customer_id=x.customer AND s.status='active' AND s.tier='monthly'
    JOIN public.chip_ledger l ON l.to_entity_id=p.id AND l.created_at=x.chip_at
      AND l.amount=25 AND l.status='posted' AND l.to_type='player_wallet'
    WHERE x.cents = 100 AND x.invoice ~ '^in_[A-Za-z0-9]+$'
      AND NOT EXISTS (SELECT FROM public.vip_signup_promo_awards a WHERE a.user_id=p.id);
    IF (SELECT count(*) FROM public.financial_alerts WHERE source = 'vip_intro_bundle_extension') <> 2 THEN
      RAISE EXCEPTION 'Unexpected extension scope';
    END IF;
    FOR r IN
      SELECT f.id AS alert, p.id AS uid, p.username, s.stripe_subscription_id AS sub,
        f.context->>'stripe_invoice_id' AS invoice, (f.context->>'paid_at')::timestamptz AS paid,
        l.id AS credit
      FROM public.financial_alerts f
      JOIN public.profiles p ON p.id = (f.context->>'user_id')::uuid
      JOIN public.vip_subscriptions s ON s.user_id = p.id
        AND s.stripe_subscription_id = f.context->>'stripe_subscription_id'
        AND s.stripe_customer_id = f.context->>'stripe_customer_id'
        AND p.stripe_customer_id = s.stripe_customer_id
      JOIN public.chip_ledger l ON l.id = (f.context->>'chip_ledger_id')::uuid
        AND l.to_entity_id = p.id AND l.to_type = 'player_wallet' AND l.amount = 25 AND l.status = 'posted'
      WHERE f.source = 'vip_intro_bundle_extension' AND f.resolved IS NOT TRUE
        AND f.context->>'amount_paid_cents' = '100' AND s.status = 'active' AND s.tier = 'monthly'
        AND p.is_vip IS TRUE AND p.vip_expires_at >= s.current_period_end
        AND s.current_period_end > now()
        AND ((p.username = 'Slimmons' AND l.category = 'promo'
            AND l.created_at = '2026-11-05 03:23:18.6983+00'
            AND s.current_period_start = '2026-12-11 21:30:37+00'
            AND (f.context->>'paid_at')::timestamptz = '2026-12-11 21:30:41+00')
          OR (p.username = 'BLACKBET' AND l.category = 'promo_send'
            AND l.created_at = '2026-12-15 01:28:26.527113+00'
            AND s.current_period_start = '2026-12-15 01:24:11+00'
            AND (f.context->>'paid_at')::timestamptz = '2026-12-15 01:24:15+00'))
      ORDER BY p.id FOR UPDATE OF f, s
    LOOP
      PERFORM pg_advisory_xact_lock(hashtextextended('vip-paid-invoice:' || r.invoice, 0));
      PERFORM public.fn_club_membership_lock(r.uid);
      PERFORM pg_advisory_xact_lock(hashtextextended('weekly-welcome-history:' || r.uid::text, 0));
      PERFORM pg_advisory_xact_lock(hashtextextended('vip-signup-promo:' || r.uid::text, 0));
      SELECT diamonds INTO STRICT previous_balance FROM public.profiles WHERE id = r.uid FOR UPDATE;
      SELECT count(*) INTO previous_chips FROM public.chip_ledger
        WHERE to_entity_id = r.uid AND amount = 25 AND status = 'posted';
      IF EXISTS (SELECT FROM public.ca_mint_ledger WHERE op_id = 'vip-signup:' || r.uid::text)
        OR EXISTS (SELECT FROM public.vip_signup_promo_awards
          WHERE user_id = r.uid OR stripe_invoice_id = r.invoice OR stripe_subscription_id = r.sub) THEN
        RAISE EXCEPTION 'Receipt changed before extension';
      END IF;
      INSERT INTO public.vip_signup_promo_awards
        (user_id, stripe_subscription_id, stripe_invoice_id, amount_paid_cents, paid_at, chips_status, chips_detail)
      VALUES (r.uid, r.sub, r.invoice, 100, r.paid, 'granted',
        jsonb_build_object('amount', 25, 'success', true, 'status', 'prior_credit_honored',
          'chip_ledger_id', r.credit));
      answer := public.fn_sp_vip_signup_promo_award(r.uid, r.sub, r.invoice, 100, r.paid);
      IF (answer->>'diamonds')::int IS DISTINCT FROM 500 OR (answer->>'chips')::int IS DISTINCT FROM 25
        OR (SELECT diamonds FROM public.profiles WHERE id = r.uid) IS DISTINCT FROM previous_balance + 500
        OR (SELECT count(*) FROM public.ca_mint_ledger WHERE op_id = 'vip-signup:' || r.uid::text
            AND holder_id = r.uid AND asset = 'diamonds' AND amount = 500 AND action = 'mint') <> 1
        OR (SELECT count(*) FROM public.chip_ledger WHERE to_entity_id = r.uid
            AND amount = 25 AND status = 'posted') <> previous_chips
        OR NOT EXISTS (SELECT FROM public.vip_signup_promo_awards WHERE user_id = r.uid
            AND stripe_invoice_id = r.invoice AND diamonds_status = 'granted'
            AND chips_status = 'granted' AND chips_detail->>'chip_ledger_id' = r.credit::text) THEN
        RAISE EXCEPTION 'Extension totals did not reconcile';
      END IF;
      UPDATE public.financial_alerts SET resolved = true, resolved_at = clock_timestamp(),
        resolution = 'Verified active $1 invoice. Owner extended signup bundle. 500 promotional Diamonds minted once. Prior posted 25 chips honored. No new chip or VIP credit.'
        WHERE id = r.alert;
      totals := totals || jsonb_build_object('name',r.username,'diamonds',500,'new_chips',0);
      applied := applied + 1;
    END LOOP;
    IF applied <> 2 THEN RAISE EXCEPTION 'Expected exactly two verified accounts'; END IF;
    IF p_commit IS NOT TRUE THEN
      RAISE EXCEPTION 'Verified simulation' USING ERRCODE='P5520';
    END IF;
  EXCEPTION WHEN SQLSTATE 'P5520' THEN
    IF p_commit IS TRUE OR applied <> 2 THEN RAISE; END IF;
    RETURN jsonb_build_object('committed',false,'verified',totals);
  END;
  RETURN jsonb_build_object('committed',true,'verified',totals);
END;
$settle$;
REVOKE ALL ON FUNCTION public.fn_sp_vip_prelaunch_receipts(jsonb,boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_sp_vip_prelaunch_receipts(jsonb,boolean) TO service_role;
DO $verify$
BEGIN
  IF has_function_privilege('anon','public.fn_sp_vip_prelaunch_receipts(jsonb,boolean)','EXECUTE')
    OR has_function_privilege('authenticated','public.fn_sp_vip_prelaunch_receipts(jsonb,boolean)','EXECUTE')
    OR NOT has_function_privilege('service_role','public.fn_sp_vip_prelaunch_receipts(jsonb,boolean)','EXECUTE') THEN
    RAISE EXCEPTION 'Invalid extension permissions';
  END IF;
END;
$verify$;
COMMIT;

-- ROLLBACK: no clawbacks. Removing the entry point preserves receipts.
-- BEGIN;
-- DROP FUNCTION public.fn_sp_vip_prelaunch_receipts(jsonb,boolean);
-- COMMIT;
