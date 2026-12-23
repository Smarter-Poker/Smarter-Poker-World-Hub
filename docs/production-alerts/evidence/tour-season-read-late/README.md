# RunGood's finished season was reported as a broken page (alerts 458753, 458792)

Read from production on 2026-12-22, 23:08-23:10 UTC.

- `tour_source_registry` RGPS: `error`, 9 failed reads since 2026-12-18, last good read 2026-12-15,
  `last_error = layout_drift_suspected: exact_route`.
- `tour_stop_events` RGPS: the last stop is 2026-11-27 to 2026-12-03. Every extractor drops a stop
  14 days after it ends, so the page has parsed as empty since 2026-12-18.
- `season_ended_on_known_page` exists for this case, but it required every stop on the page to be stored
  under the page's own wording. The collector's first stored read was 2026-10-10 (the earliest scraped stop
  is 2026-09-21 to 2026-09-27). The stops of Aug 18, Sep 1, Sep 3 and Sep 15 are held only as curated rows
  (`data_quality = manual_research`) for the same dates.
- `exact_route` is how `tour_page_identity` reports a page it ACCEPTED. The error quoted it as the cause.
- The Mac collector runs release `1fb3e67a` (2026-12-10). Newer code reads RGPS at `/pages/schedule`, so rows
  stored under the old address would have failed the same proof after the next collector update.

Regression: `scripts/test_tour_stealth_scraper.py`, class `ASeasonReadLateIsStillKnownToHaveEndedTests`.
Five of its five tests fail on `88976aa96` and all 90 tests in the file pass with the fix. CI step:
`Poker Near Me Installed Collector Contracts` in `build-safety-gate.yml`.

Not proven here: the live RunGood page. This session's network policy refuses that host, so the test page is
built from the stored stops and the table layout already pinned in the suite.

MONEYMAKER (alert 462125) failed once, on 2026-12-21, a day after a good read of two stops. Its page could not
be read either. This change does not fix it; its next error will say which part of the page produced no stop.
