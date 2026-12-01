-- ═══════════════════════════════════════════════════════════════════════
-- 20261128170000_pokeratlas_slug_fix_1_staging.sql (part 1 of 6)
-- ═══════════════════════════════════════════════════════════════════════
-- TIER:        2
-- AUTHOR:      Claude (r5-pa-slug-mismatch)
-- AFFECTS:     poker_venues.pokeratlas_slug on 88 listed rows (listed in 20261128170100 and 20261128170200);
--              poker_venues rows 3375, 3399, 3438, 3406, 3439, 3377
--              (hidden duplicates, retired into their listed room);
--              poker_venues.games_offered on listed rows whose list is
--              empty and whose corrected slug has a catalog (2 from this
--              migration, plus any of 20261128080000's six still empty);
--              venue_duplicate_retirement_log (+6 rows);
--              venue_directory_enrichment_log (+6 retirement, +88 slug,
--              +1 per games fill)
-- IRREVERSIBLE: no (rollback at the bottom)
--
-- WHY:
--   On 2026-11-28 16:48 UTC (after 20261128164646 = 080000 and
--   20261128164731 = 080100 were installed), 110 listed rows
--   (is_active AND NOT is_suppressed AND canonical_venue_id IS NULL) had a
--   pokeratlas_slug that differs from the slug in their own pokeratlas_url
--   (pnm_pokeratlas_room_slug). 81 hold a made-up "<name>-<city>" slug that
--   names no PokerAtlas page (nothing at all is saved in venue_live_tables
--   under 'pa-' || any of them); 29 hold no slug. Everything that joins a
--   room to its PokerAtlas data by slug misses these rooms: the live/catalog
--   join in src/lib/poker-near-me/liveCashGameData.js, the catalog games
--   trigger from 20261128050500 ('pa-' || pokeratlas_slug), and the first
--   URL the tournament daemon tries.
--
--   A URL alone is not proof: row 1948's URL pointed at Westgate, another
--   room (retired by 080100). So a slug is corrected only when evidence
--   that does not come from poker_venues agrees.
--
-- THE RULE (applied to every one of the 110 rows by the probe):
--   Name match: the daemon's own room-identity rule
--   (scripts/tournament-schedule-daemon.py, _name_tokens and
--   pokeratlas_room_page_identity). Tokens are the row name lowercased,
--   non-alphanumerics to spaces, words of 3+ letters (or 2+ digit numbers),
--   minus the stop words the, and, casino, poker, room, club, card, house,
--   hotel, resort, at, in, of. A candidate name matches when it carries at
--   least 1 of 1 token, otherwise max(2, ceil(3n/4)) of the row's n tokens
--   (2 of 2, 3 of 3, 3 of 4, 4 of 5).
--   Evidence sources, both written by PokerAtlas, not by this directory:
--     (a) the PokerAtlas catalog saved under 'pa-' || url_slug
--         (venue_live_tables, source 'pokeratlas', observation_kind
--         'catalog'): its venue_name;
--     (b) data/pokeratlas-slug-map.json: the name PokerAtlas lists for
--         url_slug, counted only when the listing page it was found on is
--         not another state's page (one Dallas entry was scraped from a
--         Las Vegas page as "brian7677 favorited Texas Card House Dallas
--         about a minute ago" and is rejected by this).
--   A row is AUTO-FIXABLE when at least one source matches, no present
--   source fails to match, the current slug has no data of its own, and no
--   other unretired row holds url_slug.
--   It is a CONFLICT when the same holds but another unretired row holds
--   url_slug (the unique index uq_poker_venues_pokeratlas_slug_normalized_
--   canonical then refuses the fix).
--   Otherwise it is UNPROVABLE and is left exactly as it is.
--
-- RESULT (110 rows): 82 auto-fixable, 7 conflicts (6 resolved here, 1 also
--   unprovable), 22 unprovable.
--   * 82 auto-fixable: in the VALUES lists of 20261128170100 and 20261128170200. 78 have both sources
--     agreeing; 4 (1842 WinStar, 1969 Muskegon, 1980 Legends Metamora,
--     2263 Legends Houston) have no saved catalog yet and rest on the
--     slug map alone (catalog_name NULL there).
--   * 6 conflicts, resolved like 3435 FireKeepers in 080000. Each holder
--     is a hidden stub of the same room: same city and state, its name's
--     tokens are a subset of the listed row's, it holds exactly the slug
--     whose catalog names the room, it has no address, no coordinates, no
--     schedules, no retirement history, and nothing references it but its
--     own integrity-state and enrichment-log rows (all 98 venue-id columns
--     were read). It is already hidden (is_suppressed), never retired.
--       3375 Turning Stone    -> 1839 Turning Stone Resort  (turning-stone-verona)
--       3399 Canterbury Park  -> 1983 Canterbury Park Card Club (canterbury-park-shakopee)
--       3438 Horseshoe Tunica -> 2032 Horseshoe Casino Tunica (horseshoe-tunica-robinsonville)
--       3406 Aria             -> 2036 Aria Casino (aria-las-vegas)
--       3439 Bellagio         -> 2499 Bellagio Poker Room (bellagio-las-vegas)
--       3377 Grand Victoria   -> 3109 Grand Victoria Casino (grand-victoria-elgin)
--     Each stub is retired (kept, inactive, hidden, canonical_venue_id set,
--     its id redirects) so its listed room can take its own slug. That makes
--     88 slug corrections in all.
--   * 1993 Peppermill Resort Spa Casino (stub 3364 holds peppermill-reno)
--     is NOT resolved: "Peppermill Casino" carries 1 of its 2 tokens
--     (peppermill, spa), below the rule. Listed as unprovable.
--   * 22 unprovable, untouched:
--       catalog name below the rule: 1993 Peppermill Resort Spa Casino
--         ("Peppermill Casino"), 2274 Dallas Poker Room ("Shuffle 214"),
--         2281 SA Poker Club ("SA Card House"), 2439 Palace Poker Grand
--         Prairie ("Palace Poker"), 2489 Gray Wolf Peak Casino, Missoula
--         ("93 Casino & Liquor", Eureka), 3372 Sands Bethlehem ("Wind
--         Creek Bethlehem");
--       slug-map name below the rule or from another state's page: 1830
--         Texas Card House Dallas, 2286 Corpus Christi Poker ("Ace 1
--         Social Club");
--       no catalog and no slug-map entry: 1829, 1981, 2177, 2222, 2417,
--         2418, 2421, 2473, 2485, 2488, 2497, 3400, 3416, 3424.
--
-- HOW (high level):
--   * Pre-flight: 20261128050500's fn_pokeratlas_catalog_games, 080000 and
--     080100 are installed. The board is the one probed (110 mismatched
--     listed rows). Each of the 88 rows still has exactly the probed name,
--     slug and URL slug and is listed. Every catalog_name is still saved
--     under its new slug and no other name is; the 4 map-only rows still
--     have no catalog. Nothing is saved under any old slug. The only other
--     unretired holders of a new slug are the 6 stubs, still as probed and
--     still unreferenced (checked dynamically). Any drift aborts.
--   * Retire the 6 stubs, then set the 88 slugs, each with provenance.
--   * games_offered: 20261128050500's trigger fills an empty list only when
--     a catalog row is INSERTED, not when a slug changes, and its backfill
--     ran (20261128164501) before 080000 changed six slugs. So the empty
--     lists of the rows corrected here (exactly 2: 3348, 3433) and of
--     080000's six rows (those still empty at install) are filled now from
--     fn_pokeratlas_catalog_games, never overwriting a list, logged with the
--     same reason prefix as 050500's backfill so its rollback covers them.
--   * Nothing else changes: no name, address, coordinates or schedules.
--
-- ORDER: after 20261128164731 (080100). Not in the :50-:03 UTC break
--   window (CLAUDE.md section 1.2).
-- ═══════════════════════════════════════════════════════════════════════

--
-- SIX PARTS (the owner's client cancels a large migration's confirmation):
--   170000 staging tables + the 6 stub retirements    DDL: yes
--   170100 corrections 1-44 into staging                DDL: no
--   170200 corrections 45-88 into staging               DDL: no
--   170300 full pre-flight, retire the 6 stubs          DDL: no
--   170400 pre-flight again, 88 slugs, games, post      DDL: no
--   170500 assert done, drop the staging tables         DDL: yes
--   Each part checks the previous part's state and refuses to run out of
--   order or twice. 170300 and 170400 are separate transactions: if 170400
--   aborts, the six stubs stay retired (they were hidden already, nothing
--   is listed differently) and 170400 can run after a re-probe.
-- THIS PART: creates the staging tables (RLS on, no grants to anon or
--   authenticated) and stores the 6 stub retirements.
-- DDL: yes. Run outside :50-:03 UTC.
-- ═══════════════════════════════════════════════════════════════════════

BEGIN;
SET LOCAL lock_timeout = '10s';
SET LOCAL statement_timeout = '60s';

DO $$
BEGIN
  IF to_regprocedure('public.pnm_pokeratlas_room_slug(text)') IS NULL
     OR to_regclass('public.venue_directory_enrichment_log') IS NULL
     OR to_regclass('public.venue_duplicate_retirement_log') IS NULL THEN
    RAISE EXCEPTION 'pre-flight failed: a venue table or pnm_pokeratlas_room_slug(text) is missing';
  END IF;
  IF to_regprocedure('public.fn_pokeratlas_catalog_games(text)') IS NULL THEN
    RAISE EXCEPTION 'pre-flight failed: public.fn_pokeratlas_catalog_games(text) is missing; install 20261128050500 first';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.venue_directory_enrichment_log
                  WHERE venue_id = 3402 AND reason LIKE 'pokeratlas_slug corrected%20261128080000%') THEN
    RAISE EXCEPTION 'pre-flight failed: install 20261128080000 first';
  END IF;
  IF (SELECT count(*) FROM public.venue_directory_enrichment_log WHERE reason LIKE '%20261128080100%') <> 4 THEN
    RAISE EXCEPTION 'pre-flight failed: install 20261128080100 first';
  END IF;
  IF to_regclass('public.venue_slug_fix_20261128') IS NOT NULL OR to_regclass('public.venue_slug_fix_stub_20261128') IS NOT NULL THEN
    RAISE EXCEPTION 'pre-flight failed: 20261128170000 already ran (staging tables exist)';
  END IF;
  IF EXISTS (SELECT 1 FROM public.venue_directory_enrichment_log
              WHERE reason LIKE '%20261128170300%' OR reason LIKE '%20261128170400%') THEN
    RAISE EXCEPTION 'pre-flight failed: the slug fix already ran (its log rows exist)';
  END IF;
END $$;

CREATE TABLE public.venue_slug_fix_20261128 (
  venue_id integer PRIMARY KEY,
  room_name text NOT NULL,
  old_slug text,
  new_slug text NOT NULL UNIQUE,
  catalog_name text,
  slug_map_name text NOT NULL
);
CREATE TABLE public.venue_slug_fix_stub_20261128 (
  stub_id integer PRIMARY KEY,
  canonical_id integer NOT NULL UNIQUE,
  stub_name text NOT NULL,
  city text NOT NULL,
  state text NOT NULL,
  slug text NOT NULL UNIQUE,
  reason text NOT NULL
);
ALTER TABLE public.venue_slug_fix_20261128 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.venue_slug_fix_stub_20261128 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.venue_slug_fix_20261128, public.venue_slug_fix_stub_20261128 FROM PUBLIC;
DO $$
DECLARE
  r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE ALL ON TABLE public.venue_slug_fix_20261128, public.venue_slug_fix_stub_20261128 FROM %I', r);
    END IF;
  END LOOP;
END $$;
COMMENT ON TABLE public.venue_slug_fix_20261128 IS
  'Staging for the PokerAtlas slug fix 20261128170000..170500: the 88 corrections. Dropped by 20261128170500.';
COMMENT ON TABLE public.venue_slug_fix_stub_20261128 IS
  'Staging for the PokerAtlas slug fix 20261128170000..170500: the 6 hidden stubs retired. Dropped by 20261128170500.';

INSERT INTO public.venue_slug_fix_stub_20261128 VALUES
  (3375, 1839, 'Turning Stone', 'Verona', 'NY', 'turning-stone-verona',
   'Retired hidden duplicate of 1839 Turning Stone Resort (same city, same PokerAtlas page turning-stone-verona, no address, no schedules); it held 1839''s slug. Migration 20261128170300.'),
  (3399, 1983, 'Canterbury Park', 'Shakopee', 'MN', 'canterbury-park-shakopee',
   'Retired hidden duplicate of 1983 Canterbury Park Card Club (same city, same PokerAtlas page canterbury-park-shakopee, no address, no schedules); it held 1983''s slug. Migration 20261128170300.'),
  (3438, 2032, 'Horseshoe Tunica', 'Robinsonville', 'MS', 'horseshoe-tunica-robinsonville',
   'Retired hidden duplicate of 2032 Horseshoe Casino Tunica (same city, same PokerAtlas page horseshoe-tunica-robinsonville, no address, no schedules); it held 2032''s slug. Migration 20261128170300.'),
  (3406, 2036, 'Aria', 'Las Vegas', 'NV', 'aria-las-vegas',
   'Retired hidden duplicate of 2036 Aria Casino (same city, same PokerAtlas page aria-las-vegas, no address, no schedules); it held 2036''s slug. Migration 20261128170300.'),
  (3439, 2499, 'Bellagio', 'Las Vegas', 'NV', 'bellagio-las-vegas',
   'Retired hidden duplicate of 2499 Bellagio Poker Room (same city, same PokerAtlas page bellagio-las-vegas, no address, no schedules); it held 2499''s slug. Migration 20261128170300.'),
  (3377, 3109, 'Grand Victoria', 'Elgin', 'IL', 'grand-victoria-elgin',
   'Retired hidden duplicate of 3109 Grand Victoria Casino (same city, same PokerAtlas page grand-victoria-elgin, no address, no schedules); it held 3109''s slug. Migration 20261128170300.');

DO $$
BEGIN
  IF (SELECT count(*) FROM public.venue_slug_fix_stub_20261128) <> 6 OR (SELECT count(*) FROM public.venue_slug_fix_20261128) <> 0 THEN
    RAISE EXCEPTION 'post-apply assertion failed: staging holds % stubs and % corrections, expected 6 and 0',
      (SELECT count(*) FROM public.venue_slug_fix_stub_20261128), (SELECT count(*) FROM public.venue_slug_fix_20261128);
  END IF;
END $$;

COMMIT;

-- ROLLBACK: DROP TABLE IF EXISTS public.venue_slug_fix_20261128, public.venue_slug_fix_stub_20261128;
