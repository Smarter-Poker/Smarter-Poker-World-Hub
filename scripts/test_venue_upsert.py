"""Contract tests for scripts/utils/venue_upsert.py (run: python3 scripts/test_venue_upsert.py).

On 2026-11-29 the venue directory carried page-menu text as Texas Card House
Austin's address and city, and other casinos' contact details on 25 venues.
The upsert helper matched an existing venue by name prefix alone and then
overwrote every field. These tests pin the replacement rules.
"""
import os as _os, sys as _sys  # every scripts/test_*.py stays off the network
_sys.path.insert(0, _os.path.dirname(_os.path.abspath(__file__)))
import offline_test_network  # noqa: E402
offline_test_network.install()
import io
import json
import os
import sys
import unittest
from unittest import mock

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__))))
from utils import venue_upsert as vu  # noqa: E402


class FakeResponse(io.BytesIO):
    pass


def respond(payload):
    return FakeResponse(json.dumps(payload).encode())


class StreetAddressTests(unittest.TestCase):
    def test_navigation_text_is_not_an_address(self):
        self.assertFalse(vu.plausible_street_address("7 PokerAtlas Promos Tournaments Texas Card"))
        self.assertFalse(vu.plausible_street_address("Tournaments Cash Games Reviews"))

    def test_real_addresses_pass(self):
        for text in ("13530 US-183 Ste 100", "1 Greyhound Dr", "4404 Bee Ridge Rd Unit 26",
                     "One Borgata Way", "PO Box 12"):
            self.assertTrue(vu.plausible_street_address(text), text)

    def test_empty_or_wordy_text_fails(self):
        self.assertFalse(vu.plausible_street_address(""))
        self.assertFalse(vu.plausible_street_address("Austin"))


class MatchingTests(unittest.TestCase):
    rows = [
        {"id": 1828, "name": "Lodge Poker Club", "city": "Round Rock", "state": "TX"},
        {"id": 1829, "name": "Texas Card House Austin", "city": "Austin", "state": "TX"},
        {"id": 1830, "name": "Texas Card House Dallas", "city": "Dallas", "state": "TX"},
    ]

    def test_a_name_prefix_never_matches(self):
        # The old helper searched name ilike "Texas Card House%" and "Lodge%".
        self.assertIsNone(vu.find_matching_venue(self.rows, {"name": "Texas Card House", "state": "TX"}))
        self.assertIsNone(vu.find_matching_venue(self.rows, {"name": "Lodge Championship Series", "state": "TX"}))

    def test_same_name_other_state_or_city_does_not_match(self):
        self.assertIsNone(vu.find_matching_venue(self.rows, {"name": "Texas Card House Austin", "state": "OK"}))
        self.assertIsNone(vu.find_matching_venue(
            self.rows, {"name": "Texas Card House Austin", "state": "TX", "city": "Dallas"}))

    def test_exact_name_state_and_city_match(self):
        row = vu.find_matching_venue(self.rows, {"name": "texas card house  austin", "state": "tx", "city": "Austin"})
        self.assertEqual(row["id"], 1829)


class FillOnlyTests(unittest.TestCase):
    def test_existing_identity_is_never_replaced(self):
        existing = {"id": 1829, "name": "Texas Card House Austin", "city": "Austin", "state": "TX",
                    "address": "13530 US-183 Ste 100", "phone": "(512) 428-6393", "venue_type": "poker_club",
                    "website": None}
        scraped = {"name": "Texas Card House Austin", "city": "House Dallas Dallas", "state": "TX",
                   "address": "7 PokerAtlas Promos Tournaments Texas Card", "phone": "(702) 676-7680",
                   "venue_type": "charity", "source": "charity_scraper", "website": "https://texascardhouse.com"}
        self.assertEqual(vu.fill_only_patch(existing, scraped), {"website": "https://texascardhouse.com"})

    def test_navigation_text_never_fills_an_empty_address(self):
        self.assertEqual(vu.fill_only_patch({"address": None}, {"address": "7 PokerAtlas Promos Tournaments"}), {})


class UpsertFlowTests(unittest.TestCase):
    def test_update_sends_only_the_fill_patch(self):
        existing = [{"id": 1829, "name": "Texas Card House Austin", "city": "Austin", "state": "TX",
                     "is_active": True, "is_suppressed": False, "address": "13530 US-183 Ste 100",
                     "phone": None, "venue_type": "poker_club"}]
        sent = []

        def fake_urlopen(req, *a, **k):
            if req.get_method() == "GET":
                return respond(existing)
            sent.append((req.get_method(), req.full_url, json.loads(req.data.decode())))
            return respond([])

        with mock.patch.object(vu.urllib.request, "urlopen", side_effect=fake_urlopen):
            result = vu.upsert_venue_python("https://db.example", "k", {
                "name": "Texas Card House Austin", "city": "Austin", "state": "TX",
                "address": "7 PokerAtlas Promos Tournaments Texas Card", "phone": "(512) 428-6393",
                "venue_type": "charity", "is_active": True})
        self.assertEqual(result, "updated")
        self.assertEqual(sent, [("PATCH", "https://db.example/rest/v1/poker_venues?id=eq.1829",
                                 {"phone": "(512) 428-6393"})])

    def test_misread_city_neither_edits_nor_duplicates(self):
        existing = [{"id": 1829, "name": "Texas Card House Austin", "city": "Austin", "state": "TX",
                     "is_active": True, "is_suppressed": False}]
        with mock.patch.object(vu.urllib.request, "urlopen", return_value=respond(existing)) as opened:
            result = vu.upsert_venue_python("https://db.example", "k", {
                "name": "Texas Card House Austin", "city": "House Dallas Dallas", "state": "TX"})
        self.assertEqual(result, "skipped")
        self.assertEqual(opened.call_count, 1)

    def test_suppressed_match_is_left_alone(self):
        existing = [{"id": 1973, "name": "Roundtree Poker Room", "city": "Ypsilanti", "state": "MI",
                     "is_active": False, "is_suppressed": True}]
        with mock.patch.object(vu.urllib.request, "urlopen", return_value=respond(existing)) as opened:
            result = vu.upsert_venue_python("https://db.example", "k",
                                            {"name": "Roundtree Poker Room", "state": "MI", "city": "Ypsilanti"})
        self.assertEqual(result, "suppressed")
        self.assertEqual(opened.call_count, 1)

    def test_unreadable_existing_rows_write_nothing(self):
        with mock.patch.object(vu.urllib.request, "urlopen", side_effect=OSError("down")) as opened:
            result = vu.upsert_venue_python("https://db.example", "k", {"name": "X Club", "state": "MI"})
        self.assertEqual(result, "error")
        self.assertEqual(opened.call_count, 1)

    def test_insert_drops_navigation_address(self):
        posted = []

        def fake_urlopen(req, *a, **k):
            if req.get_method() == "GET":
                return respond([])
            posted.append(json.loads(req.data.decode()))
            return respond([])

        with mock.patch.object(vu.urllib.request, "urlopen", side_effect=fake_urlopen):
            result = vu.upsert_venue_python("https://db.example", "k", {
                "name": "New Charity Room", "state": "MI", "city": "Flint",
                "address": "Tournaments Promos", "is_active": True})
        self.assertEqual(result, "inserted")
        self.assertNotIn("address", posted[0])
        self.assertEqual(posted[0]["name"], "New Charity Room")

    def test_claimed_commander_venue_blocks_operator_owned_fields(self):
        existing = {
            "id": 1828, "name": "Lodge Card Club", "state": "TX", "city": "Round Rock",
            "is_active": True, "is_suppressed": False,
            "is_claimed": True, "commander_enabled": True,
        }
        scraped = {
            "phone": "(512) 000-0000",
            "website": "https://scraped.example",
            "hours": "9am-5pm",
            "address": "100 Main St",
            "pokeratlas_url": "https://www.pokeratlas.com/poker-room/lodge",
        }
        patch = vu.fill_only_patch(existing, scraped)
        self.assertEqual(patch, {"pokeratlas_url": "https://www.pokeratlas.com/poker-room/lodge"})


if __name__ == "__main__":
    unittest.main(verbosity=2)
