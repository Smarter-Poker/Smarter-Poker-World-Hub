-- Tier 3. Storage for two things: who pressed Send Again on a weekly document, and each club's
-- switch for automatic invoice reminders. A third reminder stage (the day before an invoice is due)
-- is added and stays OFF until the owner approves its wording. The functions are in 20270101021600:
-- production refuses table DDL in a message that also names a live table. No foreign key to a hot
-- relation. No receipt, balance, invoice or statement is changed by this file.
BEGIN;
SET LOCAL lock_timeout='3s';
DO $$ BEGIN
 IF to_regclass('public.weekly_document_resends') IS NOT NULL THEN RAISE EXCEPTION 'weekly_document_resends already exists'; END IF;
END $$;
CREATE TABLE public.weekly_document_resends(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 document_kind text NOT NULL CHECK(document_kind IN('statement','invoice')),
 club_id uuid NOT NULL,
 document_key text NOT NULL,
 recipient_id uuid NOT NULL,
 sent_by uuid NOT NULL,
 outcome text NOT NULL CHECK(outcome IN('delivered','notified_again')),
 sent_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX weekly_document_resends_recent ON public.weekly_document_resends(document_key,recipient_id,sent_at DESC);
CREATE TABLE public.invoice_reminder_club_switches(
 club_id uuid NOT NULL,
 invoice_kind text NOT NULL CHECK(invoice_kind IN('union','credit')),
 reminders_on boolean NOT NULL,
 changed_by uuid NOT NULL,
 changed_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(club_id,invoice_kind));
ALTER TABLE public.weekly_document_resends ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoice_reminder_club_switches ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.weekly_document_resends,public.invoice_reminder_club_switches FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.weekly_document_resends,public.invoice_reminder_club_switches TO service_role;
ALTER TABLE public.invoice_reminder_settings ADD COLUMN before_due_enabled boolean NOT NULL DEFAULT false;
ALTER TABLE public.invoice_reminder_ledger DROP CONSTRAINT invoice_reminder_ledger_stage_check;
ALTER TABLE public.invoice_reminder_ledger ADD CONSTRAINT invoice_reminder_ledger_stage_check CHECK(stage IN('before_due','nudge','flag'));
ALTER TABLE public.invoice_reminder_messages DROP CONSTRAINT invoice_reminder_messages_stage_check;
ALTER TABLE public.invoice_reminder_messages ADD CONSTRAINT invoice_reminder_messages_stage_check CHECK(stage IN('before_due','nudge','flag'));
COMMIT;
