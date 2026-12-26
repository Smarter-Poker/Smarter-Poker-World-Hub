-- Track whether each club_invite_ad_offer_map row was explicitly pinned by an
-- operator or auto-inferred on first Meta lead / click, so operator overrides
-- remain distinguishable from auto-registered creatives.
ALTER TABLE public.club_invite_ad_offer_map
  ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'operator';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'club_invite_ad_offer_map_source_check'
      AND conrelid = 'public.club_invite_ad_offer_map'::regclass
  ) THEN
    ALTER TABLE public.club_invite_ad_offer_map
      ADD CONSTRAINT club_invite_ad_offer_map_source_check
      CHECK (source IN ('operator', 'auto_inferred'));
  END IF;
END $$;
