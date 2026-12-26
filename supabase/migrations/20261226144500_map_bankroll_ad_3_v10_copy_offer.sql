-- Map duplicated Meta ad creative `New Leads Ad - Bankroll Ad 3 v10 - Copy`
-- (ad_id 120249477013670539) into club_invite_ad_offer_map so /i/[code],
-- /auth/signup, kingsClubAdOfferPayout, and the Daily Digest resolve its exact
-- offer_type without falling back to default inference.
INSERT INTO public.club_invite_ad_offer_map (ad_or_campaign_id, offer_type, label)
VALUES
  ('120249477013670539', 'chips25', 'New Leads Ad - Bankroll Ad 3 v10 - Copy')
ON CONFLICT (ad_or_campaign_id) DO UPDATE
SET offer_type = EXCLUDED.offer_type,
    label = EXCLUDED.label;
