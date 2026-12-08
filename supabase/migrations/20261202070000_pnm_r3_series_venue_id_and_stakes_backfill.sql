-- Poker Near Me Round 3 Wave 1 Data Truth Backfill:
-- 1. Deterministically link poker_series.venue_id against active listed US poker_venues
--    using exact normalized (venue_name, state), unique core-name (venue_name, state),
--    and exact pokeratlas_slug boundary matching inside series_uid.
-- 2. Backfill missing poker_venues.stakes_cash and games_offered from real observed
--    PokerAtlas live cash tables (last 30d, source = 'pokeratlas').

WITH listed AS (
  SELECT id, name, state, pokeratlas_slug,
         regexp_replace(lower(btrim(name)), '[^a-z0-9]+', '', 'g') AS norm_name,
         regexp_replace(
           regexp_replace(lower(btrim(name)), '\y(hotel|casino|resort|spa|poker|room|card|club|house|the|and|at|of)\y', '', 'g'),
           '[^a-z0-9]+', '', 'g'
         ) AS core_name
  FROM public.poker_venues
  WHERE is_active = true
    AND coalesce(is_suppressed, false) = false
    AND canonical_venue_id IS NULL
    AND venue_type NOT IN ('tour', 'series', 'home_game', 'charity_event')
),
unique_core AS (
  SELECT state, core_name, min(id) AS id
  FROM listed
  WHERE length(core_name) >= 4
  GROUP BY state, core_name
  HAVING count(*) = 1
),
unique_norm AS (
  SELECT state, norm_name, min(id) AS id
  FROM listed
  WHERE length(norm_name) >= 3
  GROUP BY state, norm_name
  HAVING count(*) = 1
),
resolved AS (
  SELECT s.id AS series_id,
         coalesce(
           (SELECT u.id FROM unique_norm u
            WHERE u.norm_name = regexp_replace(lower(btrim(coalesce(s.venue_name, ''))), '[^a-z0-9]+', '', 'g')
              AND upper(coalesce(u.state, '')) = upper(coalesce(s.state, ''))
            LIMIT 1),
           (SELECT c.id FROM unique_core c
            WHERE c.core_name = regexp_replace(
                    regexp_replace(lower(btrim(coalesce(s.venue_name, ''))), '\y(hotel|casino|resort|spa|poker|room|card|club|house|the|and|at|of)\y', '', 'g'),
                    '[^a-z0-9]+', '', 'g')
              AND upper(coalesce(c.state, '')) = upper(coalesce(s.state, ''))
            LIMIT 1),
           (SELECT l.id FROM listed l
            WHERE l.pokeratlas_slug IS NOT NULL
              AND length(l.pokeratlas_slug) >= 6
              AND s.series_uid IS NOT NULL
              AND (s.series_uid LIKE '%-' || l.pokeratlas_slug || '-%'
                   OR s.series_uid LIKE '%-' || l.pokeratlas_slug
                   OR s.series_uid LIKE '%_' || l.pokeratlas_slug || '-%')
            ORDER BY length(l.pokeratlas_slug) DESC
            LIMIT 1)
         ) AS matched_venue_id
  FROM public.poker_series s
  WHERE s.venue_id IS NULL
)
UPDATE public.poker_series ps
SET venue_id = r.matched_venue_id
FROM resolved r
WHERE ps.id = r.series_id
  AND r.matched_venue_id IS NOT NULL;

WITH obs_by_venue AS (
  SELECT pv.id AS venue_id,
         array_agg(DISTINCT btrim(vlt.game_name) ORDER BY btrim(vlt.game_name))
           FILTER (WHERE vlt.game_name IS NOT NULL AND btrim(vlt.game_name) <> '' AND length(btrim(vlt.game_name)) <= 40) AS observed_stakes
  FROM public.poker_venues pv
  JOIN public.venue_live_tables vlt
    ON vlt.source = 'pokeratlas'
   AND vlt.scrape_timestamp >= now() - interval '30 days'
   AND (
     (pv.pokeratlas_slug IS NOT NULL AND vlt.bravo_slug = pv.pokeratlas_slug)
     OR lower(btrim(vlt.venue_name)) = lower(btrim(pv.name))
   )
  WHERE pv.is_active = true
    AND coalesce(pv.is_suppressed, false) = false
    AND pv.canonical_venue_id IS NULL
    AND pv.venue_type NOT IN ('tour', 'series', 'home_game', 'charity_event')
    AND (pv.stakes_cash IS NULL OR array_length(pv.stakes_cash, 1) IS NULL)
  GROUP BY pv.id
)
UPDATE public.poker_venues pv
SET stakes_cash = o.observed_stakes[1:8]
FROM obs_by_venue o
WHERE pv.id = o.venue_id
  AND o.observed_stakes IS NOT NULL
  AND array_length(o.observed_stakes, 1) > 0;

WITH obs_games AS (
  SELECT pv.id AS venue_id,
         array_agg(DISTINCT
           CASE
             WHEN vlt.game_name ~* '(plo|omaha)' THEN 'PLO'
             WHEN vlt.game_name ~* '(mixed|horse|dealer|oe|big o|stud|razz)' THEN 'Mixed'
             WHEN vlt.game_name ~* '(limit)' AND vlt.game_name !~* '(no[\s-]?limit|nlh|nl)' THEN 'Limit HE'
             ELSE 'NLH'
           END
         ) AS derived_games
  FROM public.poker_venues pv
  JOIN public.venue_live_tables vlt
    ON vlt.source = 'pokeratlas'
   AND vlt.scrape_timestamp >= now() - interval '30 days'
   AND (
     (pv.pokeratlas_slug IS NOT NULL AND vlt.bravo_slug = pv.pokeratlas_slug)
     OR lower(btrim(vlt.venue_name)) = lower(btrim(pv.name))
   )
  WHERE pv.is_active = true
    AND coalesce(pv.is_suppressed, false) = false
    AND pv.canonical_venue_id IS NULL
    AND pv.venue_type NOT IN ('tour', 'series', 'home_game', 'charity_event')
    AND (pv.games_offered IS NULL OR array_length(pv.games_offered, 1) IS NULL)
  GROUP BY pv.id
)
UPDATE public.poker_venues pv
SET games_offered = g.derived_games
FROM obs_games g
WHERE pv.id = g.venue_id
  AND g.derived_games IS NOT NULL
  AND array_length(g.derived_games, 1) > 0;
