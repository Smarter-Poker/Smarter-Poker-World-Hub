"""The clubs' own calendars: what is published is shown, and nothing else."""
import os as _os, sys as _sys  # every scripts/test_*.py stays off the network
_sys.path.insert(0, _os.path.dirname(_os.path.abspath(__file__)))
import offline_test_network  # noqa: E402
offline_test_network.install()

import importlib.util
import json
import os
import unittest
from datetime import date
from pathlib import Path
from unittest import mock

HERE = Path(__file__).resolve().parent
os.environ.setdefault("SUPABASE_SERVICE_ROLE_KEY", "offline-test-key")
import pnm_club_calendars as cal
import local_scraper_runtime as runtime

SPEC = importlib.util.spec_from_file_location("tsd_clubs", HERE / "tournament-schedule-daemon.py")
DAEMON = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(DAEMON)

TODAY = date(2026, 12, 30)
JACKS = {"title": "$1K GTD New Years Eve", "startDate": "2026-12-31", "startTime": "6:30 PM", "buyIn": "$50",
         "description": "6:30 PM Start\n9:15 PM Late Reg Ends\n$50 Buy-In\n15 Min Levels\n25K Starting Stack",
         "cancelled": False, "isRecurring": True}
BOARD = {"title": "Sunday Special", "date": "2027-01-03", "time": "17:00", "type": "Tournament",
         "description": "Public.", "buyin": 60, "guarantee": 1000}


def venue(vid):
    club = cal.CLUBS[vid]
    return dict(id=vid, name=club["name"], city=club["city"], state=club["state"],
                website=f"https://www.{club['host']}/", venue_type="poker_club")


def cardopz(vid, card_class="ll-live-tag ll-live-tag--upcoming", today="Today, Dec 30"):
    return (" ".join(cal.CLUBS[vid]["proof"])
            + f'<div class="ll-day-group ">{today}<ul></ul></div>'
            + '<div class="ll-day-group collapse tournament-collapse">Friday, Jan 1<ul>'
            + f'<li class="ll-schedule-card collapse tournament-collapse"><span class="{card_class}">Not started</span>'
            + '<span class="ll-schedule-card__time">6:00 PM</span>'
            + '<div class="ll-schedule-card__name">$100 DEEP STACK! 75K Stacks!</div>'
            + '<span><strong>$100</strong> Buy-in</span><span><strong>75,000</strong> starting chips</span></li></ul></div>')


class Readers(unittest.TestCase):
    def jacks(self, **change):
        return cal.read_club(cal.CLUBS[3720], [json.dumps({"events": [{**JACKS, **change}]})], TODAY)

    def test_a_published_event_keeps_its_own_facts(self):
        events, complete, lists_none = self.jacks()
        self.assertEqual(events, [dict(day=date(2026, 12, 31), clock="6:30 PM", buy_in=50, title="$1K GTD New Years Eve",
                                       starting_stack=25000, level_duration_minutes=15, late_reg="Until 9:15 PM")])
        self.assertTrue(complete)
        self.assertFalse(lists_none)

    def test_anything_uncertain_is_left_out(self):
        # Left out on purpose: the read is still complete, so an old copy goes.
        for change in (dict(cancelled=True), dict(startDate="2026-12-29"), dict(startDate="2027-06-01"),
                       dict(title="Cancelled: NYE"), dict(description="Private employee event.")):
            with self.subTest(change=change):
                self.assertEqual(self.jacks(**change), ([], True, False))
        # Not understood: nothing is published and nothing we hold is retired.
        for change in (dict(cancelled=None), dict(startDate="Friday"), dict(startTime="evening"),
                       dict(buyIn="$30-$50"), dict(buyIn=""), dict(buyIn="$0"), dict(title="")):
            with self.subTest(change=change):
                self.assertEqual(self.jacks(**change), ([], False, False))

    def test_a_short_preview_feed_never_proves_an_empty_calendar(self):
        self.assertEqual(cal.read_club(cal.CLUBS[3720], ['{"events":[]}'], TODAY), ([], True, False))

    def test_a_live_empty_feed_means_the_club_lists_none(self):
        suits = cal.CLUBS[3717]
        self.assertEqual(cal.read_club(suits, ['{"events":[],"connected":true}'], TODAY), ([], True, True))
        for body in ('{"events":[],"connected":false}', '{"connected":true}', "<html>", "", "[]"):
            self.assertEqual(cal.read_club(suits, [body], TODAY), ([], False, False), body)
        unread = json.dumps({"connected": True, "events": [{"event_type": "tournament", "title": "Friday",
                             "event_date": "2027-01-01", "start_time": "19:00:00"}]})
        self.assertEqual(cal.read_club(suits, [unread], TODAY), ([], False, False))
        priced = unread.replace('"Friday"', '"Friday $40 buy-in"')
        self.assertEqual([(e["clock"], e["buy_in"]) for e in cal.read_club(suits, [priced], TODAY)[0]], [("7:00 PM", 40)])

    def test_the_month_board_needs_both_months(self):
        ship = cal.CLUBS[3735]
        self.assertEqual(cal.feed_urls(ship, TODAY), ["https://shipitpokerclub.com/api/board?month=2026-12",
                                                      "https://shipitpokerclub.com/api/board?month=2027-01"])
        def month(*events, demo=False):
            return json.dumps({"demo": demo, "events": list(events)})
        private = {**BOARD, "description": "Private employee event.", "buyin": 0}
        cash = {**BOARD, "type": "Cash game", "buyin": None}
        events, complete, _ = cal.read_club(ship, [month(private, cash), month(BOARD)], TODAY)
        self.assertEqual([(e["day"].isoformat(), e["clock"], e["buy_in"], e["guaranteed"]) for e in events],
                         [("2027-01-03", "5:00 PM", 60, 1000)])
        self.assertTrue(complete)
        self.assertEqual(cal.read_club(ship, [month(private), month()], TODAY), ([], True, True))
        self.assertEqual(cal.read_club(ship, [month(), month(demo=True)], TODAY), ([], False, False))
        self.assertEqual(cal.read_club(ship, [month(), ""], TODAY), ([], False, False))
        self.assertEqual(cal.read_club(ship, [month(), month({**BOARD, "buyin": None})], TODAY), ([], False, False))

    def test_a_dated_cell_takes_its_price_from_the_night_it_names(self):
        royale = cal.CLUBS[3734]
        def cell(day, name, notes="", kind="", key="", clock="6:30 PM &middot; doors 4:30 PM", tail=""):
            tie = f' data-w="{key}.name"' if key else ""
            return (f'<div class="cd{kind}" data-d="{day}" id="d-{day}"><span class="num">1</span><div class="body">'
                    f'<span class="tm">{clock}</span><span class="ev"{tie}>{name}</span><span class="cs">{notes}</span></div>{tail}</div>')
        def page(*cells, price="$15 for 20K chips. Late registration through level 8."):
            return " ".join(royale["proof"]) + f'<span data-w="week.5.blurb">{price}</span>' + "".join(cells)
        played = cell("2026-12-29", "$1,500 GTD", kind=" past", key="week.2", tail='<span class="past">played</span>')
        whole = page(played, cell("2026-12-31", "$2/$5 No-Limit Hold&#39;em", key="week.1"),
                     cell("2027-01-01", "$3,000 GTD", key="week.5"), cell("2027-01-02", "$60 Mystery Bounty", "$60 / 40K", " hot", "week.6"),
                     cell("2027-02-06", "Winter Royale Points Freeroll", "Top 20 on the board \u00b7 $1,000 GTD"),
                     cell("2027-02-14", "Winter Royale Series Final", "$250 / 50K \u00b7 $15,000 GTD", clock="2:00 PM"))
        events, complete, lists_none = cal.read_club(royale, [whole], TODAY)
        self.assertEqual([(e["day"].isoformat(), e["clock"], e["buy_in"], e.get("guaranteed")) for e in events],
                         [("2027-01-01", "6:30 PM", 15, 3000), ("2027-01-02", "6:30 PM", 60, None), ("2027-02-14", "2:00 PM", 250, 15000)])
        self.assertEqual((complete, lists_none), (True, False))
        # No price on the page for that night, or a day it cannot read: never retire what we hold.
        for bad in (page(cell("2027-01-01", "$3,000 GTD", key="week.5"), price="Ask us."),
                    page(cell("2027-01-01", "$3,000 GTD", key="week.5"), cell("soon", "$60 Mystery Bounty", "$60 / 40K"))):
            self.assertFalse(cal.read_club(royale, [bad], TODAY)[1])
        self.assertEqual(cal.read_club(royale, [whole.replace("South Point", "Elsewhere")], TODAY), ([], False, False))

    def test_a_booking_page_must_be_this_club_and_todays_page(self):
        for vid in (2807, 3733, 3739):
            page = cardopz(vid)
            events, complete, lists_none = cal.read_club(cal.CLUBS[vid], [page], TODAY)
            self.assertEqual([(e["day"].isoformat(), e["clock"], e["buy_in"], e["starting_stack"]) for e in events],
                             [("2027-01-01", "6:00 PM", 100, 75000)])
            self.assertEqual((complete, lists_none), (True, False))
            running = page.replace("ll-live-tag ll-live-tag--upcoming", "ll-live-tag ").replace("Not started", "Running &#xB7; Reg open")
            self.assertEqual(cal.read_club(cal.CLUBS[vid], [running], TODAY)[0], events)
            for gone in (cardopz(vid, card_class="ll-live-tag "), page.replace("DEEP STACK!", "Cancelled")):
                self.assertEqual(cal.read_club(cal.CLUBS[vid], [gone], TODAY), ([], True, False))
            for bad in (cardopz(vid, today="Today, Nov 16"), page.replace(cal.CLUBS[vid]["proof"][1], "1 Other St"),
                        page.replace("Friday, Jan 1", "Monday, Jan 1"), page.replace("Buy-in", "Add-on"),
                        page.replace('<li class="ll-schedule-card collapse', '<li class="new-card collapse')):
                self.assertEqual(cal.read_club(cal.CLUBS[vid], [bad], TODAY), ([], False, False))


class Wiring(unittest.TestCase):
    def scrape(self, vid, bodies, **change):
        session = mock.Mock(failure_causes={}, probe_outcomes={}, source_errors=0)
        with (mock.patch.object(DAEMON, "local_today", return_value=TODAY), mock.patch.object(DAEMON, "log"),
              mock.patch.object(DAEMON, "save_evidence"),
              mock.patch.object(DAEMON, "club_document", side_effect=bodies)):
            result = DAEMON.scrape_venue({**venue(vid), **change}, session, "batch", {}, {})
        session.fetch_page.assert_not_called()
        return result

    def test_the_collector_stores_dated_rows_and_true_empties(self):
        result = self.scrape(3720, [json.dumps({"events": [JACKS]})])
        self.assertTrue(result["found"])
        self.assertEqual([(r["event_date"], r["start_time"], r["buy_in"], r["guaranteed"], r["starting_stack"], r["source_url"])
                          for r in result["records"]],
                         [("2026-12-31", "6:30PM", 50, 1000, 25000, "https://justjackspoker.com/api/events")])
        self.assertEqual(result["complete_sources"], ["website"])
        unread = self.scrape(3720, [json.dumps({"events": [JACKS, {**JACKS, "startDate": "soon"}]})])
        self.assertEqual((len(unread["records"]), unread["complete_sources"]), (1, []))
        empty = self.scrape(3717, ['{"events":[],"connected":true}'])
        self.assertEqual((empty["valid_empty"], empty["complete_sources"]), (True, ["website"]))
        failed = self.scrape(3717, [""])
        self.assertFalse(failed["valid_empty"] or failed["found"])
        self.assertTrue(DAEMON.venue_read_failed(failed))

    def test_only_the_exact_unclaimed_room_is_admitted(self):
        for vid in cal.CLUBS:
            self.assertIsNotNone(cal.club_for(venue(vid)))
            # A charity club with its own calendar is a room, not only an organizer.
            self.assertTrue(DAEMON._admitted_schedule_venue_type({**venue(vid), "venue_type": "charity"}))
            self.assertFalse(DAEMON._admitted_schedule_venue_type({**venue(vid), "venue_type": "charity", "name": "Other"}))
            for change in (dict(name="Other"), dict(city="Other"), dict(state="NV"), dict(website="https://other.example/"),
                           dict(website=None), dict(is_claimed=True), dict(is_suppressed=True), dict(id=1)):
                self.assertIsNone(cal.club_for({**venue(vid), **change}))

    def test_a_day_cell_is_read_with_its_own_night_price(self):
        def cell(day, name, notes="", kind="", week=""):
            return (f'<div class="cd {kind}" data-d="{day}"><span class="ev"{week}>{name}</span>'
                    f'<span class="tm">6:30 PM \u00b7 Doors 5</span><span class="cs">{notes}</span></div>')
        proof = " ".join(cal.CLUBS[3734]["proof"])
        weekly = '<p data-w="week.5.blurb">$60 for 40K chips and a bounty</p>'
        page = proof + weekly + "".join([
            cell("2026-12-29", "Gone", "$40 / 20K", kind="past"),
            cell("2026-12-31", "$3,000 GTD", "$15 / 20K"),
            cell("2027-01-01", "$1/$3 Cash Night"),
            cell("2027-01-02", "Mystery Bounty", week=' data-w="week.5.name"')])
        events, complete = cal.read_day_cells([page], TODAY, cal.CLUBS[3734])
        self.assertTrue(complete)
        self.assertEqual([(e["day"].isoformat(), e["buy_in"], e.get("guaranteed")) for e in events],
                         [("2026-12-31", 15, 3000), ("2027-01-02", 60, None)])
        # A cell it cannot read is never called a complete schedule, and another page is not this room.
        self.assertFalse(cal.read_day_cells([page + '<div class="cd" data-d="2027-01-03">?</div>'], TODAY, cal.CLUBS[3734])[1])
        self.assertEqual(cal.read_day_cells([page.replace("(681) 535-2350", "")], TODAY, cal.CLUBS[3734]), ([], False))

    def test_every_club_has_a_reader_and_an_https_feed_and_ships_in_the_release(self):
        for club in cal.CLUBS.values():
            self.assertIn(club["reader"], cal.READERS)
            self.assertTrue(club["feed"].startswith("https://"))
            self.assertTrue(club["reader"] != "cardopz" or len(club["proof"]) == 3)
        self.assertIn("scripts/pnm_club_calendars.py", runtime.COMPONENTS["tournaments"][0])


if __name__ == "__main__":
    unittest.main()
