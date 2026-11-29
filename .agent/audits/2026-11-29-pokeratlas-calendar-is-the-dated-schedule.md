# PokerAtlas calendar is the dated schedule (2026-11-29)

Follow-up to `2026-11-28-tournament-collector-errors-and-empty-marker.md`,
section 5 ("74 identity-checked PokerAtlas rooms return 0 rows with no empty
marker"). Collector: `scripts/tournament-schedule-daemon.py`.

## What was read

PokerAtlas room pages opened in a real browser (residential IP; the agent
sandbox is blocked by Cloudflare), 2026-11-29:

| Room | Weekly blocks | With exception | Calendar this month | Next month |
| --- | ---: | ---: | ---: | ---: |
| Foxwoods | 3 | 3 | 30 | 22 |
| Aria | 2 | 2 | 40 | 56 |
| MGM National Harbor | 8 | 8 | 41 | 32 |
| The Orleans | 13 | 13 | 88 | 107 |
| Harrah's Cherokee | 7 | 7 | 84 | 89 |
| Palm Beach Kennel Club | 11 | 11 | 55 | 73 |
| Wynn | 0 (no recurring) | - | 62 | 152 |
| The Venetian | 0 (no recurring) | - | 66 | 87 |
| Encore Boston Harbor | 0 (no recurring) | - | 30 | 36 |
| Thunder Valley | 0 (no recurring) | - | 46 | 20 |
| The Bicycle Casino | 0 (no recurring) | - | 31 | 18 |

Production on the same day: 237 of 399 active PokerAtlas rooms had no future
`venue_daily_tournaments` row. Wynn showed no tournaments while hosting the WPT
World Championship.

## Root cause

1. Every weekly block in the "silent" rooms carries PokerAtlas' "with an
   exception" marker. `parse_pa_html` refuses to project those (correctly: the
   excluded dates are unknown), so those rooms produced zero rows.
2. "Confirmed empty" rooms only lack a recurring list; their series and
   one-off events are on the calendar.
3. The collector never read `section.tournament-calendar`, which lists every
   occurrence with its exact date, start time, buy-in and game code.

## Fix

- `parse_pa_calendar`: one dated row per calendar link inside 45 days, skipping
  past days, PokerAtlas test entries (`-test-` slugs, $0 buy-ins), and links an
  exception-free weekly block already projects. Names come from the matching
  weekly block or from the event URL, which PokerAtlas builds from the event's
  own fields ("WPT World Championship Event #1: $600 NLH 1E $400K GTD").
  Series rows carry `is_special_event`, `series_name`, `series_event_number`
  and flag `pa_calendar`. Rows sharing date, time, buy-in and game (the table's
  upsert key) keep one, preferring the event over its satellite.
- `PA_NEXT_MONTH_CALENDAR_JS` / `pa_calendar_page_action`: inside the
  already-verified room page, fetch the room's own next-month calendar
  (PokerAtlas answers its XHR with a jQuery call) and append it hidden, so the
  page HTML holds both months. Best effort: any failure leaves the page as
  loaded. Verified live on Wynn (152 December links appended).
- Game codes map onto the published vocabulary (NLH, PLO, Big-O, Mixed).

No cron, sweep, backfill or new schedule. Tests: 10 new in
`scripts/test_tournament_schedule_daemon.py` (124 total), fixtures trimmed
from the captured Wynn and Foxwoods pages.

## Delivery

Takes effect when the `tournaments` runtime is reinstalled from the protected
revision (`docs/runbooks/pnm-local-collectors.md`); the next daily cycle then
writes the calendar rows.
