-- ONE PROMOTIONAL MESSAGE A DAY, 1 OF 2: the notice table takes every sender (2026-12-25).
-- low_chip_notices becomes the one list of automatic promotional notices, whoever
-- sends them, so one limit can be read from one place. The installed columns stay
-- as they are for the readers that use them (user_id, club_id, stage, created_at).
-- club_id may now be empty: "verify your phone" goes to players with no club.
-- stage is a name, not a fixed list, so a new sender needs no migration.
-- TIER 2. Touches one table this repository owns, about 50 rows.
-- ROLLBACK: drop message_key and opened; the wider checks harm nothing.
BEGIN;
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '8s';

ALTER TABLE public.low_chip_notices
  ALTER COLUMN club_id DROP NOT NULL,
  DROP CONSTRAINT low_chip_notices_stage_check,
  ADD CONSTRAINT low_chip_notices_stage_check CHECK (stage ~ '^[a-z][a-z0-9_]{1,39}$'),
  ADD COLUMN message_key text CHECK (length(message_key) BETWEEN 1 AND 200),
  -- When the link was first opened, by the channel it was sent on.
  ADD COLUMN opened jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(opened) = 'object');

COMMENT ON TABLE public.low_chip_notices IS
  'Every automatic promotional notice, one row each: chip notices (out, low, promo, first_play) and every other promotional sender. The one-a-day limit is read from here.';

COMMIT;
