-- ═══════════════════════════════════════════════════════════════════════
-- 20261128170100_pokeratlas_slug_fix_2_corrections_a.sql
-- ═══════════════════════════════════════════════════════════════════════
-- Part of the PokerAtlas slug fix in six parts (20261128170000 .. 170500).
-- The full WHY, the rule, the 110-row classification and the lists are in
-- the header of 20261128170000_pokeratlas_slug_fix_1_staging.sql.
-- THIS PART: stores corrections 1-44 (rows 1823..1955) in the staging table. Each row: id, probed name, slug now, the room's own page slug, the catalog name saved under it (NULL: slug map only), the slug-map name.
-- DDL: no
-- ORDER: after 20261128170000; refuses to run out of order or twice.
-- ═══════════════════════════════════════════════════════════════════════

BEGIN;
SET LOCAL lock_timeout = '10s';
SET LOCAL statement_timeout = '60s';

DO $$
BEGIN
  IF to_regclass('public.venue_slug_fix_20261128') IS NULL OR to_regclass('public.venue_slug_fix_stub_20261128') IS NULL THEN
    RAISE EXCEPTION 'pre-flight failed: install 20261128170000 first';
  END IF;
  IF (SELECT count(*) FROM public.venue_slug_fix_20261128) <> 0 THEN
    RAISE EXCEPTION 'pre-flight failed: staging holds % corrections, expected 0; run the parts in order, once',
      (SELECT count(*) FROM public.venue_slug_fix_20261128);
  END IF;
END $$;

INSERT INTO public.venue_slug_fix_20261128 (venue_id, room_name, old_slug, new_slug, catalog_name, slug_map_name) VALUES
  (1823, 'Graton Resort & Casino', 'graton-resort-and-casino-rohnert-park', 'graton-casino-rohnert-park', 'Graton Resort & Casino', 'Graton Resort & Casino'),
  (1824, 'Thunder Valley Casino', NULL, 'thunder-valley-lincoln', 'Thunder Valley Casino', 'Thunder Valley Casino'),
  (1826, 'Seminole Hard Rock Tampa', 'seminole-hard-rock-tampa-tampa', 'hard-rock-tampa', 'Seminole Hard Rock Tampa', 'Seminole Hard Rock Tampa'),
  (1827, 'bestbet Jacksonville', 'bestbet-jacksonville-jacksonville', 'bestbet-jacksonville', 'bestbet Jacksonville', 'bestbet Jacksonville'),
  (1828, 'Lodge Poker Club', NULL, 'lodge-card-club-austin-round-rock', 'Lodge Card Club Austin', 'Lodge Card Club Austin'),
  (1832, 'Borgata Hotel Casino', 'borgata-hotel-casino-atlantic-city', 'borgata-atlantic-city', 'Borgata Hotel Casino & Spa', 'Borgata Hotel Casino & Spa'),
  (1835, 'Foxwoods Resort Casino', 'foxwoods-resort-casino-mashantucket', 'foxwoods-mashantucket', 'Foxwoods Casino', 'Foxwoods Casino'),
  (1836, 'MGM National Harbor', 'mgm-national-harbor-oxon-hill', 'mgm-national-oxon-hill', 'MGM National Harbor', 'MGM National Harbor'),
  (1837, 'Live! Casino Maryland', NULL, 'maryland-live-hanover', 'Maryland Live! Casino at Arundel Mills', 'Maryland Live! Casino at Arundel Mills'),
  (1839, 'Turning Stone Resort', 'turning-stone-resort-verona', 'turning-stone-verona', 'Turning Stone Casino', 'Turning Stone Casino'),
  (1840, 'Choctaw Casino Resort', 'choctaw-casino-resort-durant', 'choctaw-durant', 'Choctaw Casino Durant', 'Choctaw Casino Durant'),
  (1842, 'WinStar World Casino', 'winstar-world-casino-thackerville', 'winstar-casino-thackerville', NULL, 'WinStar World Casino'),
  (1844, 'Horseshoe Hammond', 'horseshoe-hammond-hammond', 'horseshoe-hammond', 'Horseshoe Casino Hammond', 'Horseshoe Casino Hammond'),
  (1863, 'Chumash Casino Resort', 'chumash-casino-resort-santa-ynez', 'chumash-casino-santa-ynez', 'Chumash Casino', 'Chumash Casino'),
  (1865, 'Parkwest Casino Lodi', 'parkwest-casino-lodi-lodi', 'parkwest-lodi', 'Parkwest Casino Lodi', 'Parkwest Casino Lodi'),
  (1868, 'Rivers Casino Des Plaines', 'rivers-casino-des-plaines-des-plaines', 'rivers-casino-des-plaines', 'Rivers Casino Des Plaines', 'Rivers Casino Des Plaines'),
  (1870, 'MGM Springfield', 'mgm-springfield-springfield', 'mgm-springfield', 'MGM Springfield', 'MGM Springfield'),
  (1871, 'MGM Grand Detroit', 'mgm-grand-detroit-detroit', 'mgm-grand-detroit', 'MGM Grand Detroit', 'MGM Grand Detroit'),
  (1875, 'Gun Lake Casino', 'gun-lake-casino-wayland', 'gun-lake-wayland', 'Gun Lake Casino', 'Gun Lake Casino'),
  (1876, 'Resorts World Catskills', 'resorts-world-catskills-monticello', 'resorts-world-catski-monticello', 'Resorts World Catskills', 'Resorts World Catskills'),
  (1877, 'Rivers Casino Schenectady', 'rivers-casino-schenectady-schenectady', 'rivers-schenectady', 'Rivers Casino Schenectady', 'Rivers Casino Schenectady'),
  (1878, 'Harrah''s Cherokee', 'harrahs-cherokee-cherokee', 'harrahs-cherokee', 'Harrah''s Cherokee', 'Harrah''s Cherokee'),
  (1879, 'Hard Rock Cincinnati', 'hard-rock-cincinnati-cincinnati', 'hard-rock-cincinnati', 'Hard Rock Casino Cincinnati', 'Hard Rock Casino Cincinnati'),
  (1884, 'Chinook Winds Casino', 'chinook-winds-casino-lincoln-city', 'chinook-winds-lincoln-city', 'Chinook Winds Casino', 'Chinook Winds Casino'),
  (1887, 'Live! Casino Philadelphia', 'live-casino-philadelphia-philadelphia', 'live-casino-philadelphia', 'Live! Casino Philadelphia', 'Live! Casino Philadelphia'),
  (1889, 'Rivers Casino Pittsburgh', 'rivers-casino-pittsburgh-pittsburgh', 'rivers-casino-pittsburgh', 'Rivers Casino-Pittsburgh', 'Rivers Casino-Pittsburgh'),
  (1890, 'Mount Airy Casino', 'mount-airy-casino-mount-pocono', 'mount-airy-casino-mt-pocono', 'Mount Airy Casino', 'Mount Airy Casino'),
  (1896, 'Northern Quest Casino', 'northern-quest-casino-airway-heights', 'northern-quest-airway-heights', 'Northern Quest Casino', 'Northern Quest Casino'),
  (1909, 'KoJack''s Poker Club', 'kojacks-poker-club-midland', 'kojacks-midland', 'KoJack''s Poker Club', 'KoJack''s Poker Club'),
  (1919, 'Spades Poker House Baytown', 'spades-poker-house-baytown-baytown', 'spades-poker-house-baytown', 'Spades Poker House Baytown', 'Spades Poker House Baytown'),
  (1920, 'TCH Social Austin', 'tch-social-austin-austin', 'tch-social-austin', 'TCH Social Austin', 'TCH Social Austin'),
  (1923, 'Texas Card House Spring', 'texas-card-house-spring-spring', 'texas-card-house-spring', 'Texas Card House Spring', 'Texas Card House Spring'),
  (1937, 'Turlock Poker Room', 'turlock-poker-room-turlock', 'turlock-poker-room', 'Turlock Poker Room', 'Turlock Poker Room'),
  (1939, 'California Grand Casino', 'california-grand-casino-pacheco', 'california-grand-pacheco', 'California Grand Casino', 'California Grand Casino'),
  (1940, 'Livermore Casino', 'livermore-casino-livermore', 'livermore-casino', 'Livermore Casino', 'Livermore Casino'),
  (1941, 'Seat Open Poker Room', 'seat-open-poker-room-bozeman', 'seat-open-bozeman', 'Seat Open at The Cat''s Paw', 'Seat Open at The Cat''s Paw'),
  (1943, 'Derby Lane Poker Room', 'derby-lane-poker-room-st-petersburg', 'derby-lane-st-petersburg', 'Derby Lane Poker Room', 'Derby Lane Poker Room'),
  (1944, 'Oxford Downs Poker Room', 'oxford-downs-poker-room-summerfield', 'oxford-downs-summerfield', 'Oxford Downs Poker Room', 'Oxford Downs Poker Room'),
  (1945, 'Orange City Racing & Card Club', 'orange-city-racing-and-card-club-orange-city', 'orange-city', 'Orange City Racing & Card Club', 'Orange City Racing & Card Club'),
  (1947, 'Ebro Poker Room', 'ebro-poker-room-ebro', 'ebro-poker-room', 'Ebro Poker Room', 'Ebro Poker Room'),
  (1950, 'One-Eyed Jacks Poker', 'one-eyed-jacks-poker-sarasota', 'one-eyed-jacks-sarasota', 'One-Eyed Jacks', 'One-Eyed Jacks'),
  (1952, 'bestbet St. Augustine', 'bestbet-st-augustine-st-augustine', 'bestbet-st-augustine', 'bestbet St. Augustine', 'bestbet St. Augustine'),
  (1953, 'Palm Beach Kennel Club', 'palm-beach-kennel-club-west-palm-beach', 'palm-beach-kc-west-palm-beach', 'Palm Beach Kennel Club', 'Palm Beach Kennel Club'),
  (1955, 'Pensacola Greyhound', 'pensacola-greyhound-pensacola', 'pensacola-greyhound', 'Pensacola Greyhound Track', 'Pensacola Greyhound Track');

DO $$
BEGIN
  IF (SELECT count(*) FROM public.venue_slug_fix_20261128) <> 44 THEN
    RAISE EXCEPTION 'post-apply assertion failed: staging holds % corrections, expected 44', (SELECT count(*) FROM public.venue_slug_fix_20261128);
  END IF;
END $$;

COMMIT;
