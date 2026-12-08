-- Poker Near Me directory truth: verified closures, uncertain-room resolution,
-- redirected PokerAtlas slugs, Borgata end_date & CardPlayer dedup, and HTML
-- entity cleanup (2026-12-02).

-- ── 1. Retire 9 verified closed / no-live-poker-room venues ─────────────────
update public.poker_venues v
   set is_active = false,
       is_suppressed = true,
       retired_at = now(),
       retired_reason = case v.id
         when 2920 then 'Retired closed poker club: JokerStars Social Club (Houston, TX) permanently closed; zero active tournaments or live tables. Verified 2026-12-01.'
         when 2264 then 'Retired closed poker club: 52 Social (Houston, TX) became Johnny Chan''s 88 Social and closed Dec 2021 (reopened as 101 Poker Club, listed separately). Verified 2026-12-01.'
         when 2990 then 'Retired no-live-poker venue: 7 Cedars Casino (Sequim, WA) verified on 7cedars.com/casino/ to offer pit games only, no live poker room. Verified 2026-12-01.'
         when 3424 then 'Retired closed poker room: Resorts Casino (Atlantic City, NJ) has no live poker room. Verified 2026-12-01.'
         when 2293 then 'Retired closed poker room: Golden Nugget AC (Atlantic City, NJ) permanently closed its live poker room. Verified 2026-12-01.'
         when 3416 then 'Retired closed poker room: San Manuel / Yaamava'' (Highland, CA) permanently closed its poker room on 2019-04-30. Verified 2026-12-01.'
         when 3417 then 'Retired closed poker room: Fantasy Springs Resort Casino (Indio, CA) has no live poker room. Verified 2026-12-01.'
         when 3420 then 'Retired closed poker room: Rolling Hills Casino (Corning, CA) has no live poker room. Verified 2026-12-01.'
         when 3419 then 'Retired closed poker room: Cache Creek Casino Resort (Brooks, CA) closed its poker room in 2020 and remains closed. Verified 2026-12-01.'
       end
 where v.id in (2920, 2264, 2990, 3424, 2293, 3416, 3417, 3420, 3419)
   and v.is_active = true
   and not exists (
     select 1 from public.venue_daily_tournaments t
      where t.venue_id = v.id
        and t.is_active = true
        and (t.event_date is null or t.event_date >= current_date)
   );

-- ── 2. Uncertain rooms & redirected PokerAtlas slugs ────────────────────────
update public.poker_venues
   set website = 'https://www.txdoubledeuce.com/'
 where id = 2934 and is_active = true;

update public.poker_venues
   set website = 'https://pokerattheoffice.com/'
 where id = 2939 and is_active = true;

update public.poker_venues
   set website = null
 where id in (2903, 3091) and is_active = true;

update public.poker_venues
   set pokeratlas_slug = 'ccg-poker-willowbrook',
       pokeratlas_url = 'https://www.pokeratlas.com/poker-room/ccg-poker-willowbrook',
       scrape_url = 'https://www.pokeratlas.com/poker-room/ccg-poker-willowbrook/tournaments',
       schedule_scrape_url = 'https://www.pokeratlas.com/poker-room/ccg-poker-willowbrook/tournaments',
       website = 'https://www.chicagocharitablegames.com/'
 where id = 3479 and is_active = true;

update public.poker_venues
   set pokeratlas_slug = 'chicagoland-poker-schaumburg',
       pokeratlas_url = 'https://www.pokeratlas.com/poker-room/chicagoland-poker-schaumburg',
       scrape_url = 'https://www.pokeratlas.com/poker-room/chicagoland-poker-schaumburg/tournaments',
       schedule_scrape_url = 'https://www.pokeratlas.com/poker-room/chicagoland-poker-schaumburg/tournaments'
 where id = 3480 and is_active = true;

-- ── 3. Borgata December Deep Stack Series end_date & CardPlayer dedup ───────
update public.poker_events
   set data_quality = 'stale',
       updated_at = now()
 where series_uid = 'pa_december-deep-stack-series-borgata-atlantic-city-2026'
   and source = 'cardplayer'
   and data_quality = 'scraped_inferred'
   and exists (
     select 1 from public.poker_events pa
      where pa.series_uid = 'pa_december-deep-stack-series-borgata-atlantic-city-2026'
        and pa.source = 'pokeratlas_html'
        and pa.data_quality <> 'stale'
   );

update public.poker_series
   set end_date = '2026-12-12',
       source_url = 'https://www.pokeratlas.com/poker-tournament-series/december-deep-stack-series-borgata-atlantic-city-2026',
       events_count = 6,
       event_count = 6
 where series_uid = 'pa_december-deep-stack-series-borgata-atlantic-city-2026';

-- ── 4. Decode raw HTML entities stored in poker_series.series_name ──────────
update public.poker_series
   set series_name = replace(replace(replace(series_name, '&#39;', ''''), '&amp;', '&'), '&quot;', '"')
 where series_name ~ '&(#39|amp|quot);';
