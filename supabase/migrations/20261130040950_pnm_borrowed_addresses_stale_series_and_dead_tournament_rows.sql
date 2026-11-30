-- ═══════════════════════════════════════════════════════════════════════
-- pnm_borrowed_addresses_stale_series_and_dead_tournament_rows
-- ═══════════════════════════════════════════════════════════════════════
-- TIER:        1 (catalog data only; no schema change)
-- AUTHOR:      Claude (Poker Near Me audit, 2026-11-29 evening, Central)
-- AFFECTS:     public.poker_venues (24 rows), public.poker_series (1308,
--              977, 1355), public.poker_events (series 1308),
--              public.venue_daily_tournaments (retired, emptied, renamed,
--              cross-source duplicate and past-dated rows)
-- IRREVERSIBLE: no (rollback notes at the end)
--
-- WHY (each item was read from the database and, where stated, from the
-- live source on 2026-11-29 between 21:30 and 22:30 Central):
--
--  1. Borrowed contact details. 14 venues in nine states carried
--     "3000 S. Las Vegas Blvd." / (702) 676-7680 (Resorts World Las Vegas),
--     four carried The Venetian's "3355 Las Vegas Blvd. South" /
--     (702) 414-7657, Bally's Lake Tahoe carried "3000 Paradise Road" /
--     (702) 732-5223 with a Las Vegas pin, and Shooters (Billings) and
--     Gray Wolf Peak (Missoula) share one address, phone and a pin in
--     neither city. Lodge Poker Club carried the placeholder "123 Test St".
--     Texas Card House Austin carried page-menu text as address and city
--     ("7 PokerAtlas Promos Tournaments Texas Card", "House Dallas Dallas")
--     and was retyped "charity" by the charity collector. A wrong address
--     or phone sends a player to the wrong building, so each value is
--     cleared here (guarded by its exact wrong value). Verified real
--     values are written by the follow-up migration; until then the venue
--     shows no address rather than another casino's.
--     Pins placed on the Las Vegas Strip for venues elsewhere (Caesars
--     Republic Lake Tahoe, Graton in Rohnert Park, Bally's Lake Tahoe) and
--     the shared Montana pin are cleared too; Caesars Republic and Bally's
--     Lake Tahoe get their real city, Stateline (both are on US-50 in
--     Stateline, NV), in place of "Las Vegas".
--  2. 1982 Ace High Poker Club: address 35 W High Street, phone (513) and
--     pin 39.51,-84.74 are Oxford, OHIO; it was filed under Michigan.
--  3. Duplicate rooms. 1992 "Atlantis Casino Resort" is Reno's Atlantis
--     with a Las Vegas address and pin; 3411 "Atlantis Casino, Reno" is
--     the same property with its real address and live schedule. 2478
--     "Mardi Gras Casino" (no schedule source since 2026-09-07) is the same
--     property as 3048 "Mardi Gras Casino West Virginia" (live schedule).
--     Neither retired row has followers, a claim, Commander or an active
--     tournament. They are retired with canonical_venue_id (the venue
--     page already redirects a retired row to its canonical), and their
--     property photos move to the canonical rows, which had none.
--  4. 1308 "DeepStack Extravaganza IV" (series_uid ...-2017) is the
--     2017 edition. Read live: its PokerAtlas description says
--     "October 30 - November 26, 2017"; its 62 events are that schedule
--     re-dated into 2026. The real run is 1325. Suppressed, events stale,
--     exactly as 1309 was in 20261130001905.
--  5. 977 "RGPS Dream Factory Festival" is a hand-researched row with no
--     events for the same festival PokerAtlas publishes as 1355 (Thunder
--     Valley, live header "Nov 23 - Dec 2, 2026", events running tonight).
--     977 is suppressed and its RGPS tour tag moves to 1355, the rule used
--     for 1021/1349. 1355's end date is set to the header's Dec 2.
--  6. Tournament rows that should not be live:
--     a. 1973 Roundtree was retired 2026-11-29 (host bar closed); 11 rows
--        were written 31 seconds after the retirement and are still live.
--     b. 1969 Muskegon and 2973 Owosso: their PokerAtlas tournament pages,
--        read live 2026-11-29 ~22:20 Central, confirm no tournaments with
--        a matching room identity; 20 rows from 2026-11-25 are still live.
--     c. 2967 Island Resort & Casino: after its rename on 2026-11-29 the
--        collector wrote a second full copy of the schedule under the new
--        name (its upsert key includes venue_name). The 16 old-name rows
--        that have an identical new-name row are retired.
--     d. 2884 Players Casino: the venue-website collector wrote the same
--        events PokerAtlas already supplies; the 4 website rows that
--        duplicate a scraped_verified PokerAtlas row are retired.
--     e. Dated rows whose date has passed in the venue's own time zone
--        (108 rows dated 2026-11-28 at the time of writing).
-- ═══════════════════════════════════════════════════════════════════════

BEGIN;

-- 1. Borrowed contact details
UPDATE public.poker_venues SET address = NULL, phone = NULL
 WHERE id IN (1957,1962,1965,1980,2303,2307,2317,2329,2470,2472,2478,2481,1992,2057)
   AND address = '3000 S. Las Vegas Blvd.' AND phone = '(702) 676-7680';
UPDATE public.poker_venues SET address = NULL, phone = NULL
 WHERE id IN (1823,2165,2241,2256)
   AND address = '3355 Las Vegas Blvd. South' AND phone = '(702) 414-7657';
UPDATE public.poker_venues SET address = NULL, phone = NULL, latitude = NULL, longitude = NULL, lat = NULL, lng = NULL
 WHERE id = 2178 AND address = '3000 Paradise Road' AND phone = '(702) 732-5223';
UPDATE public.poker_venues SET address = NULL, phone = NULL, latitude = NULL, longitude = NULL, lat = NULL, lng = NULL
 WHERE id IN (1942,2489) AND address = '45 Front St.' AND phone = '(406) 270-4525';
UPDATE public.poker_venues SET latitude = NULL, longitude = NULL, lat = NULL, lng = NULL, city = 'Stateline'
 WHERE id = 2057 AND city = 'Las Vegas' AND round(latitude::numeric,3) = 36.135;
UPDATE public.poker_venues SET latitude = NULL, longitude = NULL, lat = NULL, lng = NULL
 WHERE id = 1823 AND round(latitude::numeric,3) = 36.124 AND round(longitude::numeric,3) = -115.168;
UPDATE public.poker_venues SET address = NULL WHERE id = 1828 AND address = '123 Test St';
UPDATE public.poker_venues SET address = NULL, city = 'Austin', venue_type = 'poker_club'
 WHERE id = 1829 AND address = '7 PokerAtlas Promos Tournaments Texas Card' AND city = 'House Dallas Dallas';

-- 2. Wrong state
UPDATE public.poker_venues SET state = 'OH' WHERE id = 1982 AND state = 'MI' AND city = 'Oxford';

-- 3. Duplicate rooms: photos to the canonical row, then retire
UPDATE public.poker_venues c SET
       logo_url = coalesce(nullif(c.logo_url, ''), d.logo_url),
       profile_photo_url = coalesce(nullif(c.profile_photo_url, ''), d.profile_photo_url)
  FROM public.poker_venues d
 WHERE (c.id, d.id) IN ((3411, 1992), (3048, 2478));
UPDATE public.poker_venues SET is_active = false, is_suppressed = true, canonical_venue_id = 3411, retired_at = now(),
       retired_reason = 'Duplicate of 3411 Atlantis Casino, Reno: same property, carried a Las Vegas address and pin. Verified 2026-11-29.'
 WHERE id = 1992 AND is_active AND canonical_venue_id IS NULL;
UPDATE public.poker_venues SET is_active = false, is_suppressed = true, canonical_venue_id = 3048, retired_at = now(),
       retired_reason = 'Duplicate of 3048 Mardi Gras Casino West Virginia: same property and website; no schedule source since 2026-09-07. Verified 2026-11-29.'
 WHERE id = 2478 AND is_active AND canonical_venue_id IS NULL;

-- 4. 2017 edition of DeepStack Extravaganza IV
UPDATE public.poker_events SET data_quality = 'stale'
 WHERE series_uid = 'pa_deepstack-extravaganza-iv-venetian-las-vegas-2017'
   AND data_quality IN ('scraped_verified', 'scraped_inferred', 'manual_research');
UPDATE public.poker_series SET is_suppressed = true, updated_at = now()
 WHERE id = 1308 AND series_uid = 'pa_deepstack-extravaganza-iv-venetian-las-vegas-2017'
   AND coalesce(is_suppressed, false) = false;

-- 5. Dream Factory duplicate
UPDATE public.poker_series SET is_suppressed = true, updated_at = now()
 WHERE id = 977 AND series_uid IS NULL AND coalesce(is_suppressed, false) = false;
UPDATE public.poker_series SET tour = coalesce(tour, 'RGPS'), tour_code = coalesce(tour_code, 'RGPS'),
       end_date = '2026-12-02', updated_at = now()
 WHERE id = 1355 AND series_uid = 'pa_2027-rungood-dream-factory-thunder-valley-lincoln-2026'
   AND end_date = '2026-11-30';

-- 6a-b. Rows of any retired, suppressed or merged venue (1973 Roundtree today), and rows PokerAtlas confirms are gone
UPDATE public.venue_daily_tournaments t SET is_active = false
  FROM public.poker_venues v
 WHERE v.id = t.venue_id AND t.is_active
   AND ((NOT v.is_active OR v.is_suppressed OR v.canonical_venue_id IS NOT NULL)
        OR v.id IN (1969, 2973) AND v.scrape_status = 'no_tournaments' AND t.last_scraped < '2026-11-26');

-- 6c. Old-name copy of a renamed venue's schedule
UPDATE public.venue_daily_tournaments o SET is_active = false
 WHERE o.venue_id = 2967 AND o.venue_name = 'Island Casino' AND o.is_active
   AND EXISTS (SELECT 1 FROM public.venue_daily_tournaments n
                WHERE n.venue_id = 2967 AND n.venue_name = 'Island Resort & Casino' AND n.is_active
                  AND n.day_of_week IS NOT DISTINCT FROM o.day_of_week
                  AND n.event_date IS NOT DISTINCT FROM o.event_date
                  AND n.start_time IS NOT DISTINCT FROM o.start_time
                  AND n.buy_in IS NOT DISTINCT FROM o.buy_in
                  AND n.game_type IS NOT DISTINCT FROM o.game_type);

-- 6d. Website rows duplicating a PokerAtlas row
UPDATE public.venue_daily_tournaments w SET is_active = false
 WHERE w.venue_id = 2884 AND w.scrape_source = 'website' AND w.is_active
   AND EXISTS (SELECT 1 FROM public.venue_daily_tournaments p
                WHERE p.venue_id = w.venue_id AND p.is_active AND p.scrape_source = 'pokeratlas'
                  AND p.data_quality = 'scraped_verified'
                  AND coalesce(p.event_date::text, p.day_of_week) = coalesce(w.event_date::text, w.day_of_week)
                  AND regexp_replace(upper(p.start_time), '\s', '', 'g') = regexp_replace(upper(w.start_time), '\s', '', 'g')
                  AND regexp_replace(lower(p.tournament_name), '[^a-z0-9]', '', 'g') = regexp_replace(lower(w.tournament_name), '[^a-z0-9]', '', 'g'));

-- 6e. Past-dated rows, in each venue's own time zone (Pacific when unknown,
-- the latest US mainland zone, so nothing is retired before its day ends)
UPDATE public.venue_daily_tournaments t SET is_active = false
  FROM public.poker_venues v
 WHERE v.id = t.venue_id AND t.is_active AND t.event_date > '1970-01-01'
   AND t.event_date < (now() AT TIME ZONE coalesce(nullif(v.timezone, ''), 'America/Los_Angeles'))::date;

-- Verify (aborts the whole change otherwise)
DO $$
DECLARE bad int; ok int;
BEGIN
  SELECT count(*) INTO bad FROM public.poker_venues
   WHERE is_active AND (address IN ('3000 S. Las Vegas Blvd.', '3355 Las Vegas Blvd. South', '123 Test St', '45 Front St.', '3000 Paradise Road')
                        AND id <> 3348
                        OR city = 'House Dallas Dallas');
  IF bad <> 0 THEN RAISE EXCEPTION 'borrowed addresses remain on % active venues', bad; END IF;

  SELECT count(*) INTO bad FROM public.venue_daily_tournaments t JOIN public.poker_venues v ON v.id = t.venue_id
   WHERE t.is_active AND (NOT v.is_active OR v.is_suppressed OR v.canonical_venue_id IS NOT NULL OR v.id IN (1969, 2973) AND t.last_scraped < '2026-11-26');
  IF bad <> 0 THEN RAISE EXCEPTION '% live rows on retired or confirmed-empty venues', bad; END IF;

  SELECT count(*) INTO bad FROM public.poker_events
   WHERE series_uid = 'pa_deepstack-extravaganza-iv-venetian-las-vegas-2017'
     AND data_quality IN ('scraped_verified', 'scraped_inferred', 'manual_research');
  IF bad <> 0 THEN RAISE EXCEPTION '% servable 2017 events remain', bad; END IF;

  SELECT (SELECT count(*) FROM public.poker_series WHERE id IN (1308, 977) AND is_suppressed)
       + (SELECT count(*) FROM public.poker_series WHERE id = 1355 AND tour_code = 'RGPS' AND end_date = '2026-12-02')
       + (SELECT count(*) FROM public.poker_venues WHERE id = 1982 AND state = 'OH')
       + (SELECT count(*) FROM public.poker_venues WHERE id IN (1992, 2478) AND NOT is_active AND canonical_venue_id IS NOT NULL)
       + (SELECT count(*) FROM public.poker_venues WHERE id IN (3411, 3048) AND is_active AND nullif(profile_photo_url, '') IS NOT NULL)
    INTO ok;
  IF ok <> 8 THEN RAISE EXCEPTION 'only % of 8 row conditions hold', ok; END IF;
END $$;
COMMIT;

-- ROLLBACK (old values are in this header and in the audit note
-- .agent/audits/2026-11-29-pnm-collectors-and-venue-websites.md):
-- UPDATE public.poker_series SET is_suppressed = false WHERE id IN (1308, 977);
-- UPDATE public.poker_series SET tour = NULL, tour_code = NULL, end_date = '2026-11-30' WHERE id = 1355;
-- UPDATE public.poker_venues SET is_active = true, is_suppressed = false, canonical_venue_id = NULL, retired_at = NULL, retired_reason = NULL WHERE id IN (1992, 2478);
-- UPDATE public.poker_venues SET state = 'MI' WHERE id = 1982;
