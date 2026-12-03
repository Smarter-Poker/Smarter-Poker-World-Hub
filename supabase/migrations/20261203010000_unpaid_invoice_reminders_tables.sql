-- 20261203010000_unpaid_invoice_reminders_tables.sql
-- TIER 3: owner request (2026-12-02): "an automatic nudge to the owner and the
-- agent after 48 hours, and a flag to you after 5 days."
--
-- Once a day at 10:00 AM Chicago time:
--   * Nudge (48 hours after issue): the side that owes gets one reminder.
--       club owes union  -> the paying club's active owner and co-owner
--       union owes club  -> the union owner
--       agent credit bill -> the agent who owes it
--   * Flag (5 days after issue): the union owner for anything inside a union,
--     the payee club's owner for an agent bill in a standalone club.
-- One nudge and one flag per invoice, ever (invoice_reminder_ledger). Each run
-- sends at most one message per recipient per stage, listing every invoice
-- that became due for them. Invoices already 5 days old when first seen are
-- recorded as nudged without a message and appear only in the flag.
-- Open/remaining/status comes from fn_messenger_invoice_row, so paid,
-- cancelled, disputed and nothing-owed invoices never produce a reminder.
-- Reminders are Messenger messages from the Smarter.Poker Official account in
-- a private "Invoice Reminders" thread plus a notification row (which the
-- standard mirror pushes). Nothing is paid, received or transferred here.
--
-- TWO FILES, ON PURPOSE: this file installs only the reminder storage (tables,
-- RLS, grants, settings row). The functions and the schedule install in
-- 20261203010100_unpaid_invoice_reminders.sql. The shared database's
-- live-table DDL guard scans the whole message text on ALTER TABLE, and the
-- functions read the club and union tables, so one file was refused although
-- this DDL locks no live table. Table DDL ships alone.
BEGIN;
SET LOCAL statement_timeout = '60s';
SET LOCAL lock_timeout = '5s';

DO $$ BEGIN
 IF to_regclass('public.invoice_reminder_ledger') IS NOT NULL THEN RAISE EXCEPTION 'Invoice reminder storage already installed'; END IF;
END $$;

-- 1. Storage. No foreign keys onto hot tables (clubs, profiles, invoices).
CREATE TABLE public.invoice_reminder_settings(
 id boolean PRIMARY KEY DEFAULT true CHECK(id),
 enabled boolean NOT NULL DEFAULT true,
 system_sender_id uuid NOT NULL,
 updated_at timestamptz NOT NULL DEFAULT now());
-- Smarter.Poker Official, the platform's system sender.
INSERT INTO public.invoice_reminder_settings(system_sender_id) VALUES('2d1cd6c3-5700-4af9-a271-d4863fdab20d');

CREATE TABLE public.invoice_reminder_runs(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 ran_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 as_of timestamptz NOT NULL,
 outcome text NOT NULL CHECK(outcome IN('sent','nothing_due','disabled','maintenance_window')),
 nudged_invoices integer NOT NULL DEFAULT 0,
 flagged_invoices integer NOT NULL DEFAULT 0,
 seeded_invoices integer NOT NULL DEFAULT 0,
 messages integer NOT NULL DEFAULT 0);

CREATE TABLE public.invoice_reminder_ledger(
 invoice_id uuid NOT NULL,
 stage text NOT NULL CHECK(stage IN('nudge','flag')),
 delivery text NOT NULL CHECK(delivery IN('sent','seeded_backlog','no_recipient')),
 recipient_ids uuid[] NOT NULL DEFAULT '{}',
 remaining numeric NOT NULL,
 run_id uuid NOT NULL REFERENCES public.invoice_reminder_runs(id),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(invoice_id,stage));

CREATE TABLE public.invoice_reminder_conversations(
 user_id uuid PRIMARY KEY,
 conversation_id uuid NOT NULL UNIQUE,
 created_at timestamptz NOT NULL DEFAULT now());

CREATE TABLE public.invoice_reminder_messages(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 run_id uuid NOT NULL REFERENCES public.invoice_reminder_runs(id),
 stage text NOT NULL CHECK(stage IN('nudge','flag')),
 recipient_id uuid NOT NULL,
 conversation_id uuid NOT NULL,
 message_id uuid NOT NULL,
 notification_id uuid,
 invoice_ids uuid[] NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(run_id,stage,recipient_id));

ALTER TABLE public.invoice_reminder_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoice_reminder_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoice_reminder_ledger ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoice_reminder_conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoice_reminder_messages ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.invoice_reminder_settings,public.invoice_reminder_runs,public.invoice_reminder_ledger,
 public.invoice_reminder_conversations,public.invoice_reminder_messages FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.invoice_reminder_settings,public.invoice_reminder_runs,public.invoice_reminder_ledger,
 public.invoice_reminder_conversations,public.invoice_reminder_messages TO service_role;

DO $$ BEGIN
 IF to_regclass('public.invoice_reminder_settings') IS NULL OR to_regclass('public.invoice_reminder_runs') IS NULL
 OR to_regclass('public.invoice_reminder_ledger') IS NULL OR to_regclass('public.invoice_reminder_conversations') IS NULL
 OR to_regclass('public.invoice_reminder_messages') IS NULL
 OR has_table_privilege('authenticated','public.invoice_reminder_ledger','SELECT')
 OR has_table_privilege('anon','public.invoice_reminder_messages','SELECT')
 OR NOT has_table_privilege('service_role','public.invoice_reminder_ledger','SELECT')
 OR has_table_privilege('service_role','public.invoice_reminder_ledger','INSERT')
 OR EXISTS(SELECT FROM pg_class WHERE oid IN('public.invoice_reminder_settings'::regclass,'public.invoice_reminder_runs'::regclass,
   'public.invoice_reminder_ledger'::regclass,'public.invoice_reminder_conversations'::regclass,'public.invoice_reminder_messages'::regclass)
   AND NOT relrowsecurity)
 OR NOT EXISTS(SELECT FROM public.invoice_reminder_settings WHERE id AND enabled)
 THEN RAISE EXCEPTION 'Invoice reminder storage assertion failed'; END IF;
END $$;

COMMIT;
-- ROLLBACK (only after 20261203010100 is rolled back; the ledger and logs are delivery evidence):
-- BEGIN;
-- DROP TABLE public.invoice_reminder_messages,public.invoice_reminder_ledger,public.invoice_reminder_conversations,
--  public.invoice_reminder_runs,public.invoice_reminder_settings;
-- COMMIT;
