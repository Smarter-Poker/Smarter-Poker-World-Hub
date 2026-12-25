-- TIER: 3. AUTHOR: Claude. IRREVERSIBLE: no.
-- AFFECTS: public.hub_navigation_daily (one CHECK constraint gains a value).
-- WHY: Players can now pin places to their World Hub, and nothing said what
-- they pin, so the defaults could not be improved.
-- HOW: A daily total per kind of place and spot (row, left-box, right-box). It
-- says "a social page", never which one. As with every row here: no account,
-- device or time.
-- ROLLBACK: delete rows of kind 'pin', then restore the list without it.
-- @live-proof: (SELECT pg_get_constraintdef(oid) LIKE '%pin%' FROM pg_constraint WHERE conrelid = 'public.hub_navigation_daily'::regclass AND conname = 'hub_navigation_daily_kind_check')
BEGIN;
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '8s';
ALTER TABLE public.hub_navigation_daily
  DROP CONSTRAINT hub_navigation_daily_kind_check,
  ADD CONSTRAINT hub_navigation_daily_kind_check
    CHECK (kind IN ('open','none','guide','task','trouble','explain','tour','pin'));
COMMIT;
