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
    return {"id": 700 - 700 % web.DAYS + KEY + n, "name": "Room", "website": url,
            "phone": "(309) 901-9797", "address": "614 IAA Drive"}


class WebsiteCheckTests(unittest.TestCase):
    def run_check(self, pages, rows=None):
        reads, saved = [p if isinstance(p, tuple) else (p, "https://room.example/") for p in pages], []
        counts = web.check(rows or [room()], TODAY,
                           lambda r, h: saved.append((r["id"], h["after_record"].get("finding") or h["after_record"]["website"])) or True,
                           lambda _r, page: "Room" in page, lambda _m: None,
                           read=lambda _u: reads.pop(0), pause=lambda _s: None)
        return counts, saved

    def test_a_moved_site_is_followed_only_when_the_new_page_is_the_room(self):
        phone = "<title>Deep Stack Poker Room</title><p>Call 309-901-9797</p>"
        street = "<title>Deep Stack Poker Room</title><p>614 IAA Drive, Bloomington</p>"
        new = "https://newroom.example/poker?utm=1"
        for page in (phone, street):
            counts, saved = self.run_check([(page, new), (page, new)])
            self.assertEqual(saved, [(room()["id"], "https://newroom.example/poker")])
            self.assertEqual((counts["moved"], counts["read"]), (1, 1))
        refused = {
            "same address": (phone, "https://www.room.example/new"),
            "no phone or street": (ROOM, new),
            "another room's phone": (phone.replace("9797", "9798"), new),
            "another business": (phone.replace("Room", "Hall"), new),
            "a site builder": (phone, "https://room-hub.lovable.app/"),
            "spam": (SPAM + "<p>309-901-9797 Room</p>", "https://room.example/"),
        }
        for why, read in refused.items():
            self.assertEqual(self.run_check([read, ("", "")])[1], [], why)
        self.assertEqual(self.run_check([(phone, new), (phone, "https://other.example/")])[1], [],
                         "the second read did not confirm it")

    def test_only_a_hazard_seen_twice_is_removed(self):
        for page, name in ((SPAM, "gambling_spam"), (SALE, "for_sale")):
            self.assertEqual(self.run_check([page, page])[1], [(room()["id"], name)])
            self.assertEqual(self.run_check([page, ""])[1], [], "the second read did not confirm it")
            self.assertEqual(self.run_check([page, ROOM])[1], [])
        for page in ("", ROOM):
            self.assertEqual(self.run_check([page])[1], [])

    def test_a_parked_or_suspended_site_is_recognised(self):
        # 2026-12-31: three listed clubs linked to GoDaddy's parked page for as
        # long as it took someone to look, and one to a suspended account.
        for page in ('<!DOCTYPE html><html><head><script>window.onload=function(){window.location.href="/lander"}</script></head></html>',
                     "<title></title><p>wtxpoker.com is parked free, courtesy of GoDaddy.com. Get This Domain</p>",
                     "<title>Account Suspended</title><p>This Account has been suspended.</p>"):
            self.assertEqual(self.run_check([page, page])[1], [(room()["id"], "for_sale")])
            self.assertEqual(self.run_check([page, ROOM])[1], [])

    def test_an_online_gambling_review_site_is_recognised(self):
        # 2026-12-31: a Dayton club's old address and a site saved for a Chico casino.
        for title in ("Best Online Poker Sites for US Players (2026) | Real Money",
                      "Best Online Casinos for Real Money 2026"):
            page = f"<title>{title}</title><h1>Mad River Poker Room</h1>"
            self.assertEqual(self.run_check([page, page])[1], [(room()["id"], "gambling_affiliate")])
        for title in ("Best Poker Room In Tampa | Reserve Online", "Top Casino In Ohio - Book Online",
                      "Play Free Online Poker | Rivers Casino", "Online Poker Waitlist | Room"):
            self.assertIsNone(web.hazard(f"<title>{title}</title>"), title)

    def test_a_working_page_is_never_a_hazard(self):
        long_page = ROOM + "<p>" + "word " * 500 + "the old domain is for sale</p>"
        for page in (long_page, "<title>Casino And Slots | Winning Poker Room</title>",
                     "<title>Poker Club</title><p>slot online</p>", "<title>Poker Club</title>" + "<p>word</p>" * 900 + "<script>location='/lander'</script>", "<title>Slots, Tables And Dining</title>"):
            self.assertIsNone(web.hazard(page), page[:60])

    def test_every_room_is_read_once_a_week(self):
        rows = [{"id": n, "website": "https://x.example/"} for n in range(1, 60)]
        seen = [r["id"] for d in range(web.DAYS) for r in web.due(rows, TODAY + timedelta(days=d))]
        self.assertEqual(sorted(seen), [r["id"] for r in rows])

    def test_the_removal_is_recorded_with_what_it_replaced(self):
        for kind, value, link in (("removed", "for_sale", None), ("moved", "https://new.example/", "https://new.example/")):
            row = web.history(room(), kind, value)
            self.assertEqual(row["before_record"], {"website": "https://room.example/"})
            self.assertEqual(row["after_record"]["website"], link)
            self.assertTrue(12 <= len(row["reason"]) <= 500)
        self.assertIn("scripts/pnm_website_check.py", runtime.COMPONENTS["tournaments"][0])


if __name__ == "__main__":
    unittest.main()
