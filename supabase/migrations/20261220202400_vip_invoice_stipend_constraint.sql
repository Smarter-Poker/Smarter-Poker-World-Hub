-- TIER: 3
-- AUTHOR: World Hub VIP
-- AFFECTS: vip_renewal_promo_awards
-- IRREVERSIBLE: no, undo only before any renewal receipts exist.
-- WHY: A delayed February payment and a March renewal could share one
-- Chicago month posting. Reproduced by vip-paid-settlement.test.mjs.
-- HOW: Bind monthly credits to their paid invoice. Preserve annual stipend
-- identity, journal verification, daily issuance limits and service ACL.
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '20s';
LOCK TABLE public.vip_renewal_promo_awards IN ACCESS EXCLUSIVE MODE;
DO $pre$
BEGIN
  IF md5(pg_get_functiondef('public.fn_sp_vip_renewal_promo_award(uuid,text,text,integer,timestamptz)'::regprocedure))
      IS DISTINCT FROM 'c6db86e5f1ae47aeec69530e1f94d5f4' THEN
    RAISE EXCEPTION 'VIP renewal function changed since review';
  END IF;
  IF EXISTS (SELECT 1 FROM public.vip_renewal_promo_awards) THEN
    RAISE EXCEPTION 'Preserve existing renewal receipts and review their reference keys before proceeding';
  END IF;
END $pre$;
ALTER TABLE public.vip_renewal_promo_awards
  ADD CONSTRAINT vip_one_renewal_per_stipend UNIQUE (stipend_reference_id),
  DROP CONSTRAINT vip_renewal_stipend_receipt,
  ADD CONSTRAINT vip_renewal_stipend_receipt CHECK (
    (diamonds = 0 AND stipend_reference_id IS NULL AND status <> 'awarded')
    OR (diamonds = 500 AND stipend_reference_id IS NOT NULL
       AND stipend_reference_id IS NOT DISTINCT FROM CASE
         WHEN amount_paid_cents IN (1999,2000) THEN 'vip_renewal_' || stripe_invoice_id
         WHEN amount_paid_cents IN (19999,20000) THEN
           'vip_stipend_' || user_id::text || '_' || to_char(paid_at AT TIME ZONE 'America/Chicago','YYYY-MM')
       END));

DO $post$
BEGIN
  IF (SELECT count(*) FROM pg_constraint
      WHERE conrelid='public.vip_renewal_promo_awards'::regclass AND convalidated
        AND conname IN ('vip_renewal_stipend_receipt','vip_one_renewal_per_stipend')) <> 2 THEN
    RAISE EXCEPTION 'Missing stipend constraints';
  END IF;
END $post$;
COMMIT;

-- ROLLBACK: restore the original function first, only before any receipts exist.
-- BEGIN;
-- SET LOCAL lock_timeout = '3s';
-- SET LOCAL statement_timeout = '20s';
-- LOCK TABLE public.vip_renewal_promo_awards IN ACCESS EXCLUSIVE MODE;
-- DO $pre$
-- BEGIN
--   IF md5(pg_get_functiondef('public.fn_sp_vip_renewal_promo_award(uuid,text,text,integer,timestamptz)'::regprocedure))
--       IS DISTINCT FROM 'c6db86e5f1ae47aeec69530e1f94d5f4' THEN
--     RAISE EXCEPTION 'VIP renewal function changed since review';
--   END IF;
--   IF EXISTS (SELECT 1 FROM public.vip_renewal_promo_awards) THEN
--     RAISE EXCEPTION 'Preserve existing renewal receipts and review their reference keys before proceeding';
--   END IF;
-- END $pre$;
-- ALTER TABLE public.vip_renewal_promo_awards
--   DROP CONSTRAINT vip_one_renewal_per_stipend,
--   DROP CONSTRAINT vip_renewal_stipend_receipt,
--   ADD CONSTRAINT vip_renewal_stipend_receipt CHECK (
--     (diamonds = 0 AND stipend_reference_id IS NULL AND status <> 'awarded')
--     OR (diamonds = 500 AND stipend_reference_id IS NOT NULL
--        AND stipend_reference_id = 'vip_stipend_' || user_id::text || '_' || to_char(paid_at AT TIME ZONE 'America/Chicago','YYYY-MM')));
-- COMMIT;
