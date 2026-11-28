-- ═══════════════════════════════════════════════════════════════════════
-- 20261128170421_pnm_missouri_room_coordinates.sql
-- ═══════════════════════════════════════════════════════════════════════
-- TIER:        2 (data correction on poker_venues; no DDL)
-- AUTHOR:      Claude (swarm worker PINS, 2026-11-28)
-- AFFECTS:     poker_venues (two UPDATEs), data_audit_log,
--              venue_location_integrity_state (through its trigger)
-- IRREVERSIBLE: no (rollback below)
-- INSTALLED:   2026-11-28 17:04 UTC (11:04 AM Central) through the Supabase MCP
--              apply_migration, recorded as schema_migrations version 20261128170421.
--              Dry run first in a transaction forced to roll back (both rows mappable
--              inside Missouri; nothing persisted). Readback: 3431 and 3499 carry the
--              coordinates below, location_status 'unverified', mappable true; 2
--              data_audit_log rows.
--
-- WHY:
--   20261128101052_pnm_missouri_listed_rooms.sql listed Missouri's two poker
--   rooms without coordinates ("none were verified"), so the Poker Near Me
--   map leaves both unpinned: venue_location_integrity_state reads
--   location_status 'missing', mappable false, for 3431 and 3499.
--
-- EVIDENCE (read 2026-11-28; two sources per room, agreeing within ~150 m):
--   Hollywood Casino St. Louis (3431), 777 Casino Center Drive, Maryland Heights
--     38.751926, -90.479323  the casino's encyclopedia record
--       (38°45'07"N 90°28'46"W), building point
--     38.752033, -90.480201  https://www.findlatitudeandlongitude.com/l/777+casino+center+drive+Maryland+heights+mo/569768/
--       (~80 m away)
--     The US Census geocoder interpolates the address along Casino Center
--     Drive (38.754744, -90.479931), ~300 m from the building; not used.
--   Ameristar Casino Resort Spa St. Charles (3499), 1 Ameristar Blvd., St. Charles
--     38.767794, -90.485955  US Census Bureau geocoder, exact address match
--       https://geocoding.geo.census.gov/geocoder/locations/onelineaddress?address=1+Ameristar+Blvd,+St+Charles,+MO+63301&benchmark=Public_AR_Current&format=json
--     38.767947, -90.484241  https://www.findlatitudeandlongitude.com/l/1+ameristar+blvd+st+charles+mo/569765/
--       (~150 m away). Wikipedia's minute-rounded 38.76667, -90.48750 is ~180 m away.
--
-- HOW:
--   1. Pre-flight: both rows are the listed Missouri rooms from #3310 with no
--      coordinates in either column pair.
--   2. Write latitude/longitude (the pair 557 of 563 listed rooms use; the
--      legacy lat/lng stay null, as for most rows). data_quality stays
--      'unverified': coordinates were checked by hand, not scraped.
--      trg_pnm_sync_venue_integrity_state reassesses the rows to
--      location_status 'unverified', mappable true, so the map pins them.
--   3. Audit rows in data_audit_log.
--   4. Post-apply: both rows mappable and inside Missouri's bounds.
-- ═══════════════════════════════════════════════════════════════════════

BEGIN;

DO $preflight$
BEGIN
  IF (SELECT count(*) FROM public.poker_venues
       WHERE id IN (3431, 3499) AND upper(btrim(state)) = 'MO'
         AND is_active AND is_suppressed = false
         AND latitude IS NULL AND longitude IS NULL AND lat IS NULL AND lng IS NULL
         AND slug IN ('hollywood-casino-st-louis', 'ameristar-casino-resort-spa-st-charles')) <> 2 THEN
    RAISE EXCEPTION 'pre-flight failed: 3431 and 3499 are not the listed Missouri rooms without coordinates';
  END IF;
END
$preflight$;

UPDATE public.poker_venues SET latitude = 38.751926, longitude = -90.479323 WHERE id = 3431;
UPDATE public.poker_venues SET latitude = 38.767794, longitude = -90.485955 WHERE id = 3499;

INSERT INTO public.data_audit_log (table_name, record_id, action, new_data, scrape_proof, agent_id)
SELECT 'poker_venues', id::text, 'UPDATE',
       jsonb_build_object('latitude', latitude, 'longitude', longitude,
                          'reason', 'Map coordinates for a room listed by 20261128101052 without them'),
       jsonb_build_object('source', 'hand_geocode', 'verified_by', 'hand', 'read_at', '2026-11-28',
                          'urls', CASE WHEN id = 3431
                            THEN jsonb_build_array('https://en.wikipedia.org/wiki/Hollywood_Casino_St._Louis',
                                                   'https://www.findlatitudeandlongitude.com/l/777+casino+center+drive+Maryland+heights+mo/569768/')
                            ELSE jsonb_build_array('https://geocoding.geo.census.gov/geocoder/locations/onelineaddress?address=1+Ameristar+Blvd,+St+Charles,+MO+63301&benchmark=Public_AR_Current&format=json',
                                                   'https://www.findlatitudeandlongitude.com/l/1+ameristar+blvd+st+charles+mo/569765/') END),
       'supabase/migrations/20261128170421_pnm_missouri_room_coordinates.sql'
  FROM public.poker_venues
 WHERE id IN (3431, 3499);

DO $postapply$
BEGIN
  IF (SELECT count(*) FROM public.venue_location_integrity_state
       WHERE venue_id IN (3431, 3499) AND mappable
         AND latitude BETWEEN 35.99 AND 40.62 AND longitude BETWEEN -95.78 AND -89.09) <> 2 THEN
    RAISE EXCEPTION 'post-apply failed: 3431 and 3499 are not both mappable inside Missouri';
  END IF;
END
$postapply$;

COMMIT;

-- ═══════════════════════════════════════════════════════════════════════
-- ROLLBACK (paste as a new _revert_ migration)
-- ═══════════════════════════════════════════════════════════════════════
-- BEGIN;
-- UPDATE public.poker_venues SET latitude = NULL, longitude = NULL WHERE id IN (3431, 3499);
-- COMMIT;
