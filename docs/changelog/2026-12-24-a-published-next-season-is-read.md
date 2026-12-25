# A tour whose next season is published is not "between seasons"

2026-12-24. RunGood, Ante Up, Seminole and World Tavern were all recorded `pending` ("between seasons, next dates not yet published").

## What was wrong

"Between seasons" was decided from the one stored page. Nothing asked whether the same site had already published the next dates.

- **Seminole**: every series has a page of its own. The stored page is the finished 2026 Rock 'N' Roll Poker Open. Its menu has linked the 2027 Poker Showdown schedule (January 12 to 26) since December 5. The parser would also have refused it: that table says "Total Buy-in" and "Description" where it demanded "Buy-In" and "Tournament Description", and the title pattern needed a word before "Poker".
- **Ante Up**: the page publishes its championship at the Venetian (December 24 to 30) and bestbet Jacksonville (January 27 to February 7) as schedule pictures. The collector read only the prose.
- **World Tavern**: nothing for 2027 is published. `pending` is right.
- **RunGood**: the next season is on `/pages/events`. On December 24 that site answered a plain read with a connection check. It was not worked around, so no parser has been proven on the real page and nothing about RunGood changed.

## The fix

- `season_page_links` reads the other season pages Seminole's own menu links; each page's stops are stored under that page's address.
- `schedule_image_text` and `ocr_certified_span` read a schedule picture on the source's own host. A picture counts only when at least three weekday and date pairs are true in one nearby year, the days run without a gap, and no other date in it contradicts them. A misread digit gives nothing, never a wrong date.
- A finished season whose page links a later year's schedule, or a published picture that cannot be read, is now an `error` that names the address. It raises the stale-source alert on that run instead of waiting in silence.
- City and state come from our venue record only when exactly one listed venue has that exact name. Otherwise the stop is stored without a city and the log names the venue.

## Proof

`scripts/test_tour_stealth_scraper.py`, `APublishedNextSeasonIsReadTests`, on the pages and picture text as served on December 24. The tests fail on the old collector.
