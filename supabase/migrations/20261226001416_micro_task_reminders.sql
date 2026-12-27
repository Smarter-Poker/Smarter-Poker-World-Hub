-- 20261226001416_micro_task_reminders.sql
-- TIER: 2 (one new table). AFFECTS: public.micro_task_reminders (new).
-- INSTALL: before the code that uses it runs. Without the table the reminder run
-- sends nothing and answers with the reason.
--
-- WHY
--   A player who started a Micro Task and left it half done is told once a day at
--   most what the next step pays (owner order, December 25, 2026). A row here is
--   written before the phone is told, so the rules are the table's own keys:
--     one reminder a player a day (Chicago date)   the primary key
--     two reminders a task, ever                   nth is 1 or 2, each once
--   Two runs at the same moment write one row, and only the writer sends.
--
-- ROLLBACK: DROP TABLE public.micro_task_reminders;

BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '15s';

CREATE TABLE public.micro_task_reminders (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  day date NOT NULL,
  offer_key text NOT NULL CHECK (char_length(offer_key) BETWEEN 3 AND 300),
  nth smallint NOT NULL CHECK (nth IN (1, 2)),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, day),
  CONSTRAINT micro_task_reminders_two_a_task UNIQUE (user_id, offer_key, nth)
);

ALTER TABLE public.micro_task_reminders ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.micro_task_reminders FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT ON TABLE public.micro_task_reminders TO service_role;

DO $check$
BEGIN
  IF has_table_privilege('authenticated', 'public.micro_task_reminders', 'SELECT')
     OR has_table_privilege('anon', 'public.micro_task_reminders', 'SELECT')
     OR NOT has_table_privilege('service_role', 'public.micro_task_reminders', 'INSERT') THEN
    RAISE EXCEPTION 'micro_task_reminders access is wrong';
  END IF;
END
$check$;

COMMIT;
