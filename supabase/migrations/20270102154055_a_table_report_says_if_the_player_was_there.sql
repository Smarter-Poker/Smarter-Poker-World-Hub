-- TIER: 2   AFFECTS: public.live_games (one new column)
-- IRREVERSIBLE: no
-- Owner order 2027-01-02: a table report pays diamonds only when the phone was at the room.
-- The server compares the position once and keeps yes or no. The position itself is never stored.
-- Only the service role can write this table; players reach it through /api/poker/live-games.
-- ROLLBACK: ALTER TABLE public.live_games DROP COLUMN at_room;
BEGIN;
SET LOCAL lock_timeout = '2s';
ALTER TABLE public.live_games ADD COLUMN IF NOT EXISTS at_room boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN public.live_games.at_room IS 'The reporting phone was within a mile of the room. No position is kept.';
COMMIT;
