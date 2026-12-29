#!/usr/bin/env python3
"""A source-confirmed, dated freeroll is distinct from an unknown buy-in."""
import os as _os, sys as _sys  # every scripts/test_*.py stays off the network
_sys.path.insert(0, _os.path.dirname(_os.path.abspath(__file__)))
import offline_test_network  # noqa: E402
offline_test_network.install()

import unittest
from datetime import date
from test_tournament_schedule_daemon import DAEMON as daemon  # noqa: E402

ROOM = "seat-open-at-the-korner-klub-bozeman"
URL = f"https://www.pokeratlas.com/poker-room/{ROOM}/tournaments"
EVENT = f"/poker-tournament/{ROOM}-600pm-nl-holdem-freeroll-poker-tournament"
WEEK = "".join(f'<li class="{"active" if i == 2 else ""}">{letter}</li>'
               for i, letter in enumerate("MTWTFSS"))
SCHEDULE = f"""<section class="tournament-schedule">
<a href="{EVENT}"><div class="tournament">
<span class="name"><span>Freeroll </span></span>
<span class="hour">6:00pm</span>
<div class="days"><ul>{WEEK}</ul></div>
<span class="buy-in">$0</span><span class="type">NL Holdem</span>
</div></a></section>"""
CALENDAR = f"""<section class="tournament-calendar"><table><td>
<h2>Wednesday Dec 30, 2026</h2>
<a class="tournament-link" href="{EVENT}?topid=198093-2026-12-30">
<b>6:00pm</b> $0NL
</a></td></table></section><section class="pnm-next-month-calendar"></section>"""
PAGE = SCHEDULE + CALENDAR
BATCH = "00000000-0000-4000-8000-000000000000"


class PokerAtlasFreerollTests(unittest.TestCase):
    def read(self, page, url=URL, today=date(2026, 12, 28)):
        return daemon.parse_pa_calendar(page, "Korner Klub", 3655, BATCH, url, "MT", today=today)

    def test_verified_calendar_and_weekly_fields_agree(self):
        weekly = daemon.parse_pa_html(PAGE, "Korner Klub", 3655, BATCH, URL, "MT")
        self.assertEqual(len(weekly), 1)
        self.assertFalse(daemon.has_source_date(weekly[0]))
        rows = self.read(PAGE)
        self.assertEqual(len(rows), 1)
        row = rows[0]
        self.assertEqual((row["venue_id"], row["buy_in"], row["start_time"], row["event_date"],
                          row["day_of_week"], row["game_type"], row["tournament_name"]),
                         (3655, 0, "6:00PM", "2026-12-30", "Wednesday", "NLH", "Freeroll"))
        self.assertTrue(daemon.has_source_date(row))
        self.assertEqual(row["data_quality"], "scraped_verified")
        self.assertIn("pa_verified_freeroll", row["flags"])
        self.assertTrue(daemon.pokeratlas_read_is_complete(
            PAGE, schedule_rows=1, calendar_rows=1, fallback_rows=0, confirmed_empty=False))

    def test_zero_alone_never_establishes_an_event(self):
        cases = [SCHEDULE, CALENDAR, PAGE.replace("$0NL", "$0.50NL"), PAGE.replace("$0NL", "0NL"),
                 PAGE.replace("$0NL", "$1NL"), PAGE.replace("$0NL", "$4NL"),
                 PAGE.replace("$0NL", "$0NL cancelled"), PAGE.replace("Freeroll ", "Test "),
                 PAGE.replace("Freeroll ", "Freeroll Qualifier "), PAGE.replace("buy-in", "promo"),
                 PAGE.replace("$0</span>", "$5</span>"), PAGE.replace("6:00pm", "7:00pm", 1),
                 PAGE.replace('class="active"', 'class="inactive"'),
                 PAGE.replace("198093-2026-12-30", "198093-2026-12-23"),
                 PAGE.replace("-freeroll-", "-test-"), PAGE.replace(ROOM, "other-room"),
                 PAGE.replace('class="tournament"', 'class="tournament exception"'),
                 PAGE.replace("6:00pm", "9:00am").replace("600pm", "900am")]
        for i, page in enumerate(cases):
            with self.subTest(case=i):
                self.assertEqual(self.read(page), [])
                self.assertFalse(daemon.source_confirms_valid_empty(page))
        self.assertEqual(self.read(PAGE, URL.replace("pokeratlas.com", "example.com")), [])
        self.assertEqual(self.read(PAGE, today=date(2026, 12, 31)), [])
        self.assertEqual(self.read(PAGE, today=date(2026, 10, 1)), [])


if __name__ == "__main__":
    unittest.main()
