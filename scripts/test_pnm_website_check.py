"""A saved room website is removed only when the page proves it was sold or hacked."""
import os as _os, sys as _sys  # every scripts/test_*.py stays off the network
_sys.path.insert(0, _os.path.dirname(_os.path.abspath(__file__)))
import offline_test_network  # noqa: E402
offline_test_network.install()

import unittest
from datetime import date, timedelta

import local_scraper_runtime as runtime
import pnm_website_check as web

SPAM = "<title>SLOT GACOR: Situs Slot Online Maxwin</title><p>Daftar</p>"
SALE = "<title>deepstack.example</title><p>This domain is for sale. Buy this domain.</p>"
ROOM = "<title>Deep Stack Poker Room</title><p>Texas Hold'em nightly</p>"
TODAY = date(2026, 12, 31)
KEY = TODAY.toordinal() % web.DAYS


def room(n=0, url="https://room.example/"):
    return {"id": 700 - 700 % web.DAYS + KEY + n, "name": "Room", "website": url}


class WebsiteCheckTests(unittest.TestCase):
    def run_check(self, pages, rows=None):
        reads, removed = list(pages), []
        counts = web.check(rows or [room()], TODAY, lambda r, f: removed.append((r["id"], f)) or True,
                           lambda _m: None, read=lambda _u: reads.pop(0), pause=lambda _s: None)
        return counts, removed

    def test_only_a_hazard_seen_twice_is_removed(self):
        for page, name in ((SPAM, "gambling_spam"), (SALE, "for_sale")):
            self.assertEqual(self.run_check([page, page])[1], [(room()["id"], name)])
            self.assertEqual(self.run_check([page, ""])[1], [], "the second read did not confirm it")
            self.assertEqual(self.run_check([page, ROOM])[1], [])
        for page in ("", ROOM):
            self.assertEqual(self.run_check([page])[1], [])

    def test_a_working_page_is_never_a_hazard(self):
        long_page = ROOM + "<p>" + "word " * 500 + "the old domain is for sale</p>"
        for page in (long_page, "<title>Casino And Slots | Winning Poker Room</title>",
                     "<title>Poker Club</title><p>slot online</p>", "<title>Slots, Tables And Dining</title>"):
            self.assertIsNone(web.hazard(page), page[:60])

    def test_every_room_is_read_once_a_week(self):
        rows = [{"id": n, "website": "https://x.example/"} for n in range(1, 60)]
        seen = [r["id"] for d in range(web.DAYS) for r in web.due(rows, TODAY + timedelta(days=d))]
        self.assertEqual(sorted(seen), [r["id"] for r in rows])

    def test_the_removal_is_recorded_with_what_it_replaced(self):
        row = web.removal(room(), "for_sale")
        self.assertEqual(row["before_record"], {"website": "https://room.example/"})
        self.assertTrue(12 <= len(row["reason"]) <= 500)
        self.assertIn("scripts/pnm_website_check.py", runtime.COMPONENTS["tournaments"][0])


if __name__ == "__main__":
    unittest.main()
