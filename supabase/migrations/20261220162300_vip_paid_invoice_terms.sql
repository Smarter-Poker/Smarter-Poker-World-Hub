-- Tier 3. Invoice ownership and paid-term identity for VIP.
-- Replaying one invoice was safe, but two invoice IDs for one period could
-- both pay, and a late projection could overwrite a newer paid period.
-- No historical payment, grant or access is changed during installation.
BEGIN;
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '15s';
DO $pre$
BEGIN
  IF md5(pg_get_functiondef('public.apply_vip_subscription_projection(uuid,text,text,text,text,text,text,numeric,timestamptz,timestamptz,boolean,timestamptz)'::regprocedure))
      IS DISTINCT FROM '960cc7d92b92d314ca148336534fbf76'
    OR md5(pg_get_functiondef('public.fn_sp_vip_signup_promo_award(uuid,text,text,integer,timestamptz)'::regprocedure))
      IS DISTINCT FROM '3730367d2d3ab19508665bddc786c893'
    OR md5(pg_get_functiondef('public.fn_sp_vip_renewal_promo_award(uuid,text,text,integer,timestamptz)'::regprocedure))
      IS DISTINCT FROM 'c6db86e5f1ae47aeec69530e1f94d5f4'
    OR md5(pg_get_functiondef('public.fn_sp_vip_promo_payment_reversed(text,text,text,text)'::regprocedure))
      IS DISTINCT FROM '1c4612b2df778a3907d23a251a69fe82'
    OR EXISTS (SELECT 1 FROM public.vip_renewal_promo_awards) THEN
    RAISE EXCEPTION 'VIP settlement contract or renewal history changed';
  END IF;
END;
$pre$;

CREATE TABLE public.vip_paid_invoice_terms (
  stripe_invoice_id text PRIMARY KEY,
  stripe_subscription_id text NOT NULL,
  user_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('signup','renewal')),
  period_start timestamptz NOT NULL,
  period_end timestamptz NOT NULL,
  paid_at timestamptz NOT NULL,
  charge_id text UNIQUE,
  payment_intent_id text UNIQUE,
  CHECK (period_start <= paid_at AND paid_at < period_end),
  CHECK ((charge_id IS NULL) = (payment_intent_id IS NULL)),
  UNIQUE (stripe_subscription_id, period_start)
);
ALTER TABLE public.vip_paid_invoice_terms ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.vip_paid_invoice_terms FROM PUBLIC, anon, authenticated, service_role;

-- Cover both award RPCs during rollout as well as future direct callers.
-- AFTER INSERT runs only for genuinely new rows. The first account grant
-- and all same-invoice retries retain their existing idempotency semantics.
CREATE FUNCTION smarter_private.vip_bind_paid_invoice_term()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public
AS $body$
DECLARE
  v_sub public.vip_subscriptions%ROWTYPE;
  v_signup boolean := TG_TABLE_NAME = 'vip_signup_promo_awards';
BEGIN
  SELECT * INTO STRICT v_sub FROM public.vip_subscriptions s
   WHERE s.stripe_subscription_id = NEW.stripe_subscription_id
     AND s.user_id = NEW.user_id AND s.status = 'active' FOR SHARE;
  -- A pre-migration signup has no term row. It still owns its original
  -- invoice and period, including after a refund or a subscription switch.
  IF NOT v_signup AND EXISTS (
    SELECT 1 FROM public.vip_signup_promo_awards a
     WHERE a.stripe_invoice_id = NEW.stripe_invoice_id
        OR (a.stripe_subscription_id = NEW.stripe_subscription_id
            AND a.paid_at >= v_sub.current_period_start AND a.paid_at < v_sub.current_period_end)
  ) THEN
    RAISE EXCEPTION 'VIP renewal conflicts with signup';
  END IF;
  INSERT INTO public.vip_paid_invoice_terms
    (stripe_invoice_id,stripe_subscription_id,user_id,kind,period_start,period_end,paid_at)
  VALUES (NEW.stripe_invoice_id,NEW.stripe_subscription_id,NEW.user_id,
    CASE WHEN v_signup THEN 'signup' ELSE 'renewal' END,
    v_sub.current_period_start,v_sub.current_period_end,NEW.paid_at);
  RETURN NULL;
END;
$body$;
REVOKE ALL ON FUNCTION smarter_private.vip_bind_paid_invoice_term() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER vip_bind_paid_signup_term AFTER INSERT ON public.vip_signup_promo_awards
FOR EACH ROW EXECUTE FUNCTION smarter_private.vip_bind_paid_invoice_term();
CREATE TRIGGER vip_bind_paid_renewal_term AFTER INSERT ON public.vip_renewal_promo_awards
FOR EACH ROW EXECUTE FUNCTION smarter_private.vip_bind_paid_invoice_term();

CREATE FUNCTION public.fn_sp_settle_vip_paid_invoice(
  p_user_id uuid, p_stripe_subscription_id text, p_stripe_invoice_id text,
  p_amount_paid_cents integer, p_paid_at timestamptz, p_kind text,
  p_customer_id text, p_charge_id text, p_payment_intent_id text,
  p_period_start timestamptz, p_period_end timestamptz, p_currency text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $body$
DECLARE
  v_result jsonb;
BEGIN
  IF NOT public.fn_caller_is_engine() THEN
    RAISE EXCEPTION 'VIP settlement requires service_role' USING ERRCODE = '42501';
  END IF;
  IF p_currency IS DISTINCT FROM 'usd' OR COALESCE(p_kind,'') NOT IN ('signup','renewal')
     OR COALESCE(p_charge_id,'') !~ '^ch_[A-Za-z0-9]+$'
     OR COALESCE(p_payment_intent_id,'') !~ '^pi_[A-Za-z0-9]+$'
     OR COALESCE(p_customer_id,'') !~ '^cus_[A-Za-z0-9]+$'
     OR NOT COALESCE(p_paid_at >= p_period_start AND p_paid_at < p_period_end, false) THEN
    RAISE EXCEPTION 'Invalid VIP invoice identity or paid period';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('vip-paid-invoice:' || p_stripe_invoice_id, 0));
  PERFORM 1 FROM public.vip_subscriptions s
   WHERE s.stripe_subscription_id = p_stripe_subscription_id AND s.user_id = p_user_id
     AND s.stripe_customer_id = p_customer_id AND s.status = 'active'
     AND s.current_period_start = p_period_start AND s.current_period_end = p_period_end FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'VIP paid period or owner changed'; END IF;

  IF p_kind = 'signup' THEN
    v_result := public.fn_sp_vip_signup_promo_award(p_user_id,p_stripe_subscription_id,
      p_stripe_invoice_id,p_amount_paid_cents,p_paid_at);
  ELSE
    v_result := public.fn_sp_vip_renewal_promo_award(p_user_id,p_stripe_subscription_id,
      p_stripe_invoice_id,p_amount_paid_cents,p_paid_at);
  END IF;
  IF v_result ->> 'status' IN ('payment_reversed','already_qualified') THEN RETURN v_result; END IF;

  -- Exact replay of a signup that predates this migration can establish
  -- proof, but only from that very receipt. No bulk backfill or new credit.
  IF p_kind = 'signup' AND v_result ->> 'status' = 'qualified' THEN
    INSERT INTO public.vip_paid_invoice_terms
      (stripe_invoice_id,stripe_subscription_id,user_id,kind,period_start,period_end,paid_at)
    SELECT a.stripe_invoice_id,a.stripe_subscription_id,a.user_id,p_kind,p_period_start,p_period_end,a.paid_at
      FROM public.vip_signup_promo_awards a
     WHERE a.user_id = p_user_id AND a.stripe_invoice_id = p_stripe_invoice_id
       AND a.stripe_subscription_id = p_stripe_subscription_id AND a.paid_at = p_paid_at
    ON CONFLICT (stripe_invoice_id) DO NOTHING;
  END IF;

  UPDATE public.vip_paid_invoice_terms
     SET charge_id = p_charge_id, payment_intent_id = p_payment_intent_id
   WHERE stripe_invoice_id = p_stripe_invoice_id AND user_id = p_user_id AND kind = p_kind
     AND stripe_subscription_id = p_stripe_subscription_id AND paid_at = p_paid_at
     AND period_start = p_period_start AND period_end = p_period_end
     AND (charge_id IS NULL OR (charge_id = p_charge_id AND payment_intent_id = p_payment_intent_id));
  IF NOT FOUND THEN RAISE EXCEPTION 'VIP settlement does not match the recorded payment'; END IF;
  RETURN v_result;
END;
$body$;
REVOKE ALL ON FUNCTION public.fn_sp_settle_vip_paid_invoice(uuid,text,text,integer,timestamptz,text,text,text,text,timestamptz,timestamptz,text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_sp_settle_vip_paid_invoice(uuid,text,text,integer,timestamptz,text,text,text,text,timestamptz,timestamptz,text)
  TO service_role;

-- Preserve the installed non-Card floors, exact admission and cancellation
-- handling. Change only the ordering check after the subscription row lock.
DO $projection$
BEGIN
  EXECUTE replace(pg_get_functiondef('public.apply_vip_subscription_projection(uuid,text,text,text,text,text,text,numeric,timestamptz,timestamptz,boolean,timestamptz)'::regprocedure),
    $prior$  IF FOUND AND v_subscription.user_id IS DISTINCT FROM p_user_id THEN$prior$, $next$  -- Even when a prior worker left the exact admission fence open,
  -- an older snapshot must never shorten a newer term.
  IF FOUND AND (
      p_current_period_start < v_subscription.current_period_start OR
      (p_current_period_start = v_subscription.current_period_start AND
       p_current_period_end < v_subscription.current_period_end)) THEN
    RETURN jsonb_build_object('success', false, 'projected', false, 'state', 'stale_period');
  END IF;
  IF FOUND AND v_subscription.user_id IS DISTINCT FROM p_user_id THEN$next$);
  EXECUTE replace(pg_get_functiondef('public.fn_sp_vip_promo_payment_reversed(text,text,text,text)'::regprocedure),
    $prior$  SELECT a.user_id INTO v_user FROM public.vip_signup_promo_awards a$prior$, $next$  IF EXISTS (
    SELECT 1 FROM public.vip_paid_invoice_terms t
     WHERE t.stripe_invoice_id = p_stripe_invoice_id
       AND (t.stripe_subscription_id <> p_stripe_subscription_id
         OR (t.charge_id IS NOT NULL AND t.charge_id <> p_charge_id))) THEN
    RAISE EXCEPTION 'Reversal conflicts with original VIP payment';
  END IF;
  SELECT a.user_id INTO v_user FROM public.vip_signup_promo_awards a$next$);
END;
$projection$;

DO $post$
DECLARE
  v_settle regprocedure := 'public.fn_sp_settle_vip_paid_invoice(uuid,text,text,integer,timestamptz,text,text,text,text,timestamptz,timestamptz,text)'::regprocedure;
BEGIN
  IF strpos(pg_get_functiondef('public.apply_vip_subscription_projection(uuid,text,text,text,text,text,text,numeric,timestamptz,timestamptz,boolean,timestamptz)'::regprocedure),'''stale_period''') = 0
    OR strpos(pg_get_functiondef('public.fn_sp_vip_promo_payment_reversed(text,text,text,text)'::regprocedure),'Reversal conflicts with original VIP payment') = 0
    OR NOT has_function_privilege('service_role',v_settle,'EXECUTE')
    OR has_function_privilege('authenticated',v_settle,'EXECUTE')
    OR has_function_privilege('anon',v_settle,'EXECUTE')
    OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.vip_paid_invoice_terms'::regclass)
    OR EXISTS (SELECT 1 FROM pg_policy WHERE polrelid = 'public.vip_paid_invoice_terms'::regclass)
    OR EXISTS (
      SELECT 1 FROM pg_class c CROSS JOIN LATERAL aclexplode(c.relacl) acl
       WHERE c.oid = 'public.vip_paid_invoice_terms'::regclass AND acl.grantee <> c.relowner)
    OR EXISTS (
      SELECT 1 FROM unnest(ARRAY['anon','authenticated','service_role']) AS r(role_name)
       WHERE has_table_privilege(role_name,'public.vip_paid_invoice_terms',
         'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
          OR has_any_column_privilege(role_name,'public.vip_paid_invoice_terms','SELECT,INSERT,UPDATE,REFERENCES')
          OR has_function_privilege(role_name,'smarter_private.vip_bind_paid_invoice_term()','EXECUTE'))
    OR (SELECT count(*) FROM pg_trigger WHERE tgfoid = 'smarter_private.vip_bind_paid_invoice_term()'::regprocedure
      AND tgenabled = 'O') <> 2 THEN
    RAISE EXCEPTION 'Invalid VIP period settlement installation';
  END IF;
END;
$post$;
COMMIT;

-- ROLLBACK: use a new migration before this contract has accepted payments.
-- BEGIN;
-- SET LOCAL lock_timeout = '2s';
-- DO $undo$
-- DECLARE
--   v_original text;
-- BEGIN
--   IF EXISTS (SELECT 1 FROM public.vip_paid_invoice_terms) THEN
--     RAISE EXCEPTION 'Preserve committed invoice terms. Forward migration required.';
--   END IF;
--   v_original := replace(pg_get_functiondef('public.apply_vip_subscription_projection(uuid,text,text,text,text,text,text,numeric,timestamptz,timestamptz,boolean,timestamptz)'::regprocedure),
--     $next$  -- Even when a prior worker left the exact admission fence open,
--   -- an older snapshot must never shorten a newer term.
--   IF FOUND AND (
--       p_current_period_start < v_subscription.current_period_start OR
--       (p_current_period_start = v_subscription.current_period_start AND
--        p_current_period_end < v_subscription.current_period_end)) THEN
--     RETURN jsonb_build_object('success', false, 'projected', false, 'state', 'stale_period');
--   END IF;
--   IF FOUND AND v_subscription.user_id IS DISTINCT FROM p_user_id THEN$next$, $prior$  IF FOUND AND v_subscription.user_id IS DISTINCT FROM p_user_id THEN$prior$);
--   IF md5(v_original) <> '960cc7d92b92d314ca148336534fbf76' THEN
--     RAISE EXCEPTION 'Cannot revert a modified projection';
--   END IF;
--   EXECUTE v_original;
--   v_original := replace(pg_get_functiondef('public.fn_sp_vip_promo_payment_reversed(text,text,text,text)'::regprocedure),
--     $next$  IF EXISTS (
--     SELECT 1 FROM public.vip_paid_invoice_terms t
--      WHERE t.stripe_invoice_id = p_stripe_invoice_id
--        AND (t.stripe_subscription_id <> p_stripe_subscription_id
--          OR (t.charge_id IS NOT NULL AND t.charge_id <> p_charge_id))) THEN
--     RAISE EXCEPTION 'Reversal conflicts with original VIP payment';
--   END IF;
--   SELECT a.user_id INTO v_user FROM public.vip_signup_promo_awards a$next$, $prior$  SELECT a.user_id INTO v_user FROM public.vip_signup_promo_awards a$prior$);
--   IF md5(v_original) <> '1c4612b2df778a3907d23a251a69fe82' THEN
--     RAISE EXCEPTION 'Cannot revert a modified reversal contract';
--   END IF;
--   EXECUTE v_original;
-- END;
-- $undo$;
-- DROP TRIGGER vip_bind_paid_signup_term ON public.vip_signup_promo_awards;
-- DROP TRIGGER vip_bind_paid_renewal_term ON public.vip_renewal_promo_awards;
-- DROP FUNCTION smarter_private.vip_bind_paid_invoice_term();
-- DROP FUNCTION public.fn_sp_settle_vip_paid_invoice(uuid,text,text,integer,timestamptz,text,text,text,text,timestamptz,timestamptz,text);
-- DROP TABLE public.vip_paid_invoice_terms;
-- COMMIT;
