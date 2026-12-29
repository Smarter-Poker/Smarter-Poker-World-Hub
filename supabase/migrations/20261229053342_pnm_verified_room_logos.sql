-- TIER: 1 (venue catalog only)
-- AUTHOR: Codex
-- AFFECTS: public.poker_venues, two currently verified public rooms
-- IRREVERSIBLE: no. Restore the previous values in the guards only after
-- checking for subsequent changes. The public venue slugs stay unchanged.
--
-- 2286: https://ace1socialclub.com/ links to the matching PokerAtlas room.
-- The address and phone agree on both sites. The current profile image is
-- Ace 1's own gold spade and wordmark, unlike the retired 2286.png mascot.
-- 3666: https://newsroom.caesars.com/Property-Fact-Sheets/Tropicana-Atlantic-City/
-- The property kit's current logo differs from the old series branding.
-- Source images are recorded in data/venue-logo-sources.json.
DO $marks$
DECLARE
  ace_logo constant text := 'https://kuklfnapbkmacvwxktbh.supabase.co/storage/v1/object/public/venue-logos/2286-351d5a96.png';
  tropicana_logo constant text := 'https://kuklfnapbkmacvwxktbh.supabase.co/storage/v1/object/public/venue-logos/3666-9c74a2c1.png';
BEGIN
  UPDATE public.poker_venues
     SET name = 'Ace 1 Social Club', website = 'https://ace1socialclub.com/',
         zip = '78413', pokeratlas_slug = 'ace-1-social-club-corpus-christi',
         logo_url = ace_logo
   WHERE id = 2286 AND slug = 'corpus-christi-poker' AND name = 'Corpus Christi Poker'
     AND venue_type = 'poker_club' AND country = 'US' AND state = 'TX' AND city = 'Corpus Christi'
     AND address = '5862 Everhart Road' AND phone = '(361) 299-0931'
     AND pokeratlas_url = 'https://www.pokeratlas.com/poker-room/ace-1-social-club-corpus-christi'
     AND profile_photo_url = 'https://pokeratlas-images-production.s3.amazonaws.com/venues/images/D4jmfSShC18JtMaogsIiaQ'
     AND website IS NULL AND zip IS NULL AND pokeratlas_slug IS NULL AND logo_url IS NULL
     AND is_active AND NOT is_suppressed AND NOT is_sandbox AND NOT is_claimed
     AND canonical_venue_id IS NULL AND retired_at IS NULL
     AND data_quality = 'scraped_verified' AND source IS NULL
     AND NOT EXISTS (
       SELECT 1 FROM public.pnm_listed_room_pokeratlas_slugs
        WHERE slug = 'ace-1-social-club-corpus-christi' AND venue_id <> 2286
     );

  UPDATE public.poker_venues
     SET logo_url = tropicana_logo
   WHERE id = 3666 AND slug = 'tropicana-casino-atlantic-city' AND name = 'Tropicana Casino'
     AND venue_type = 'casino' AND country = 'US' AND state = 'NJ' AND city = 'Atlantic City'
     AND address = '2831 Boardwalk' AND zip = '08401'
     AND website = 'https://www.caesars.com/tropicana-ac/casino'
     AND pokeratlas_slug = 'tropicana-atlantic-city' AND logo_url IS NULL
     AND is_active AND NOT is_suppressed AND NOT is_sandbox AND NOT is_claimed
     AND canonical_venue_id IS NULL AND retired_at IS NULL
     AND data_quality = 'scraped_verified' AND source = 'pokeratlas';

  IF NOT EXISTS (
    SELECT 1 FROM public.poker_venues
     WHERE id = 2286 AND name = 'Ace 1 Social Club' AND slug = 'corpus-christi-poker'
       AND website = 'https://ace1socialclub.com/' AND zip = '78413'
       AND pokeratlas_slug = 'ace-1-social-club-corpus-christi' AND logo_url = ace_logo
  ) OR NOT EXISTS (
    SELECT 1 FROM public.poker_venues
     WHERE id = 3666 AND name = 'Tropicana Casino' AND slug = 'tropicana-casino-atlantic-city'
       AND logo_url = tropicana_logo
  ) THEN
    RAISE EXCEPTION 'Verified room identity or mark changed for Ace 1 or Tropicana. Review before retrying.';
  END IF;
END
$marks$;
