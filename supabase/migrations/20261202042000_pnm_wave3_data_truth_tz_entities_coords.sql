-- Poker Near Me Wave 3 Data Truth Backfill:
-- 1. Decode raw HTML entities in poker_events.event_name and venue_daily_tournaments.tournament_name
-- 2. Normalize scheme-less active venue websites (e.g. Pop's Poker id=2815 'popspoker.com' -> 'https://popspoker.com')
-- 3. Backfill verified physical location metadata for Nugget Sparks (3412) and CCG Poker (3479)
-- 4. Backfill geographically exact IANA timezones for active US venues with NULL timezone

-- 1. Decode raw HTML entities in poker_events.event_name
UPDATE public.poker_events
SET event_name = btrim(regexp_replace(
  replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(
    event_name,
    '&nbsp;', ' '),
    '&#39;', ''''),
    '&#x27;', ''''),
    '&apos;', ''''),
    '&rsquo;', ''''),
    '&lsquo;', ''''),
    '&#8217;', ''''),
    '&quot;', '"'),
    '&ldquo;', '"'),
    '&rdquo;', '"'),
    '&ndash;', '–'),
    '&#8211;', '–'),
    '&#038;', '&'),
  '\s{2,}', ' ', 'g'))
WHERE event_name ~ '&(#\d+|#x[0-9a-fA-F]+|amp|apos|quot|nbsp|ndash|mdash|rsquo|lsquo|ldquo|rdquo);';

UPDATE public.poker_events
SET event_name = replace(replace(event_name, '&mdash;', '—'), '&amp;', '&')
WHERE event_name ~ '&(mdash|amp);';

-- 2. Decode raw HTML entities in venue_daily_tournaments.tournament_name
UPDATE public.venue_daily_tournaments
SET tournament_name = btrim(regexp_replace(
  replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(
    tournament_name,
    '&nbsp;', ' '),
    '&#39;', ''''),
    '&#x27;', ''''),
    '&apos;', ''''),
    '&rsquo;', ''''),
    '&quot;', '"'),
    '&ndash;', '–'),
    '&mdash;', '—'),
    '&#038;', '&'),
    '&amp;', '&'),
    '&lsquo;', ''''),
    '&#8217;', ''''),
  '\s{2,}', ' ', 'g'))
WHERE tournament_name ~ '&(#\d+|#x[0-9a-fA-F]+|amp|apos|quot|nbsp|ndash|mdash|rsquo|lsquo);';

-- 3. Normalize scheme-less active venue websites (e.g. Pop's Poker id=2815 'popspoker.com')
UPDATE public.poker_venues
SET website = 'https://' || btrim(website)
WHERE is_active = true
  AND website IS NOT NULL
  AND btrim(website) <> ''
  AND website !~* '^https?://'
  AND btrim(website) ~* '^[a-z0-9][a-z0-9.-]*\.[a-z]{2,}(/.*)?$';

-- 4. Backfill verified location metadata for Nugget Sparks (3412) and CCG Poker (3479)
UPDATE public.poker_venues
SET address = coalesce(nullif(btrim(address), ''), '1100 Nugget Ave'),
    latitude = coalesce(latitude, 39.53357),
    longitude = coalesce(longitude, -119.75861),
    website = coalesce(nullif(btrim(website), ''), 'https://www.nuggetcasinoresort.com/'),
    timezone = coalesce(nullif(btrim(timezone), ''), 'America/Los_Angeles')
WHERE id = 3412;

UPDATE public.poker_venues
SET address = coalesce(nullif(btrim(address), ''), '7800 Kingery Hwy'),
    latitude = coalesce(latitude, 41.747392),
    longitude = coalesce(longitude, -87.943629),
    timezone = coalesce(nullif(btrim(timezone), ''), 'America/Chicago')
WHERE id = 3479;

-- 5. Backfill geographically exact IANA timezones for active US venues with NULL timezone
UPDATE public.poker_venues
SET timezone = CASE
  WHEN state IN ('DE','MA','MD','ME','NH','NJ','OH','PA','RI','VA','WV') THEN 'America/New_York'
  WHEN state IN ('IL','LA','WI') THEN 'America/Chicago'
  WHEN state IN ('MT','NM') THEN 'America/Denver'
  WHEN state = 'FL' THEN CASE WHEN longitude IS NOT NULL AND longitude::numeric < -85.0 THEN 'America/Chicago' ELSE 'America/New_York' END
  WHEN state = 'IN' THEN CASE
    WHEN latitude IS NOT NULL AND longitude IS NOT NULL AND (
      (latitude::numeric > 40.7 AND longitude::numeric < -86.9)
      OR (latitude::numeric < 38.4 AND longitude::numeric < -86.8)
    ) THEN 'America/Chicago'
    ELSE 'America/Indiana/Indianapolis'
  END
  WHEN state = 'MI' THEN CASE WHEN latitude IS NOT NULL AND longitude IS NOT NULL AND latitude::numeric > 45.0 AND longitude::numeric < -87.2 THEN 'America/Chicago' ELSE 'America/Detroit' END
  WHEN state = 'ND' THEN CASE WHEN latitude IS NOT NULL AND longitude IS NOT NULL AND latitude::numeric < 47.2 AND longitude::numeric < -102.0 THEN 'America/Denver' ELSE 'America/Chicago' END
  WHEN state = 'OR' THEN CASE WHEN longitude IS NOT NULL AND longitude::numeric > -118.0 THEN 'America/Boise' ELSE 'America/Los_Angeles' END
  WHEN state = 'SD' THEN CASE WHEN longitude IS NOT NULL AND longitude::numeric < -100.5 THEN 'America/Denver' ELSE 'America/Chicago' END
  WHEN state = 'TX' THEN CASE WHEN longitude IS NOT NULL AND longitude::numeric < -104.5 THEN 'America/Denver' ELSE 'America/Chicago' END
  WHEN state = 'KS' THEN CASE WHEN longitude IS NOT NULL AND longitude::numeric < -101.0 THEN 'America/Denver' ELSE 'America/Chicago' END
  WHEN state = 'KY' THEN CASE WHEN longitude IS NOT NULL AND longitude::numeric < -86.0 THEN 'America/Chicago' ELSE 'America/New_York' END
  ELSE timezone
END
WHERE is_active = true
  AND timezone IS NULL
  AND id <> 3485
  AND state NOT IN ('MULTI', 'Tour');
