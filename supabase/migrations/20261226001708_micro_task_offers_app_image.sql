-- TIER: 2
-- AFFECTS: public.micro_task_offers (one nullable column)
-- IRREVERSIBLE: no
-- WHY: Partners send a picture of the app with each task. The sync dropped it,
--   so a card could only show stand-in art. The address is stored here and only
--   /api/offerwall/art reads it: a player's device never contacts the partner.
--   Install before the code that writes it merges.
-- ROLLBACK: ALTER TABLE public.micro_task_offers DROP COLUMN app_image;
BEGIN;
SET LOCAL lock_timeout = '3s';
ALTER TABLE public.micro_task_offers ADD COLUMN IF NOT EXISTS app_image text;
COMMENT ON COLUMN public.micro_task_offers.app_image IS
  'https address of the app picture the partner sent. Served only through /api/offerwall/art; never sent to a player.';
COMMIT;
