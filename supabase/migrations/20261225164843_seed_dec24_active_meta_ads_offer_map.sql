-- Seed all 10 Dec 24 active Website Conversion Meta ad IDs into club_invite_ad_offer_map
-- so /i/[code], /auth/signup, and kingsClubAdOfferPayout resolve exact offer_type & ad_id.
-- Applied live to production Supabase (kuklfnapbkmacvwxktbh) on 2026-12-25.
INSERT INTO public.club_invite_ad_offer_map (ad_or_campaign_id, offer_type, label)
VALUES
  -- Campaign 120249467533780539: Smarter Poker Lead Form Test Dec 17 - Copy
  ('120249467533820539', 'chips25',  'New Leads Ad - Lightning Ad 1 v10'),
  ('120249467533810539', 'chips25',  'New Leads Ad - Lightning Ad 2 Hate Waiting v10'),
  ('120249467533790539', 'chips25',  'New Leads Ad - Bankroll Ad 3 v10'),
  ('120249467533840539', 'ticket35', 'New Leads Ad - Nightly 35K Trailer v6'),
  ('120249467533830539', 'ticket35', 'New Leads Ad - Nightly 35K Free Ticket 4C'),
  -- Campaign 120249467579170539: Smarter Poker Deposit Players Dec 21 - Copy
  ('120249467579190539', 'chips25',  'Deposit Players Lightning 1'),
  ('120249467579200539', 'chips25',  'Deposit Players Lightning 2'),
  ('120249467579230539', 'chips25',  'Deposit Players Mystery Bounty'),
  ('120249467579180539', 'ticket35', 'Deposit Players Nightly Trailer'),
  ('120249467579210539', 'ticket35', 'Deposit Players Nightly 35K New')
ON CONFLICT (ad_or_campaign_id) DO UPDATE
SET offer_type = EXCLUDED.offer_type,
    label = EXCLUDED.label;
