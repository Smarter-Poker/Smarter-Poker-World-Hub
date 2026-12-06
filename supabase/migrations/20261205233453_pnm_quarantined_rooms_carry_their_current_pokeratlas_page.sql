-- Two quarantined Illinois charity rooms carry their current PokerAtlas page;
-- one duplicate listing leaves (2026-12-05).
--
-- WHY: since 2026-12-02 the PokerAtlas live-games collector held two listed
-- rooms in its room identity quarantine (final_room_path_mismatch), because
-- PokerAtlas now redirects their slugs:
--   ccg-poker-burr-ridge     -> ccg-poker-willowbrook
--   windy-city-poker-mokena  -> windy-city-poker-country-club-hills
-- All four pages were fetched on 2026-12-05 (21:01 UTC); both old slugs
-- answer 301 to the new page.
--
-- Chicago Charitable Games. PokerAtlas ccg-poker-willowbrook names "Chicago
-- Charitable Games" (page title "CCG Poker"), 7800 Kingery Hwy, Willowbrook,
-- IL 60527, (630) 901-9797, at the Delta Marriott. The address did not change;
-- PokerAtlas renamed the slug. The directory listed this room twice at that
-- address: 2802 (stale slug, type charity, five weekly rows from the charity
-- scraper) and 3479 "CCG Poker" (already on ccg-poker-willowbrook, read by
-- the tournament daemon every day, 26 dated events, but city "Bridgeview").
-- 3479 stays, because it is the row the collectors already feed and the
-- tournament daemon does not read type charity; it takes the city, ZIP and
-- phone PokerAtlas states and the two games its schedule lists. 2802 is
-- retired into it.
--
-- Windy City Poker Championship (2803). The operator moves between host
-- sites. Its own newsletters (windycity.poker) place it at 19th Hole, Mokena
-- in August; Cherry Creek Plaza, 18416 Governors Hwy, Homewood from 2026-10-10
-- to 11-15; and Marcus Theatre, 4201 167th St, Country Club Hills, IL 60478
-- from 2026-11-21, including the 2026-12-05/06 events (newsletter of 12-02).
-- PokerAtlas windy-city-poker-country-club-hills states the same name,
-- 4201 W. 167th Street, Country Club Hills, IL 60478, "Located at Marcus
-- Theaters". The listing still said Homewood ("12 Location Cherry Creek Plaza
-- 18436 Governors Highway", a number the operator's site does not use), so
-- the slug, city, address, ZIP and coordinates move to the current site. The
-- phone and website stay: they are the operator's own.
--
-- No DDL. One transaction: it refuses to run unless all three rows are
-- exactly as probed, and unless the collectors' view ends as intended.

DO $$
DECLARE
  v_n integer;
  v_hits bigint;
  v_slugs_before integer;
  r record;
  v_dup_reason constant text := 'Retired duplicate of 3479 CCG Poker: the same room, Chicago Charitable Games at 7800 Kingery Hwy, Willowbrook, IL 60527. PokerAtlas redirects ccg-poker-burr-ridge to ccg-poker-willowbrook, which 3479 already carries. Verified 2026-12-05.';
  v_ccg_reason constant text := 'City, ZIP, phone and games from the room''s PokerAtlas page (Chicago Charitable Games, 7800 Kingery Hwy, Willowbrook, IL 60527, (630) 901-9797), fetched 2026-12-05; duplicate 2802 retired into this row.';
  v_wc_reason constant text := 'PokerAtlas redirects windy-city-poker-mokena to windy-city-poker-country-club-hills (4201 W. 167th Street, Country Club Hills, IL 60478, Marcus Theaters); the operator''s 2026-12-02 newsletter gives Marcus Theatre, 4201 167th St, Country Club Hills for its current events. Fetched 2026-12-05.';
BEGIN
  PERFORM 1 FROM public.poker_venues WHERE id IN (2802, 2803, 3479) ORDER BY id FOR UPDATE;

  SELECT count(*) INTO v_n
    FROM public.poker_venues
   WHERE is_active AND is_suppressed = false AND canonical_venue_id IS NULL AND state = 'IL'
     AND (   (id = 2802 AND name = 'Chicago Charitable Games' AND city = 'Willowbrook'
              AND address = '7800 Kingery Hwy' AND pokeratlas_slug = 'ccg-poker-burr-ridge')
          OR (id = 3479 AND name = 'CCG Poker' AND city = 'Bridgeview'
              AND address = '7800 Kingery Hwy' AND pokeratlas_slug = 'ccg-poker-willowbrook')
          OR (id = 2803 AND name = 'Windy City Poker Championship' AND city = 'Homewood'
              AND pokeratlas_slug = 'windy-city-poker-mokena'));
  IF v_n <> 3 THEN
    RAISE EXCEPTION 'pre-flight failed: expected rows 2802, 2803 and 3479 as probed on 2026-12-05, found % of 3', v_n;
  END IF;

  IF EXISTS (SELECT 1 FROM public.poker_venues
              WHERE id <> 2803
                AND (lower(btrim(pokeratlas_slug)) = 'windy-city-poker-country-club-hills'
                     OR concat_ws(' ', pokeratlas_url, poker_atlas_url, scrape_url, schedule_scrape_url)
                        ILIKE '%/poker-room/windy-city-poker-country-club-hills%')) THEN
    RAISE EXCEPTION 'pre-flight failed: another row already holds windy-city-poker-country-club-hills';
  END IF;

  IF EXISTS (SELECT 1 FROM public.venue_duplicate_retirement_log
              WHERE retired_venue_id IN (2802, 3479) OR canonical_venue_id IN (2802, 3479))
     OR EXISTS (SELECT 1 FROM public.poker_venues WHERE canonical_venue_id IN (2802, 2803, 3479)) THEN
    RAISE EXCEPTION 'pre-flight failed: 2802 or 3479 already has retirement history';
  END IF;

  -- Nothing but its own collected schedule may reference the row being retired.
  FOR r IN
    SELECT c.table_name, c.column_name
      FROM information_schema.columns c
      JOIN information_schema.tables tb USING (table_schema, table_name)
     WHERE c.table_schema = 'public' AND tb.table_type = 'BASE TABLE'
       AND (c.column_name ~ '(^|_)venue_id$' OR c.column_name IN ('poker_venue_id', 'room_id'))
       AND c.data_type IN ('integer', 'bigint', 'text')
       AND c.table_name NOT IN ('venue_location_integrity_state', 'venue_location_integrity_log',
                                'venue_directory_enrichment_log', 'venue_duplicate_retirement_log',
                                'poker_venues', 'venue_daily_tournaments')
  LOOP
    EXECUTE format('SELECT count(*) FROM public.%I WHERE %I::text = %L', r.table_name, r.column_name, '2802') INTO v_hits;
    IF v_hits <> 0 THEN
      RAISE EXCEPTION 'pre-flight failed: %.% references 2802 (% rows); decide repointing first',
        r.table_name, r.column_name, v_hits;
    END IF;
  END LOOP;

  SELECT count(*) INTO v_slugs_before FROM public.pnm_listed_room_pokeratlas_slugs;

  -- 1. Chicago Charitable Games: 2802 retires into 3479.
  INSERT INTO public.venue_duplicate_retirement_log
    (retired_venue_id, canonical_venue_id, actor_id, reason, before_record)
  SELECT v.id, 3479, NULL, v_dup_reason, to_jsonb(v) FROM public.poker_venues v WHERE v.id = 2802;

  INSERT INTO public.venue_directory_enrichment_log
    (venue_id, actor_id, reason, source_url, confidence, before_record, after_record)
  SELECT v.id, NULL, v_dup_reason, 'https://www.pokeratlas.com/poker-room/ccg-poker-willowbrook', 1,
         jsonb_build_object('canonical_venue_id', v.canonical_venue_id, 'is_active', v.is_active,
                            'is_suppressed', v.is_suppressed),
         jsonb_build_object('canonical_venue_id', 3479, 'is_active', false, 'is_suppressed', true)
    FROM public.poker_venues v WHERE v.id = 2802;

  INSERT INTO public.venue_directory_enrichment_log
    (venue_id, actor_id, reason, source_url, confidence, before_record, after_record)
  SELECT v.id, NULL, v_ccg_reason, 'https://www.pokeratlas.com/poker-room/ccg-poker-willowbrook', 1,
         jsonb_build_object('city', v.city, 'zip', v.zip, 'phone', v.phone, 'games_offered', v.games_offered,
                            'last_verified_at', v.last_verified_at),
         jsonb_build_object('city', 'Willowbrook', 'zip', '60527', 'phone', '(630) 901-9797',
                            'games_offered', jsonb_build_array('NLH', 'PLO'), 'last_verified_at', now())
    FROM public.poker_venues v WHERE v.id = 3479;

  UPDATE public.poker_venues
     SET canonical_venue_id = 3479, is_active = false, is_suppressed = true,
         retired_at = now(), retired_by = NULL, retired_reason = v_dup_reason,
         location_integrity_revision = clock_timestamp()
   WHERE id = 2802 AND canonical_venue_id IS NULL;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n <> 1 THEN
    RAISE EXCEPTION 'retired % rows, expected 1 (2802)', v_n;
  END IF;

  UPDATE public.poker_venues
     SET city = 'Willowbrook', zip = '60527', phone = '(630) 901-9797',
         games_offered = CASE WHEN coalesce(cardinality(games_offered), 0) = 0
                              THEN ARRAY['NLH', 'PLO']::text[] ELSE games_offered END,
         last_verified_at = now()
   WHERE id = 3479;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n <> 1 THEN
    RAISE EXCEPTION 'updated % rows, expected 1 (3479)', v_n;
  END IF;

  -- 2. Windy City Poker Championship: its current PokerAtlas page and host site.
  INSERT INTO public.venue_directory_enrichment_log
    (venue_id, actor_id, reason, source_url, confidence, before_record, after_record)
  SELECT v.id, NULL, v_wc_reason, 'https://www.pokeratlas.com/poker-room/windy-city-poker-country-club-hills', 1,
         jsonb_build_object('pokeratlas_slug', v.pokeratlas_slug, 'pokeratlas_url', v.pokeratlas_url,
                            'scrape_url', v.scrape_url, 'schedule_scrape_url', v.schedule_scrape_url,
                            'city', v.city, 'address', v.address, 'zip', v.zip,
                            'latitude', v.latitude, 'longitude', v.longitude, 'about', v.about,
                            'last_verified_at', v.last_verified_at),
         jsonb_build_object('pokeratlas_slug', 'windy-city-poker-country-club-hills',
                            'city', 'Country Club Hills', 'address', '4201 W. 167th Street', 'zip', '60478',
                            'latitude', 41.5860304, 'longitude', -87.7206708, 'last_verified_at', now())
    FROM public.poker_venues v WHERE v.id = 2803;

  UPDATE public.poker_venues
     SET pokeratlas_slug = 'windy-city-poker-country-club-hills',
         pokeratlas_url = 'https://www.pokeratlas.com/poker-room/windy-city-poker-country-club-hills',
         scrape_url = 'https://www.pokeratlas.com/poker-room/windy-city-poker-country-club-hills/tournaments',
         schedule_scrape_url = 'https://www.pokeratlas.com/poker-room/windy-city-poker-country-club-hills/tournaments',
         city = 'Country Club Hills', address = '4201 W. 167th Street', zip = '60478',
         latitude = 41.5860304, longitude = -87.7206708,
         about = replace(about, 'Cherry Creek Plaza venue.',
                         'Held at Marcus Theatre in Country Club Hills as of December 2026; the operator moves between host sites.'),
         last_verified_at = now()
   WHERE id = 2803;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n <> 1 THEN
    RAISE EXCEPTION 'updated % rows, expected 1 (2803)', v_n;
  END IF;

  -- 3. The result the collectors read.
  SELECT count(*) INTO v_n
    FROM public.pnm_listed_room_pokeratlas_slugs
   WHERE (venue_id = 3479 AND slug = 'ccg-poker-willowbrook')
      OR (venue_id = 2803 AND slug = 'windy-city-poker-country-club-hills');
  IF v_n <> 2 THEN
    RAISE EXCEPTION 'post-apply assertion failed: % of 2 rooms are listed under their current slug', v_n;
  END IF;
  IF EXISTS (SELECT 1 FROM public.pnm_listed_room_pokeratlas_slugs
              WHERE venue_id IN (2802, 2803, 3479)
                AND slug NOT IN ('ccg-poker-willowbrook', 'windy-city-poker-country-club-hills'))
     OR EXISTS (SELECT 1 FROM public.pnm_listed_room_pokeratlas_slugs
                 WHERE slug IN ('ccg-poker-burr-ridge', 'windy-city-poker-mokena')) THEN
    RAISE EXCEPTION 'post-apply assertion failed: a redirected slug is still listed';
  END IF;
  SELECT count(*) INTO v_n FROM public.pnm_listed_room_pokeratlas_slugs;
  IF v_n <> v_slugs_before - 1 THEN
    RAISE EXCEPTION 'post-apply assertion failed: the view went from % to % slugs, expected one fewer', v_slugs_before, v_n;
  END IF;
  IF EXISTS (SELECT 1 FROM public.venue_daily_tournaments WHERE venue_id = 2802 AND is_active) THEN
    RAISE EXCEPTION 'post-apply assertion failed: retired row 2802 still has active tournaments';
  END IF;
  SELECT count(*) INTO v_n FROM public.venue_daily_tournaments WHERE venue_id = 3479 AND is_active;
  IF v_n = 0 THEN
    RAISE EXCEPTION 'post-apply assertion failed: 3479 lost its collected schedule';
  END IF;
END $$;
