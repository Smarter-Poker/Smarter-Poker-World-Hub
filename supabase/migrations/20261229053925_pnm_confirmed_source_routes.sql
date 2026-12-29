-- TIER: 1
-- AUTHOR: Codex
-- AFFECTS: public.poker_venues (source aliases, one closure and one site with hours)
-- IRREVERSIBLE: no, review the original values in the predicates before restoring.
-- Compared each /poker-room/ destination with its street address. A source
-- may report closure. This is not evidence of an open room or a schedule.
-- Do not repoint the Illinois rotating hosts to a different physical venue.
DO $routes$
DECLARE
  r record;
  base constant text := 'https://www.pokeratlas.com/poker-room/';
BEGIN
  FOR r IN SELECT * FROM (VALUES
    (1876, 'NY', '888 Resorts World Drive', 'resorts-world-catski-monticello', 'resorts-catskills-monticello'),
    (1934, 'CA', '2801 Prospect Park Dr.', 'parkwest-casino-cordova-rancho-cordova', 'parkwest-rancho-cordova'),
    (1935, 'CA', '6010 Stockton Boulevard', 'parkwest-casino-lotus-sacramento', 'lotus-sacramento'),
    (2230, 'FL', '901 S Federal Hwy', 'gulfstream-park-hallandale-beach', 'gulfstream-park-hallandale'),
    (3122, 'WI', 'S3214 County Road BD', 'ho-chunk-gaming-wisconsin-dells-baraboo', 'ho-chunk-wisconsin-baraboo'),
    (3412, 'NV', '1100 Nugget Ave', 'nugget-sparks-sparks', 'ja-nugget-reno-sparks'),
    (3415, 'CA', '123 E Artesia Blvd, Compton, CA 90220', 'crystal-park-casino-compton', 'crystal-casino-compton'),
    (3452, 'FL', '4150 North State Road 7, Hollywood, FL 33021', 'seminole-classic-hollywood', 'seminole-hollywood')
  ) AS routes(id, state, address, previous, destination)
  LOOP
    IF EXISTS (SELECT 1 FROM public.pnm_listed_room_pokeratlas_slugs
               WHERE slug = r.destination AND venue_id <> r.id) THEN
      RAISE EXCEPTION 'Conflicting source for %', r.id;
    END IF;
    UPDATE public.poker_venues v
       SET pokeratlas_slug = r.destination,
           pokeratlas_url = base || r.destination,
           scrape_url = CASE WHEN scrape_url = base || r.previous || '/tournaments'
                             THEN base || r.destination || '/tournaments' ELSE scrape_url END,
           schedule_scrape_url = CASE WHEN schedule_scrape_url = base || r.previous || '/tournaments'
                                      THEN base || r.destination || '/tournaments' ELSE schedule_scrape_url END
     WHERE v.id = r.id AND v.state = r.state AND v.address = r.address
       AND country = 'US' AND is_active AND NOT is_suppressed AND NOT is_sandbox
       AND NOT is_claimed AND canonical_venue_id IS NULL AND retired_at IS NULL
       AND pokeratlas_slug = r.previous AND poker_atlas_url IS NULL
       AND (pokeratlas_url IS NULL OR pokeratlas_url = base || r.previous);
    IF NOT EXISTS (SELECT 1 FROM public.poker_venues WHERE id = r.id AND pokeratlas_slug = r.destination
                  AND pokeratlas_url = base || r.destination) THEN
      RAISE EXCEPTION 'Source inputs changed for %', r.id;
    END IF;
  END LOOP;
  -- Owner closure https://redstarcardroom.com/ (address and phone matched
  -- with the Red Star contact page). Retain history and foreign keys.
  UPDATE public.poker_venues SET is_active = false, is_suppressed = true,
    retired_at = now(), retired_reason = 'Owner reports permanent closure at https://redstarcardroom.com/ (reviewed 2026-12-29).'
  WHERE id = 2430 AND slug = 'red-star-social' AND state = 'TX'
    AND address = '9070 Research Blvd., Suite 105' AND phone = '(512) 953-8388'
    AND pokeratlas_slug = 'red-star-social-austin' AND is_active AND NOT is_suppressed
    AND NOT is_claimed AND NOT commander_enabled AND NOT is_sandbox
    AND canonical_venue_id IS NULL AND retired_at IS NULL
    AND NOT EXISTS (SELECT 1 FROM public.venue_daily_tournaments
                    WHERE venue_id = 2430 AND event_date >= current_date);
  IF NOT FOUND THEN RAISE EXCEPTION 'Recheck Red Star before retiring'; END IF;

  -- The replacement first-party page publishes the same contact information
  -- and an explicit seven-day schedule. Retire only the exact legacy defaults.
  UPDATE public.poker_venues SET website = 'https://rustlersclub.cardopz.com/',
    hours = 'Sun-Mon Closed, Tue-Sat 12pm-2am', hours_weekday = NULL, hours_weekend = NULL
  WHERE id = 2930 AND slug = 'rustlers-poker-club-san-antonio' AND state = 'TX'
    AND address = '6436 NW Loop 410' AND phone = '(210) 957-1550'
    AND website = 'https://rustlersclub.com/' AND hours IS NULL
    AND hours_weekday = '10:00am - 2:00am' AND hours_weekend = '10:00am - 4:00am'
    AND is_active AND NOT is_suppressed AND NOT is_claimed AND NOT commander_enabled
    AND NOT is_sandbox AND canonical_venue_id IS NULL AND retired_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'Recheck Rustlers before changing source'; END IF;
END
$routes$;
