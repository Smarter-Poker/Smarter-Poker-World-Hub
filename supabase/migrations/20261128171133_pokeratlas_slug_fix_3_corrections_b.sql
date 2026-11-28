-- ═══════════════════════════════════════════════════════════════════════
-- 20261128170200_pokeratlas_slug_fix_3_corrections_b.sql
-- ═══════════════════════════════════════════════════════════════════════
-- Part of the PokerAtlas slug fix in six parts (20261128170000 .. 170500).
-- The full WHY, the rule, the 110-row classification and the lists are in
-- the header of 20261128170000_pokeratlas_slug_fix_1_staging.sql.
-- THIS PART: stores corrections 45-88 (rows 1956..3433) in the staging table. Each row: id, probed name, slug now, the room's own page slug, the catalog name saved under it (NULL: slug map only), the slug-map name.
-- DDL: no
-- ORDER: after 20261128170100; refuses to run out of order or twice.
-- ═══════════════════════════════════════════════════════════════════════

BEGIN;
SET LOCAL lock_timeout = '10s';
SET LOCAL statement_timeout = '60s';

DO $$
BEGIN
  IF to_regclass('public.venue_slug_fix_20261128') IS NULL OR to_regclass('public.venue_slug_fix_stub_20261128') IS NULL THEN
    RAISE EXCEPTION 'pre-flight failed: install 20261128170000 first';
  END IF;
  IF (SELECT count(*) FROM public.venue_slug_fix_20261128) <> 44 THEN
    RAISE EXCEPTION 'pre-flight failed: staging holds % corrections, expected 44; run the parts in order, once',
      (SELECT count(*) FROM public.venue_slug_fix_20261128);
  END IF;
END $$;

INSERT INTO public.venue_slug_fix_20261128 (venue_id, room_name, old_slug, new_slug, catalog_name, slug_map_name) VALUES
  (1956, 'Final Table Poker Club', 'final-table-poker-club-portland', 'final-table-portland', 'Final Table Poker Club', 'Final Table Poker Club'),
  (1957, 'Medford Social Club Poker Room', 'medford-social-club-poker-room-medford', 'medford-social', 'Medford Social Club Poker Room', 'Medford Social Club Poker Room'),
  (1964, 'The Brook Poker Room', 'the-brook-poker-room-seabrook', 'the-brook-seabrook', 'The Brook', 'The Brook'),
  (1969, 'Muskegon Poker Room', 'muskegon-poker-room-muskegon', 'muskegon-poker-room', NULL, 'Muskegon Poker Room'),
  (1972, 'Rosemack Poker Room', 'rosemack-poker-room-roseville', 'rosemack-roseville', 'Rosemack Poker Room', 'Rosemack Poker Room'),
  (1973, 'Roundtree Poker Room', 'roundtree-poker-room-ypsilanti', 'roundtree-ypsilanti', 'Roundtree Poker Room', 'Roundtree Poker Room'),
  (1975, 'The Saginaw Poker Room', 'the-saginaw-poker-room-saginaw', 'the-saginaw-poker-room', 'The Saginaw Poker Room', 'The Saginaw Poker Room'),
  (1976, 'Thompson Poker Room', 'thompson-poker-room-ypsilanti', 'thompson-ypsilanti', 'Thompson Poker Room', 'Thompson Poker Room'),
  (1980, 'Legends Poker Place of Metamora', 'legends-poker-place-of-metamora-las-vegas', 'legends-poker-place-metamora', NULL, 'Legends Poker Place of Metamora'),
  (1983, 'Canterbury Park Card Club', 'canterbury-park-card-club-shakopee', 'canterbury-park-shakopee', 'Canterbury Park', 'Canterbury Park'),
  (1988, 'Orleans Casino', 'orleans-casino-las-vegas', 'the-orleans-las-vegas', 'The Orleans Casino', 'The Orleans Casino'),
  (1994, 'Grand Sierra Resort', 'grand-sierra-resort-reno', 'grand-sierra-reno', 'Grand Sierra Resort Casino', 'Grand Sierra Resort Casino'),
  (2019, 'House of Kings Card Club', NULL, 'house-of-kings-card-club-el-paso', 'House of Kings Card Club', 'House of Kings Card Club'),
  (2027, 'Harrah''s Pompano Beach', 'harrahs-pompano-beach-pompano-beach', 'harrahs-pompano-pompano-beach', 'Harrah''s Pompano Beach', 'Harrah''s Pompano Beach'),
  (2032, 'Horseshoe Casino Tunica', 'horseshoe-casino-tunica-robinsonville', 'horseshoe-tunica-robinsonville', 'Horseshoe Casino Tunica', 'Horseshoe Casino Tunica'),
  (2033, 'Portland Meadows', 'portland-meadows-portland', 'portland-meadows', 'Portland Meadows', 'Portland Meadows'),
  (2036, 'Aria Casino', 'aria-casino-las-vegas', 'aria-las-vegas', 'Aria Casino', 'Aria Casino'),
  (2051, 'Grand Falls Casino Resort', 'grand-falls-casino-resort-larchwood', 'grand-falls-larchwood', 'Grand Falls Casino Resort', 'Grand Falls Casino Resort'),
  (2053, 'Riverside Casino', 'riverside-casino-riverside', 'riverside-casino', 'Riverside Casino', 'Riverside Casino'),
  (2059, 'Caesars New Orleans', 'caesars-new-orleans-new-orleans', 'caesars-new-orleans', 'Caesars New Orleans', 'Caesars New Orleans'),
  (2120, 'Hard Rock Hotel Casino Bristol', NULL, 'hard-rock-hotel-casino-bristol', 'Hard Rock Hotel & Casino Bristol', 'Hard Rock Hotel & Casino Bristol'),
  (2157, 'Boulder Station', NULL, 'boulder-station-las-vegas', 'Boulder Station', 'Boulder Station'),
  (2159, 'Santa Fe Station', NULL, 'santa-fe-station-las-vegas', 'Santa Fe Station', 'Santa Fe Station'),
  (2172, 'Silver Legacy', NULL, 'silver-legacy-reno', 'Silver Legacy Casino', 'Silver Legacy Casino'),
  (2186, 'Gardens Casino', 'gardens-casino-hawaiian-gardens', 'the-gardens-hawaiian-gardens', 'The Gardens Casino', 'The Gardens Casino'),
  (2215, 'Club One Casino', NULL, 'club-one-casino-fresno', 'Club One Casino', 'Club One Casino'),
  (2220, 'Red Hawk', NULL, 'red-hawk-casino-placerville', 'Red Hawk Casino', 'Red Hawk Casino'),
  (2225, 'Elk Valley Casino', NULL, 'elk-valley-casino-crescent-city', 'Paula Jo''s Poker Room at Elk Valley Casino', 'Paula Jo''s Poker Room at Elk Valley Casino'),
  (2235, 'Magic City Casino', NULL, 'magic-city-casino-miami', 'Magic City Casino', 'Magic City Casino'),
  (2263, 'Legends Poker Room', NULL, 'legends-poker-room-houston', NULL, 'Legends Poker Room'),
  (2270, 'Champions Poker', NULL, 'champions-club-houston', 'Champions Club', 'Champions Club'),
  (2276, 'Fort Worth Poker Club', NULL, 'poker-house-fort-worth-burleson', 'Poker House Fort Worth', 'Poker House Fort Worth'),
  (2284, 'Kickapoo Lucky Eagle', NULL, 'kickapoo-lucky-eagle-eagle-pass', 'Kickapoo Lucky Eagle Casino', 'Kickapoo Lucky Eagle Casino'),
  (2433, 'Lodge Card Club San Antonio', 'lodge-card-club-san-antonio-san-antonio', 'lodge-card-club-san-antonio', 'Lodge Card Club San Antonio', 'Lodge Card Club San Antonio'),
  (2461, 'Harrahs Cherokee Valley River', NULL, 'harrahs-cherokee-valley-river-murphy', 'Harrah''s Cherokee Valley River', 'Harrah''s Cherokee Valley River'),
  (2477, 'Wheeling Island', 'wheeling-island-wheeling', 'wheeling-island', 'Wheeling Island Casino', 'Wheeling Island Casino'),
  (2499, 'Bellagio Poker Room', 'bellagio-poker-room-las-vegas', 'bellagio-las-vegas', 'Bellagio Casino', 'Bellagio Casino'),
  (2505, 'The Bicycle Casino', 'the-bicycle-casino-bell-gardens', 'bicycle-casino-bell-gardens', 'Parkwest Bicycle Casino', 'Parkwest Bicycle Casino'),
  (3029, 'Gila River Casino', 'gila-river-casino-chandler', 'lone-butte-chandler', 'Gila River Casino - Lone Butte', 'Gila River Casino - Lone Butte'),
  (3102, 'Bally''s Black Hawk Casino', 'ballys-black-hawk-casino-black-hawk', 'ballys-black-hawk', 'Bally''s Black Hawk Casino', 'Bally''s Black Hawk Casino'),
  (3109, 'Grand Victoria Casino', 'grand-victoria-casino-elgin', 'grand-victoria-elgin', 'Grand Victoria Casino', 'Grand Victoria Casino'),
  (3123, 'Horseshoe Las Vegas', 'horseshoe-las-vegas-las-vegas', 'horseshoe-las-vegas', 'Horseshoe Las Vegas', 'Horseshoe Las Vegas'),
  (3348, 'The Venetian Resort', 'the-venetian-resort-las-vegas', 'venetian-las-vegas', 'Venetian Las Vegas', 'Venetian Las Vegas'),
  (3433, 'Hollywood Columbus', 'hollywood-columbus-columbus', 'hollywood-columbus', 'Hollywood Casino Columbus', 'Hollywood Casino Columbus');

DO $$
BEGIN
  IF (SELECT count(*) FROM public.venue_slug_fix_20261128) <> 88 THEN
    RAISE EXCEPTION 'post-apply assertion failed: staging holds % corrections, expected 88', (SELECT count(*) FROM public.venue_slug_fix_20261128);
  END IF;
END $$;

COMMIT;
