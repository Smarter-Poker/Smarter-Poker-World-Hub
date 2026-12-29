-- TIER: 1 (venue directory only)
-- AUTHOR: Codex
-- AFFECTS: public.poker_venues, two public listings
-- IRREVERSIBLE: no. The previous values are guarded below.
-- The two Westland charity hosts share an organizer, but not an address.
-- Neither the other host's logo nor its address identifies the Ivory Room.
-- Address: https://www.micga.org/millionaire-party-finder
-- Hours: https://www.pokeratlas.com/poker-room/krazy-kopz-the-ivory-room-westland
-- Pin: https://untappd.com/v/the-ivory-room/458249/photos
-- Checked inside 33500 FORD RD, Westland 48185, SEMCOG parcel OBJECTID 539601
-- https://services1.arcgis.com/b6rkZNtCd6Mx2gvB/ArcGIS/rest/services/Parcels/FeatureServer/4
-- Rimrock's registration URL now returns 404. Its poker page lists game
-- start times, not operating hours. Neither listing changes trust level.
DO $directory$
BEGIN
  UPDATE public.poker_venues
     SET address = '33500 Ford Rd', zip = '48185',
         latitude = 42.3251228, longitude = -83.37117,
         hours = 'Mon-Wed 10am-2am, Thu-Sun Closed', hours_weekday = NULL
   WHERE id = 3091 AND name = 'Krazy Kopz @ The Ivory Room'
     AND slug = 'krazy-kopz-the-ivory-room' AND venue_type = 'casino'
     AND country = 'US' AND state = 'MI' AND city = 'Westland'
     AND address = '38250 Ford Road' AND zip IS NULL AND phone = '(734) 674-4807'
     AND latitude = 42.3238056 AND longitude = -83.4005321 AND lat IS NULL AND lng IS NULL
     AND timezone = 'America/Detroit' AND hours IS NULL AND hours_weekday = '24/7' AND hours_weekend IS NULL
     AND pokeratlas_slug = 'krazy-kopz-the-ivory-room-westland'
     AND schedule_scrape_url = 'https://www.pokeratlas.com/poker-room/krazy-kopz-the-ivory-room-westland/tournaments'
     AND data_quality = 'unverified' AND source IS NULL AND scrape_source = 'pokeratlas'
     AND is_active AND NOT is_suppressed AND NOT is_sandbox AND NOT is_claimed AND NOT commander_enabled
     AND canonical_venue_id IS NULL AND retired_at IS NULL;

  UPDATE public.poker_venues
     SET website = 'https://www.rimrocklodgemontana.com/poker'
   WHERE id = 3651 AND name = 'Rimrock Lodge Poker Room' AND venue_type = 'poker_club'
     AND slug = 'rimrock-lodge-poker-room-thompson-falls'
     AND country = 'US' AND state = 'MT' AND city = 'Thompson Falls'
     AND address = '6 Rimrock Lane' AND phone = '(406) 481-5365'
     AND website = 'https://www.rimrocklodgemontana.com/friday-night-live-poker-registration'
     AND data_quality = 'scraped_verified' AND source = 'pokeratlas'
     AND is_active AND NOT is_suppressed AND NOT is_sandbox AND NOT is_claimed AND NOT commander_enabled
     AND canonical_venue_id IS NULL AND retired_at IS NULL;

  IF NOT EXISTS (
    SELECT 1 FROM public.poker_venues
     WHERE id = 3091 AND name = 'Krazy Kopz @ The Ivory Room'
       AND address = '33500 Ford Rd' AND zip = '48185'
       AND latitude = 42.3251228 AND longitude = -83.37117
       AND (lat IS NULL OR lat = latitude) AND (lng IS NULL OR lng = longitude)
       AND hours = 'Mon-Wed 10am-2am, Thu-Sun Closed' AND hours_weekday IS NULL AND hours_weekend IS NULL
       AND pokeratlas_slug = 'krazy-kopz-the-ivory-room-westland'
       AND data_quality = 'unverified' AND source IS NULL
  ) OR NOT EXISTS (
    SELECT 1 FROM public.poker_venues
     WHERE id = 3651 AND name = 'Rimrock Lodge Poker Room'
       AND website = 'https://www.rimrocklodgemontana.com/poker'
  ) THEN
    RAISE EXCEPTION 'Ivory Room or Rimrock Lodge listing changed. Review sources before retrying.';
  END IF;
END
$directory$;
