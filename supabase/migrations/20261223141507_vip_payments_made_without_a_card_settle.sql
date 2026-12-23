-- ============================================================================
-- 20261223141507_vip_payments_made_without_a_card_settle.sql
-- TIER:         3 (money path; two function bodies, one condition each)
-- AFFECTS:      public.fn_sp_settle_vip_paid_invoice,
--               public.fn_sp_vip_promo_payment_reversed
-- IRREVERSIBLE: no (rollback at the end)
--
-- ALERT: StripeVipPaymentUnconfirmed, operational_alert_events row 463199
--   (2026-12-23 14:11Z, invoice in_1UpqFoQMAlYoh8I4E0M6VhL6).
--
-- WHY: a member's card was declined at 14:11:00Z and they paid the $1 first
--   month another way seconds later. Every webhook then failed with "Invalid
--   VIP invoice identity or paid period". Subscription checkout lets Stripe
--   offer Link, Cash App and similar, and Stripe names those payments py_...,
--   not ch_.... Both functions accept only ch_. So the member has VIP but not
--   the 500 Diamonds and 25 chips, and a refund of the same payment would be
--   refused as "Invalid VIP reversal".
--
-- HOW: both conditions accept either prefix. Every other check is unchanged,
--   as is the exact match between the recorded payment and a later refund.
--   No table, wallet or ledger row is touched. Stripe retries the event for
--   about three days, so the member is settled by the next delivery.
-- ============================================================================

BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '20s';

DO $migrate$
DECLARE
  v_old constant text := $o$COALESCE(p_charge_id,'') !~ '^ch_[A-Za-z0-9]+$'$o$;
  v_new constant text := $n$COALESCE(p_charge_id,'') !~ '^(ch|py)_[A-Za-z0-9]+$'$n$;
  v_def text := pg_get_functiondef('public.fn_sp_settle_vip_paid_invoice(uuid,text,text,integer,timestamptz,text,text,text,text,timestamptz,timestamptz,text)'::regprocedure);
BEGIN
  IF md5(v_def) <> '0baa1c84b97c9374ddde7c0e873f245a' THEN
    RAISE EXCEPTION 'fn_sp_settle_vip_paid_invoice changed since it was read (md5 %)', md5(v_def);
  END IF;
  IF (length(v_def) - length(replace(v_def, v_old, ''))) / length(v_old) <> 1 THEN
    RAISE EXCEPTION 'settlement charge condition expected exactly once';
  END IF;
  EXECUTE replace(v_def, v_old, v_new);
END
$migrate$;

DO $migrate$
DECLARE
  v_old constant text := $o$COALESCE(p_charge_id, '') !~ '^ch_[A-Za-z0-9]+$'$o$;
  v_new constant text := $n$COALESCE(p_charge_id, '') !~ '^(ch|py)_[A-Za-z0-9]+$'$n$;
  v_def text := pg_get_functiondef('public.fn_sp_vip_promo_payment_reversed(text,text,text,text)'::regprocedure);
BEGIN
  IF md5(v_def) <> '4f934fc546ec31dcd6c5df5d8aa010e0' THEN
    RAISE EXCEPTION 'fn_sp_vip_promo_payment_reversed changed since it was read (md5 %)', md5(v_def);
  END IF;
  IF (length(v_def) - length(replace(v_def, v_old, ''))) / length(v_old) <> 1 THEN
    RAISE EXCEPTION 'reversal charge condition expected exactly once';
  END IF;
  EXECUTE replace(v_def, v_old, v_new);
END
$migrate$;

COMMIT;

-- ROLLBACK: a new migration that swaps '^(ch|py)_' back to '^ch_' in both.
