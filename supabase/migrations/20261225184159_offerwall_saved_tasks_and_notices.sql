-- 20261225184159_offerwall_saved_tasks_and_notices.sql
-- TIER: 2 (new table, two partial unique indexes).
-- AFFECTS: public.offerwall_saved_tasks (new), public.notifications (index),
--          public.live_help_tickets (index).
-- The admin funnel is its own file (20261225184200): the live-table guard reads
-- the whole message, and that function reads a private relation.
--
-- WHY
--   1. Saved Micro Tasks lived in one browser. They now belong to the account.
--   2. "You Got Paid" is sent once per payment. The unique index makes a second
--      insert fail with 23505, which notify() already answers by sending no push.
--   3. A player has one open Help Ticket per Micro Task. The index decides it when
--      two presses arrive together. The task is the "[provider:offer]" that ends
--      the subject.
--
-- LOCKS: CREATE INDEX holds SHARE on notifications (about 40,000 rows) and
--   live_help_tickets (17 rows) for the scan. lock_timeout is short: if it is
--   refused, nothing was applied and it is applied again later.

BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

-- 1. Saved tasks -------------------------------------------------------------
CREATE TABLE public.offerwall_saved_tasks (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  offer_key text NOT NULL CHECK (char_length(offer_key) BETWEEN 3 AND 300),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, offer_key)
);

ALTER TABLE public.offerwall_saved_tasks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.offerwall_saved_tasks FROM PUBLIC;
REVOKE ALL ON TABLE public.offerwall_saved_tasks FROM anon;
REVOKE ALL ON TABLE public.offerwall_saved_tasks FROM authenticated;
REVOKE ALL ON TABLE public.offerwall_saved_tasks FROM service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.offerwall_saved_tasks TO service_role;

CREATE POLICY offerwall_saved_tasks_service_all ON public.offerwall_saved_tasks
  FOR ALL TO service_role USING (true) WITH CHECK (true);

-- 2. One paid notice per payment ----------------------------------------------
CREATE UNIQUE INDEX IF NOT EXISTS notifications_task_paid_once
  ON public.notifications (user_id, ((data ->> 'task_paid_key')))
  WHERE type = 'diamond_received' AND (data ? 'task_paid_key');

-- 3. One open Help Ticket per player and Micro Task ---------------------------
CREATE UNIQUE INDEX IF NOT EXISTS live_help_tickets_one_open_micro_task
  ON public.live_help_tickets (user_id, (substring(subject from '\[([^][]+)\]$')))
  WHERE subject LIKE 'Micro Task Help:%' AND status IN ('open', 'in_progress');

-- 4. Nothing is committed unless it holds.
DO $check$
BEGIN
  IF has_table_privilege('authenticated', 'public.offerwall_saved_tasks', 'SELECT')
     OR has_table_privilege('anon', 'public.offerwall_saved_tasks', 'SELECT')
     OR NOT has_table_privilege('service_role', 'public.offerwall_saved_tasks', 'INSERT') THEN
    RAISE EXCEPTION 'offerwall_saved_tasks access is wrong';
  END IF;
END
$check$;

COMMIT;

-- ROLLBACK (saved tasks are lost with the table):
-- BEGIN;
-- DROP INDEX IF EXISTS public.live_help_tickets_one_open_micro_task;
-- DROP INDEX IF EXISTS public.notifications_task_paid_once;
-- DROP TABLE IF EXISTS public.offerwall_saved_tasks;
-- COMMIT;
