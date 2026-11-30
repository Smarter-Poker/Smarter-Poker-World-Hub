-- ═══════════════════════════════════════════════════════════════════════
-- pnm_verified_venue_addresses_and_rooms_without_poker
-- ═══════════════════════════════════════════════════════════════════════
-- TIER:        1 (catalog data only; no schema change)
-- AUTHOR:      Claude (Poker Near Me audit, 2026-11-29 evening, Central)
-- AFFECTS:     public.poker_venues (29 rows)
-- IRREVERSIBLE: no (old values are in 20261130040950 and this header)
--
-- WHY:
--   20261130040950 cleared other casinos' addresses, phones and pins from
--   25 venues. Each venue's real details were then looked up on
--   2026-11-29, from its own website first and otherwise from state
--   gaming-board reports, licence records, Wikipedia, OpenStreetMap and
--   at least two agreeing directories (evidence kept in the audit note
--   .agent/audits/2026-11-29-pnm-collectors-and-venue-websites.md).
--   A value is written only where a source stated it; a value only one
--   unconfirmed listing gave (Sarasota's phone) stays empty.
--
--   The same lookup found rooms that no longer run live poker:
--     2303 Harrah's Philadelphia: Pennsylvania Gaming Control Board
--          FY2025-26 table-games reports show 0 poker tables every month
--          from July 2025 to April 2026.
--     2329 Four Winds New Buffalo, 2470 Seneca Allegany, 2481 Deadwood
--          Mountain Grand, 2165 Arizona Charlie's Boulder, 2178 Bally's
--          Lake Tahoe, 2489 Gray Wolf Peak, 2317 Par-A-Dice: the official
--          casino/table-games pages list no live poker room (Par-A-Dice's
--          own June 2025 fact sheet lists 18 table games and no poker).
--     2241 Ocala Gainesville Poker & Jai-Alai: closed permanently on
--          2023-10-28; its domain is for sale.
--   They are retired with the existing convention, but only where no
--   collector has read a tournament for the venue in the last 60 days:
--   a live schedule would contradict the finding, and such a venue stays.
--
--   Also: PokerAtlas's page for 1967 "G's Charity Poker" (Shelby Township)
--   now redirects to 2971 "Mr. B's Poker Room", same address and phone
--   (48550 Van Dyke Ave, Utica; read live 2026-11-29): the room was
--   renamed, so 1967 is merged into 2971. 2942 and 3081 carried the
--   impossible phone (890) 730-0127 (890 is not an assigned US area code;
--   the same digits sat on clubs in Texas and Montana).
--
--   Renames/moves confirmed by the venue itself: Medford Social Club
--   (site now medford.poker, 322 E Main St), Texas Card House Austin
--   (moved to 13530 US-183 Ste 100), The Lodge (Round Rock, not Austin),
--   Sarasota Kennel Club (poker room now at 4404 Bee Ridge Rd Unit 26 per
--   its 2026-27 Florida cardroom licence; its old domain now points to an
--   unrelated site, so the website is cleared).
-- ═══════════════════════════════════════════════════════════════════════

BEGIN;

-- 1. Verified addresses, phones, ZIPs and pins (each guarded: only rows the
--    previous migration cleared, or whose current value is the known wrong one)
UPDATE public.poker_venues SET address = '322 E Main St', zip = '97501', phone = '(541) 944-9694',
       latitude = 42.3270128, longitude = -122.8706845, website = 'https://www.medford.poker'
 WHERE id = 1957 AND address IS NULL;
UPDATE public.poker_venues SET address = '1020 Green Acres Rd #13', zip = '97408', phone = '(541) 485-0090',
       latitude = 44.09205, longitude = -123.09686
 WHERE id = 1962 AND address IS NULL;
UPDATE public.poker_venues SET address = '3317 E Bristol Rd', zip = '48529', phone = '(810) 742-1020',
       latitude = 42.9757627, longitude = -83.6419668
 WHERE id = 1965 AND address IS NULL;
UPDATE public.poker_venues SET address = '3546 S Lapeer Rd', zip = '48455', phone = '(810) 678-3801',
       latitude = 42.954601, longitude = -83.314984
 WHERE id = 1980 AND address IS NULL;
UPDATE public.poker_venues SET address = '18 US Highway 50', zip = '89449', phone = '(775) 588-2411',
       latitude = 38.9603, longitude = -119.9424
 WHERE id = 2057 AND address IS NULL AND city = 'Stateline';
UPDATE public.poker_venues SET address = '210 Racetrack Rd', zip = '15301', phone = '(724) 503-1200',
       latitude = 40.21622, longitude = -80.20184
 WHERE id = 2307 AND address IS NULL;
UPDATE public.poker_venues SET address = '30 Rainbow Rd NE', zip = '87113', phone = '(505) 796-7744',
       latitude = 35.2070763, longitude = -106.5669702
 WHERE id = 2472 AND address IS NULL;
UPDATE public.poker_venues SET address = '288 Golf Course Drive West', zip = '94928', phone = '(707) 588-7100',
       latitude = 38.3607529, longitude = -122.7233433
 WHERE id = 1823 AND address IS NULL;
UPDATE public.poker_venues SET address = '4404 Bee Ridge Rd Unit 26', zip = '34233', website = NULL,
       latitude = 27.2986504, longitude = -82.4807425
 WHERE id = 2256 AND address IS NULL;
UPDATE public.poker_venues SET address = '1600 Avenue D', zip = '59102', phone = '(406) 252-6220',
       latitude = 45.7868732, longitude = -108.5565545
 WHERE id = 1942 AND address IS NULL;
UPDATE public.poker_venues SET address = '1401 S Interstate 35 #130', city = 'Round Rock', zip = '78664',
       latitude = 30.4960987, longitude = -97.6778666, website = 'https://thelodgepokerclub.com'
 WHERE id = 1828 AND address IS NULL;
UPDATE public.poker_venues SET address = '13530 US-183 Ste 100', zip = '78750',
       latitude = 30.44770927472302, longitude = -97.79409842443074
 WHERE id = 1829 AND address IS NULL AND city = 'Austin';
UPDATE public.poker_venues SET zip = '45056' WHERE id = 1982 AND state = 'OH' AND zip IS NULL;
-- Canonical rows of the two merged duplicates
UPDATE public.poker_venues SET phone = '(775) 825-4700', zip = '89502'
 WHERE id = 3411 AND phone IS NULL;
UPDATE public.poker_venues SET address = '1 Greyhound Dr', city = 'Cross Lanes', zip = '25313'
 WHERE id = 3048 AND address = '1 Greyhound Drive' AND city = 'Nitro';
-- The Venetian had no phone or website at all
UPDATE public.poker_venues SET phone = '(702) 414-1000', website = 'https://www.venetianlasvegas.com', zip = '89109'
 WHERE id = 3348 AND phone IS NULL AND website IS NULL;

UPDATE public.poker_venues SET phone = NULL WHERE id IN (2942, 3081) AND phone = '(890) 730-0127';
UPDATE public.poker_venues SET is_active = false, is_suppressed = true, canonical_venue_id = 2971, retired_at = now(),
       retired_reason = 'Renamed: PokerAtlas''s G''s Charity Poker page now redirects to Mr. B''s Poker Room (2971), same address and phone. Verified 2026-11-29.'
 WHERE id = 1967 AND is_active AND canonical_venue_id IS NULL;

-- 2. Rooms without live poker, and one closed room
UPDATE public.poker_venues v SET is_active = false, is_suppressed = true, retired_at = now(),
       retired_reason = r.reason
  FROM (VALUES
    (2303, 'No live poker: Pennsylvania Gaming Control Board FY2025-26 reports show 0 poker tables every month July 2025 - April 2026. Verified 2026-11-29.'),
    (2329, 'No live poker: the official site has no New Buffalo poker page (poker is at Four Winds South Bend only). Verified 2026-11-29.'),
    (2470, 'No live poker: the official table-games page lists only house-banked poker variants, no poker room. Verified 2026-11-29.'),
    (2481, 'No live poker: the official casino page lists blackjack and house-banked poker variants only. Verified 2026-11-29.'),
    (2165, 'No live poker: the official Boulder site lists no poker room. Verified 2026-11-29.'),
    (2178, 'No live poker: the official casino page lists slots and table games only, no poker room. Verified 2026-11-29.'),
    (2489, 'No live poker: the official site has no poker content; listed as a gaming-machine casino. Verified 2026-11-29.'),
    (2317, 'No live poker: Boyd Gaming''s June 2025 Par-A-Dice fact sheet lists 18 table games and no poker room. Verified 2026-11-29.'),
    (2241, 'Closed: Ocala Gainesville Poker & Jai-Alai closed permanently on 2023-10-28 (local press); its domain is for sale. Verified 2026-11-29.')
  ) AS r(id, reason)
 WHERE v.id = r.id AND v.is_active AND v.canonical_venue_id IS NULL
   AND NOT EXISTS (SELECT 1 FROM public.venue_daily_tournaments t
                    WHERE t.venue_id = v.id AND t.last_scraped > now() - interval '60 days');

-- Verify (aborts the whole change otherwise)
DO $$
DECLARE missing int; shared int;
BEGIN
  SELECT count(*) INTO missing FROM public.poker_venues
   WHERE id IN (1957,1962,1965,1980,2057,2307,2472,1823,2256,1942,1828,1829)
     AND (address IS NULL OR zip IS NULL OR latitude IS NULL);
  IF missing <> 0 THEN RAISE EXCEPTION '% venues still lack a verified address', missing; END IF;

  -- The borrowed-contact pattern must be gone: one address AND phone on
  -- venues in different cities, or one address or phone on 3+ cities.
  -- (Some genuine pairs exist: Horseshoe Hammond and Hollywood St. Louis
  -- are both at 777 Casino Center Drive; bestbet shares one phone.)
  WITH l AS (SELECT id, lower(city) c, regexp_replace(lower(coalesce(address, '')), '[^a-z0-9]', '', 'g') a,
                    regexp_replace(coalesce(phone, ''), '[^0-9]', '', 'g') p
               FROM public.poker_venues
              WHERE is_active AND coalesce(is_suppressed, false) = false AND canonical_venue_id IS NULL)
  SELECT (SELECT count(*) FROM (SELECT a, p FROM l WHERE length(a) > 5 AND length(p) >= 10 GROUP BY a, p HAVING count(DISTINCT c) > 1) x)
       + (SELECT count(*) FROM (SELECT a FROM l WHERE length(a) > 5 GROUP BY a HAVING count(DISTINCT c) > 2) y)
       + (SELECT count(*) FROM (SELECT p FROM l WHERE length(p) >= 10 GROUP BY p HAVING count(DISTINCT c) > 2) z)
    INTO shared;
  IF shared <> 0 THEN RAISE EXCEPTION '% borrowed address/phone groups remain', shared; END IF;
END $$;
COMMIT;
