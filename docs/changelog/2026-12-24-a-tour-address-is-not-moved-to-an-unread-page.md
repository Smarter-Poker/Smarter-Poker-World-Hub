# A tour's address is not moved to a page nobody has read

2026-12-24. The morning summary said "1 tour schedule source has not scraped successfully in over 7 days (RGPS 8 days, error)".

## What was already fixed, and what was not

RunGood's fall season ended on December 3. #4565 (merged December 23) taught the collector that a finished season is not a broken page. It was merged and never installed: the collector on the Mac was still release `1fb3e67a` from December 10.

Installing the current release (`a508a1ca`) and running it on December 24 at 14:57Z showed a second fault that #4565 could not see. #3993 had moved three finished 2026 season pages to "evergreen" addresses:

| Tour | Stored address (finished season) | Address #3993 moved it to | What the run got |
|---|---|---|---|
| RGPS | `rungood.com/blogs/tour-news-1/...2026-fall-season-golden-expedition` | `rungood.com/pages/schedule` | HTTP 404, three times |
| SEMINOLE | `.../2026-rock-n-roll-poker-open-schedule/` | the home page | 0 stops, "no recognisable dated schedule rows" |
| WTP | `worldtavernpoker.info/open-2026` | `worldtavernpoker.com/` | 0 stops, "no recognisable dated schedule rows" |

On the old release Seminole and World Tavern were correctly "between seasons". On the new one both became errors and RunGood stayed one. The old release was put back (`runner.py rollback`, the runbook's own route) and run again, so production is as it was.

## The fix

`select_schedule_url` no longer moves those three addresses. A finished season on the stored address is recognised by `season_ended_on_known_page`, which is what #4565 built. The built-in RunGood address, used only when the registry has no row, is the page that exists (`/pages/events`).

## Still open, stated plainly

RunGood has published its next season on `https://www.rungood.com/pages/events`: Hard Rock Casino Tulsa, January 26 to 31, 2027, and Caesars Southern Indiana, February 2 to 7, 2027. That page has a different layout (one table per month with Dates, Venue and Series / Schedule, and no location column), so the RunGood parser cannot read it and the stop's state cannot be taken from the page. Until that parser exists, RunGood will read as "between seasons" while a new season is in fact listed. That is a gap in the tour calendar, not a healthy source, and it needs a parser written against the real page by a session that can read it.

## Proof

`scripts/test_tour_stealth_scraper.py`: `test_a_stored_address_is_not_moved_to_a_page_nobody_has_read` fails on main; all 91 tests pass here.

Not proven yet: this release installed on the Mac and a run that records RGPS, SEMINOLE and WTP as `pending`.
