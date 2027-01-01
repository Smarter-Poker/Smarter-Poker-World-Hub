-- The day before reminder is on (owner, 2026-12-31). He was shown the words "Invoice Due Soon.
-- This Invoice Is Due Within 24 Hours." and answered "GO AHEAD AND FULLY BUILD, FIX AND ENHANCE
-- ALL OF THESE". The code arrived switched off in 20270101021600. The daily 10 AM Central run
-- sends it once per invoice to whoever owes it, and a club whose reminders are switched off in
-- the Weekly view gets none. Set before_due_enabled to false to stop it.
-- LOCKS: one row. MONEY: none moved. ENGINE: not used by it.
BEGIN;
SET LOCAL lock_timeout = '3s';
UPDATE public.invoice_reminder_settings SET before_due_enabled = true, updated_at = now() WHERE id AND NOT before_due_enabled;
DO $verify$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.invoice_reminder_settings WHERE id AND enabled AND before_due_enabled) THEN
    RAISE EXCEPTION 'the day before reminder is not on';
  END IF;
END $verify$;
COMMIT;
