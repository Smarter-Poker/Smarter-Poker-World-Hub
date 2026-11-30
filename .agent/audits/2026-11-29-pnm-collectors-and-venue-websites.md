# Poker Near Me collectors and venue websites, 2026-11-29

## Series collector (`scripts/poker_series_scraper.py`)

It had been degraded for 11 runs in a row. Causes, each confirmed against live
pages on the collector Mac:

- **Pagination.** The collector read only page 1 of
  `pokeratlas.com/poker-tournament-series` (50 cards). Page 2 holds 47 more.
  Every page is now read until a page adds nothing new.
- **Names.** The listing anchor wraps the whole card, so names were stored as
  "Tampa, FL Tampa December 2026 Mega Stack Seminole Hard Rock Tampa Dec 3 - 6,
  2026" and failed identity matching against every other source. Title, venue,
  location, date and count are separate spans and are now read separately.
- **Unpublished series.** 49 of 97 listed series have no event count on their
  card, and their page's `section.tournaments-list` is an empty `<ol>`. They
  were fetched every run, "failed", and their status PATCH matched no catalog
  row (they are discovery-only), which counted `patch_failed`. They now check
  CardPlayer only and otherwise wait (`schedule_not_published`, a skip, not an
  error). A status note for a missing catalog row returns `None`.
- **CardPlayer.** The reader requested `/poker-tournaments?search=...`.
  CardPlayer's robots.txt disallows `*?search`, that parameter isn't even the
  search key (`search[query]` is), and the result is history-wide and
  oldest-first. It then looked for buy-ins on series rows. It now uses the
  public listing (`tr[data-seriesid]`: dates, series link, casino, city), matches
  by identity plus an overlapping date window, and reads the series page's
  `Event | Starts | Days | Buy-In` table, taking the year from the title's window.
  Live dry run: 13 of 97 PokerAtlas series matched correctly.
- **HendonMob** is removed. Its event pages sit behind an interactive bot
  challenge, and it returned zero events on every run.
- `game_from_pa("No-Limit Hold'em")` returned `Limit Holdem` (hyphen).

## Daily tournament collector (`scripts/tournament-schedule-daemon.py`)

- The PokerAtlas calendar reader (PR #3416) is installed on the collector Mac
  and verified: dated rows landed for each room within the first hour.
- The once-per-cycle HendonMob and CardPlayer fetches are removed. Both returned
  zero rows daily, and each miss counted a source error, so every cycle was
  degraded.
- Every image-only PDF the cycle counted as an error was a rules sheet, payout
  chart, cafe menu, wire instructions, ID sheet or leaderboard, plus a 2013 file.
  Not one was a schedule, so OCR would add no tournaments and could only misread
  numbers. `find_pdfs` now skips non-schedule file names.

## Venue websites (migration `20261129220522`)

All 429 public venue websites were requested from a residential US connection.
329 returned 200, 38 refused automated requests (normal for MGM, Caesars and
Facebook) and about 60 were broken. A research pass confirmed each replacement
by fetching it, or by search results naming that exact URL as the venue's
official site.

- 74 website changes: 39 corrected, 6 cleared because they were dead or wrong
  (one named a different club, one pointed at another city's club, two pointed
  at PokerAtlas listings) and 29 rebased onto the operator's current domain. The
  daily collector rejects cross-origin redirects
  (`website_redirect_origin_mismatch`: 141 in the last cycle).
- Oneida's old domain now redirects to an unrelated gamer site, and Ocean
  Gaming's to a casino-affiliate page. Both were replaced.
- 7 renames on official evidence (Wind Creek Bethlehem, Oneida Casino Hotel,
  Island Resort & Casino and others) and 1 city fix (Legends Metamora had
  "Las Vegas", MI).
- 3 retirements, using the existing convention (`is_active=false`,
  `is_suppressed=true`, `retired_reason`):
  - Coeur d'Alene Casino: federal courts barred its live poker in 2014–15.
  - Roundtree: its host bar is closed.
  - "Beaumont Card Club": no such club exists. Its pin and link were Celebrity
    Card Club Odessa's.
- Left unchanged because the evidence was low confidence: Krazy Kopz (may have
  moved to Vision Lanes), Pokerhub (the Facebook ID may be right), Ace High
  Social and 7 Cedars (both timed out today).
- Recheck in December: Crazy Moose Pasco's operator is in bankruptcy and may
  close by 2026-11-30.

Post-apply readback: all 77 touched rows match the migration file exactly
(md5 per row compared against the file's own statements).

## Follow-up, same evening

- **Series tab hid running series.** `/api/poker/series?upcoming=true` meant
  `start_date >= today`, so the Poker Near Me Series tab never showed a series
  already under way (22 on 2026-11-29, including DeepStack Extravaganza IV and
  the Rock 'n' Roll Poker Open). "Upcoming" is now "has not ended"
  (`src/lib/poker-near-me/seriesWindow.mjs`).
- **December-into-January series dated all year.** PokerAtlas event rows carry
  no year and every row got the slug's year. `series_event_date` takes the year
  from the listing window when there is one (dropping a row that fits no year
  in it) and otherwise rolls into the next year in page order. Six series'
  parent windows were corrected from their own events (migration
  `20261129231312`); their events are re-dated by the next collector run.
- **Wynn** was confirmed with the installed calendar reader against the live
  room page, without a database write: 157 dated rows, Nov 29 - Dec 31.
- **Low-confidence venues** (Krazy Kopz, Pokerhub, Ace High Social, 7 Cedars):
  nothing verifiable contradicts the stored links, so they are unchanged. Crazy
  Moose Pasco: the owner announced on 2026-10-05 that he is buying back all eight
  Maverick casinos to keep them open, so it stays listed.

## Second follow-up, 2026-11-29 18:00 Central

Each corrected window was re-read from the live series page header
("Dec 26 - Jan 11, 2027") instead of trusted from the events.

- **1309 was a mistake in `20261129231312`.** Its page is the Venetian's
  2017-18 edition: the description reads "December 21, 2017 - January 7, 2018"
  and the page lists no events. Its 36 stored events were that schedule, and
  the migration moved it onto this winter, beside the real 2026-27 series
  (1385). Migration `20261130001905` suppresses 1309 and marks its events
  stale. Lesson: a window corrected "from its own events" is only as good as
  the events; the header is the dated source.
- **1385 (New Year's Extravaganza 2027) was stored as 2027-01-01 to
  2027-12-31.** Its December rows had been dated a year late, and the parent
  window is rewritten from the first and last event after every run, so the
  next run read its year window from the same wrong row. The collector now
  takes the window from the page header when it overlaps the stored one
  (`pa_page_window_for_series`), and refuses a page whose header is a
  different edition (`page_edition_mismatch`) rather than dating its rows into
  the stored one.
- **1387 (TCH Houston TrailBlazer III)** ends Jan 11 per its header, not Jan 10;
  corrected by the same header rule on the next run. 1330, 1388, 1390 and 1391
  matched their headers.
- **All 44 upcoming PokerAtlas-collected series had no venue, city or state**,
  so their Series cards said nothing about where they were. The header's room
  and "City, ST" are now written with the parent (never blanking a stored
  value).
- **Rock 'n' Roll Poker Open was listed twice.** 1021 (hand-researched, no
  events) duplicated 1349 (collected, 106 events); 1021's SHRPO tour tag moved
  to 1349 and 1021 is suppressed. 1003, the MSPT Main Event stop, stays.
- **After installing the header fix** (one-off run of the seven series), the
  Venetian, TCH, Gardens, RPT, Silverado and Kelowna rows got their room and
  location, and the Venetian retired its 23 misdated December rows. Two gaps
  showed: (1) the other five kept 73 rows dated January 2026 that were their
  January 2027 events, because any row more than 14 days old is protected as
  history; a row outside the dates on the series' own page header is now
  retirable regardless (`retirable_series_event_ids(window=...)`). (2) The Rock
  'n' Roll Poker Open (header Nov 18 - Dec 2, first row a Nov 17 satellite)
  was dropped whole: the year pickers allow one day of slack and the window
  guard allowed none. Both now use `SERIES_WINDOW_SLACK`.
