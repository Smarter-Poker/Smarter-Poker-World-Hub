-- TIER: 2
-- AFFECTS: public.micro_task_offers (one nullable column)
-- IRREVERSIBLE: no
-- WHY: One 5xx from a partner hid a task from everybody, for good. A task is now
--   hidden for a failing partner only when different players met it over time, so
--   those failures are kept here: { "<player id>": "<first failure>" }, emptied
--   by the first launch that works. Only the server reads this table.
--   Install before the code that writes it merges.
-- ROLLBACK: ALTER TABLE public.micro_task_offers DROP COLUMN launch_failures;
BEGIN;
SET LOCAL lock_timeout = '3s';
ALTER TABLE public.micro_task_offers ADD COLUMN IF NOT EXISTS launch_failures jsonb;
COMMENT ON COLUMN public.micro_task_offers.launch_failures IS
  'Players whose launch met a failing partner server since the last launch that worked, with the time of each one''s first failure.';
COMMIT;
