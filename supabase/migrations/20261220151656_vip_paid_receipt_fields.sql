-- Tier 3. Add receipt fields and attach the deferred welcome-credit event.
-- Keep table locks separate from the functions that read live club tables.
-- No grants at installation. Roll back the settlement functions first.
BEGIN;
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '15s';
DO $pre$
BEGIN
  IF md5(pg_get_functiondef('smarter_private.vip_signup_promo_note_chips(uuid,jsonb)'::regprocedure))
     IS DISTINCT FROM '41bd681dd4b54eca8d589d048cbb2dcf' THEN
    RAISE EXCEPTION 'VIP chip receipt contract changed';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.diamond_reward_catalog WHERE action_key='vip_stipend'
                 AND active AND diamonds=500 AND NOT counts_toward_daily_cap AND NOT lifetime) THEN
    RAISE EXCEPTION 'Unexpected VIP stipend reward configuration';
  END IF;
  IF EXISTS (SELECT 1 FROM public.vip_renewal_promo_awards) THEN
    RAISE EXCEPTION 'Renewal history changed: reconcile existing stipends before installing';
  END IF;
END;
$pre$;
ALTER TABLE public.vip_signup_promo_awards ADD COLUMN reversed_at timestamptz;
ALTER TABLE public.vip_renewal_promo_awards
  ADD COLUMN reversed_at timestamptz,
  ADD COLUMN diamonds smallint NOT NULL DEFAULT 0,
  ADD COLUMN stipend_reference_id text,
  ADD CONSTRAINT vip_renewal_stipend_receipt CHECK (
    (diamonds = 0 AND stipend_reference_id IS NULL AND status <> 'awarded')
    OR (diamonds = 500 AND stipend_reference_id IS NOT NULL
       AND stipend_reference_id = 'vip_stipend_' || user_id::text || '_' || to_char(paid_at AT TIME ZONE 'America/Chicago','YYYY-MM')));

-- The phone and club membership triggers call the welcome producer
-- directly. Persist the grant on the paid receipt in the SAME transaction.
CREATE FUNCTION smarter_private.vip_note_welcome_chips()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public
AS $function$
BEGIN
  IF NEW.amount = 25 AND NEW.union_id = 'fade0000-0000-0000-0000-000000000001'::uuid
     AND NEW.op_id IN (md5('kingfish-signup-bonus:' || NEW.user_id::text)::uuid,
                       md5('signup-welcome-back:' || NEW.user_id::text)::uuid)
     AND EXISTS (SELECT 1 FROM public.vip_signup_promo_awards a
                  WHERE a.user_id = NEW.user_id AND a.chips_status <> 'granted'
                    AND a.amount_paid_cents = 100 AND a.reversed_at IS NULL
                    AND a.paid_at <= NEW.awarded_at) THEN
    PERFORM smarter_private.vip_signup_promo_note_chips(NEW.user_id,
      jsonb_build_object('success',true,'status','granted','amount',NEW.amount,
        'club_id',NEW.club_id,'op_id',NEW.op_id,'transaction_id',NEW.transaction_id));
  END IF;
  RETURN NULL;
END;
$function$;
REVOKE ALL ON FUNCTION smarter_private.vip_note_welcome_chips() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER vip_note_welcome_chips
AFTER INSERT OR UPDATE OF status ON public.sp_signup_welcome_back_awards
FOR EACH ROW WHEN (NEW.status = 'awarded') EXECUTE FUNCTION smarter_private.vip_note_welcome_chips();

DO $permissions$
BEGIN
  IF md5(pg_get_functiondef('smarter_private.vip_note_welcome_chips()'::regprocedure))
       IS DISTINCT FROM '8ec45d343402c6fafe5fe8f6711d932c'
     OR has_function_privilege('service_role','smarter_private.vip_note_welcome_chips()','EXECUTE')
     OR NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname='vip_note_welcome_chips'
        AND tgrelid='public.sp_signup_welcome_back_awards'::regclass AND tgenabled='O') THEN
    RAISE EXCEPTION 'Unexpected VIP claim trigger or execution privileges';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'vip_renewal_stipend_receipt'
      AND conrelid = 'public.vip_renewal_promo_awards'::regclass) THEN
    RAISE EXCEPTION 'Missing renewal stipend constraint';
  END IF;
END;
$permissions$;
COMMIT;

-- ROLLBACK: use a new migration. No previously paid benefits may be erased.
-- BEGIN;
-- SET LOCAL lock_timeout = '2s';
-- DO $protect$
-- BEGIN
--   IF EXISTS (SELECT 1 FROM public.vip_renewal_promo_awards)
--      OR EXISTS (SELECT 1 FROM public.financial_alerts WHERE source = 'vip_promo_reversal') THEN
--     RAISE EXCEPTION 'Preserve new receipts and reversal evidence. Forward migration required.';
--   END IF;
-- END;
-- $protect$;
-- DROP TRIGGER vip_note_welcome_chips ON public.sp_signup_welcome_back_awards;
-- DROP FUNCTION smarter_private.vip_note_welcome_chips();
-- ALTER TABLE public.vip_signup_promo_awards DROP COLUMN reversed_at;
-- ALTER TABLE public.vip_renewal_promo_awards DROP CONSTRAINT vip_renewal_stipend_receipt,
--   DROP COLUMN reversed_at, DROP COLUMN diamonds, DROP COLUMN stipend_reference_id;
-- COMMIT;
