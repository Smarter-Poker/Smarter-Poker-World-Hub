-- TIER: 1 (catalog data only)
-- AUTHOR: Codex
-- AFFECTS: public.poker_venues, venue 2905
-- IRREVERSIBLE: no. Previous coordinates and address are in the guard.
-- The club moved. Keep its ID, schedule and existing links.
-- Address and directions: https://amarillosocialclub.com/contact/
-- Pin: https://notillano.com/lugar/amarillo-social-club
DO $move$
BEGIN
  UPDATE public.poker_venues
     SET address = '1375 N Western St', zip = '79124',
         latitude = 35.22921, longitude = -101.88454
   WHERE id = 2905 AND name = 'Amarillo Social Club'
     AND city = 'Amarillo' AND state = 'TX'
     AND address = '1619 S Kentucky Street, Suite D1330' AND zip IS NULL
     AND latitude = 35.1964856 AND longitude = -101.8676262
     AND lat IS NULL AND lng IS NULL;

  IF NOT EXISTS (
    SELECT 1 FROM public.poker_venues
     WHERE id = 2905 AND name = 'Amarillo Social Club'
       AND city = 'Amarillo' AND state = 'TX'
       AND address = '1375 N Western St' AND zip = '79124'
       AND latitude = 35.22921 AND longitude = -101.88454
       AND (lat IS NULL OR lat = latitude) AND (lng IS NULL OR lng = longitude)
  ) THEN
    RAISE EXCEPTION 'Venue 2905 location changed or missing. Check the current address and pin.';
  END IF;
END
$move$;
