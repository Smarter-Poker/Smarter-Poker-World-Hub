-- TIER: 2
-- AFFECTS: public.micro_task_offers (one nullable column, one partial index)
-- IRREVERSIBLE: no
-- WHY: Offerwall.GG names an offer in its postback by the ad network's id
--   (externalId), while its catalog and click links use its own id. Without the
--   network id beside ours, a paid task could never be matched to its offer.
-- ROLLBACK: DROP INDEX public.micro_task_offers_provider_external_offer_id_idx;
--   ALTER TABLE public.micro_task_offers DROP COLUMN external_offer_id;
-- Installed 2026-12-25 through the migration endpoint; read back as version 20261225161309.
BEGIN;
SET LOCAL lock_timeout = '3s';
ALTER TABLE public.micro_task_offers ADD COLUMN IF NOT EXISTS external_offer_id text;
COMMENT ON COLUMN public.micro_task_offers.external_offer_id IS
  'The ad network''s own id for the offer. Offerwall.GG names offers by it in postbacks; offer_id is the id its catalog and click links use.';
CREATE INDEX IF NOT EXISTS micro_task_offers_provider_external_offer_id_idx
  ON public.micro_task_offers (provider, external_offer_id) WHERE external_offer_id IS NOT NULL;
COMMIT;
