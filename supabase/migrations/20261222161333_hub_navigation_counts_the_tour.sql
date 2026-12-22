-- TIER: 3. AUTHOR: Claude. IRREVERSIBLE: no.
-- AFFECTS: public.hub_navigation_daily (one CHECK constraint gains a value).
-- WHY: Nothing showed at which step a new player leaves the first tour.
-- HOW: A daily total per last step seen, by how it ended (done, skip, left).
-- As with every row here: no account, device or time.
-- @live-proof: (SELECT pg_get_constraintdef(oid) LIKE '%tour%' FROM pg_constraint WHERE conrelid = 'public.hub_navigation_daily'::regclass AND conname = 'hub_navigation_daily_kind_check')
BEGIN;
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '8s';
ALTER TABLE public.hub_navigation_daily
  DROP CONSTRAINT hub_navigation_daily_kind_check,
  ADD CONSTRAINT hub_navigation_daily_kind_check
    CHECK (kind IN ('open','none','guide','task','trouble','explain','tour'));
COMMIT;
