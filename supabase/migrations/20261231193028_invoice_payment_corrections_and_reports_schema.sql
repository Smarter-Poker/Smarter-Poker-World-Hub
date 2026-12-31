-- Tier 3. The tables behind undoing a payment and reporting one. The functions are in 20261231194028:
-- production refuses table DDL in any message that also names a live table, and those functions read
-- member and club rows. No foreign key to a hot relation: who reported is checked by the function.
-- No stored receipt, balance or issued document is changed by this file.
BEGIN;
SET LOCAL lock_timeout='3s';
DO $$ BEGIN
 IF to_regclass('public.accounting_payment_reports') IS NOT NULL THEN RAISE EXCEPTION 'accounting_payment_reports already exists'; END IF;
END $$;
ALTER TABLE public.accounting_received_payments
 ADD COLUMN corrects_operation_id uuid REFERENCES public.accounting_received_payments(operation_id),
 ADD COLUMN previous_amount numeric,
 ADD COLUMN corrected_amount numeric,
 ADD COLUMN reason text;
ALTER TABLE public.accounting_received_payments DROP CONSTRAINT accounting_received_payments_amount_check;
ALTER TABLE public.accounting_received_payments ADD CONSTRAINT accounting_received_payments_amount_check CHECK (
 amount::text NOT IN('NaN','Infinity','-Infinity') AND (
  (corrects_operation_id IS NULL AND amount>0 AND previous_amount IS NULL AND corrected_amount IS NULL AND reason IS NULL)
  OR (corrects_operation_id IS NOT NULL AND corrects_operation_id<>operation_id AND amount<>0 AND previous_amount>=0 AND corrected_amount>=0
   AND amount=corrected_amount-previous_amount AND length(btrim(reason)) BETWEEN 1 AND 256)));
CREATE INDEX accounting_received_payments_corrects_idx ON public.accounting_received_payments(corrects_operation_id) WHERE corrects_operation_id IS NOT NULL;

CREATE TABLE public.accounting_payment_reports(
 operation_id uuid PRIMARY KEY,
 invoice_id uuid NOT NULL REFERENCES public.settlement_invoices(id),
 reporter_id uuid NOT NULL,
 amount numeric NOT NULL CHECK(amount>0 AND amount=round(amount,2) AND amount::text NOT IN('NaN','Infinity')),
 note text CHECK(note IS NULL OR length(btrim(note)) BETWEEN 1 AND 256),
 reported_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 answered_at timestamptz, answered_by uuid,
 CHECK((answered_at IS NULL)=(answered_by IS NULL)));
CREATE UNIQUE INDEX accounting_payment_reports_one_unanswered ON public.accounting_payment_reports(invoice_id) WHERE answered_at IS NULL;
CREATE INDEX accounting_payment_reports_invoice_idx ON public.accounting_payment_reports(invoice_id);
ALTER TABLE public.accounting_payment_reports ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.accounting_payment_reports FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.accounting_payment_reports TO service_role;
COMMENT ON TABLE public.accounting_payment_reports IS 'What the billed side says it sent. It never changes a balance: only the issuer marks an invoice paid.';
ALTER TABLE public.agent_weekly_statement_deliveries ALTER COLUMN notification_id DROP NOT NULL;
COMMIT;
