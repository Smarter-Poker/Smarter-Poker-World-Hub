#!/usr/bin/env python3
"""Offline regression checks for the daily tournament generic fallback."""
from __future__ import annotations
import os as _os, sys as _sys  # every scripts/test_*.py stays off the network
_sys.path.insert(0, _os.path.dirname(_os.path.abspath(__file__)))
import offline_test_network  # noqa: E402
offline_test_network.install()

import importlib.util
import io
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest import mock
import urllib.error


os.environ.setdefault("SUPABASE_SERVICE_ROLE_KEY", "offline-test-key")
MODULE_PATH = Path(__file__).with_name("tournament-schedule-daemon.py")
SPEC = importlib.util.spec_from_file_location("tournament_schedule_daemon", MODULE_PATH)
assert SPEC and SPEC.loader
DAEMON = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(DAEMON)


class OneStartTimeSpellingTests(unittest.TestCase):
    """2026-12-01: "4PM", "4:00PM" and "6:00 PM" were separate upsert keys, so
    one event read from a venue PDF and from PokerAtlas showed up twice."""

    def test_every_meridiem_spelling_becomes_one(self):
        for raw, want in [("4PM", "4:00PM"), ("4:00PM", "4:00PM"), ("6:00 PM", "6:00PM"),
                          ("04pm", "4:00PM"), ("11:30 a.m.", "11:30AM"), (" 12 AM ", "12:00AM")]:
            self.assertEqual(DAEMON.canonical_start_time(raw), want, raw)

    def test_times_without_a_meridiem_are_not_guessed(self):
        for raw in ("18:00", "6:00", "TBD", "", None):
            self.assertEqual(DAEMON.canonical_start_time(raw), raw)

    def test_the_database_applies_the_same_rule_to_every_write(self):
        migrations = sorted((Path(__file__).resolve().parents[1] / "supabase" / "migrations")
                            .glob("*_pnm_one_tournament_start_time_spelling.sql"))
        self.assertEqual(len(migrations), 1)
        sql = migrations[0].read_text()
        self.assertIn("before insert or update of start_time on public.venue_daily_tournaments", sql)
        self.assertIn(DAEMON._CANONICAL_TIME_RE.pattern, sql)

    def test_a_batch_collapses_two_sources_spelling_one_event(self):
        rows = [dict(venue_id=1, venue_name="Room", day_of_week="Sunday", event_date="2026-12-06",
                     start_time=DAEMON.canonical_start_time(t), buy_in=175, game_type="NLH",
                     tournament_name="Event") for t in ("4PM", "4:00 PM")]
        self.assertEqual(len(DAEMON.collapse_occurrence_duplicates(rows)), 1)


class AccuracySpotCheckTests(unittest.TestCase):
    """scripts/pnm-accuracy-spot-check.py compares source and served events."""

    @classmethod
    def setUpClass(cls):
        spec = importlib.util.spec_from_file_location(
            "pnm_accuracy_spot_check", Path(__file__).with_name("pnm-accuracy-spot-check.py"))
        cls.check = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(cls.check)

    def test_only_matching_dates_count_even_when_weekdays_and_prices_agree(self):
        canon = DAEMON.canonical_start_time
        event = {"day_of_week": "Daily", "start_time": "7PM", "buy_in": 60}
        source = self.check.source_events([event, dict(event, event_date="2026-12-07")], canon)
        self.assertEqual(source, {("2026-12-07", "7:00PM", 60)})
        served = self.check.served_events([
            dict(event, event_date="2026-12-07", start_time="7:00 PM"),
            dict(event, event_date="2026-12-14"),
            dict(event, event_date="2026-12-21", flags=["pnm_recurring_projection"]),
            dict(event, event_date="1970-01-01")], canon)
        result = self.check.compare(source, served)
        self.assertEqual(result["matched"], 1)
        self.assertEqual(len(result["not_on_source"]), 1)
        self.assertEqual(result["missing_from_directory"], [])

    def test_nothing_on_either_side_agrees(self):
        self.assertEqual(self.check.compare(set(), set())["agreement"], 1.0)


class GenericTournamentFallbackTests(unittest.TestCase):
    def test_credentials_only_use_runtime_environment(self):
        with mock.patch.dict(os.environ, {}, clear=True), mock.patch.object(
            Path, "read_text", side_effect=AssertionError("credential file read"),
        ):
            self.assertIsNone(DAEMON._load_supabase_key())
        with mock.patch.dict(os.environ, {"SUPABASE_SERVICE_ROLE_KEY": "test-runtime-key"}):
            self.assertEqual(DAEMON._load_supabase_key(), "test-runtime-key")

    @staticmethod
    def _pa_page(name: str, state: str, title: str | None = None) -> str:
        return f'''
          <html><head><title>{title or name} Poker Tournaments</title></head>
          <body><h1>{name}</h1>
          <script type="application/ld+json">{{
            "@type":"Casino", "name":{name!r},
            "address":{{"addressRegion":{state!r}}}
          }}</script></body></html>
        '''.replace("'", '"')

    @staticmethod
    def _bravo_page(name: str, state: str) -> str:
        return f'''
          <html><head><title>{name} | Bravo Poker Live</title>
          <meta property="og:title" content="{name} Poker Room"></head>
          <body><h1>{name}</h1>
          <script type="application/ld+json">{{
            "@type":"Casino", "name":{name!r},
            "address":{{"addressRegion":{state!r}}}
          }}</script></body></html>
        '''.replace("'", '"')

    @staticmethod
    def _hard_rock_current_schedule_page() -> str:
        """Trimmed from PokerAtlas' current recurring-schedule markup."""
        return '''
          <section class="tournament-schedule"><h2>Tournament Schedule</h2><ol>
            <li><a><div class="tournament"><h2><span class="name"><span>Limit Omaha 8 / Stud 8 or Better</span></span></h2>
              <div class="details"><div class="time"><span class="hour">11:00am</span><div class="days"><ul>
                <li class="">M</li><li class="">T</li><li class="active">W</li><li class="">T</li><li class="">F</li><li class="">S</li><li class="">S</li>
              </ul></div></div><div class="game"><span class="buy-in">$150</span><span class="type">O8/S8</span></div></div>
            </div></a></li>
            <li><a><div class="tournament"><h2><span class="name"><span>Deep Stack</span></span></h2>
              <div class="details"><div class="time"><span class="hour">11:00am</span><div class="days"><ul>
                <li class="">M</li><li class="">T</li><li class="">W</li><li class="active">T</li><li class="">F</li><li class="">S</li><li class="">S</li>
              </ul></div></div><div class="game"><span class="buy-in">$150</span><span class="type">NL Holdem</span></div></div>
            </div></a></li>
            <li><a><div class="tournament"><h2><span class="name"><span>Pot Limit Omaha Deep Stack</span></span></h2>
              <div class="details"><div class="time"><span class="hour">6:00pm</span><div class="days"><ul>
                <li class="">M</li><li class="">T</li><li class="active">W</li><li class="">T</li><li class="">F</li><li class="">S</li><li class="">S</li>
              </ul></div></div><div class="game"><span class="buy-in">$160</span><span class="type">PL Omaha</span></div></div>
            </div></a></li>
            <li><a><div class="tournament"><h2><span class="name"><span>NLH Quad Stack Bounty</span></span></h2>
              <div class="details"><div class="time"><span class="hour">6:00pm</span><div class="days"><ul>
                <li class="">M</li><li class="">T</li><li class="">W</li><li class="">T</li><li class="active">F</li><li class="">S</li><li class="">S</li>
              </ul></div></div><div class="game"><span class="buy-in">$200</span><span class="type">NL Holdem</span></div></div>
            </div></a></li>
          </ol></section>
        '''

    def test_pokeratlas_identity_accepts_matching_room_and_state(self):
        matched, _origins, reason = DAEMON.pokeratlas_room_page_identity(
            self._pa_page("South Point", "NV"), "South Point", "NV",
        )
        self.assertTrue(matched)
        self.assertEqual(reason, "matched")

    def test_numeric_room_identity_is_not_discarded(self):
        # The installed collector rejects actual Casino 99 pages with
        # venue_name_has_no_identity_tokens: 'casino' is generic and the
        # significant two-digit room identity was incorrectly discarded.
        page = self._pa_page("Casino 99", "CA")
        self.assertEqual(DAEMON._name_tokens("Casino 99"), {"99"})
        self.assertTrue(DAEMON.pokeratlas_room_page_identity(page, "Casino 99", "CA")[0])
        self.assertTrue(DAEMON.bravo_room_page_identity(page, "Casino 99", "CA")[0])
        self.assertTrue(DAEMON.official_website_page_identity(
            page, "Casino 99", "CA", "https://casino99chico.com/tournaments",
            "https://casino99chico.com/tournaments/",
        )[0])

    def test_numeric_identity_does_not_accept_another_room_or_state(self):
        self.assertFalse(DAEMON.pokeratlas_room_page_identity(
            self._pa_page("Casino 98", "CA"), "Casino 99", "CA",
        )[0])
        self.assertFalse(DAEMON.pokeratlas_room_page_identity(
            self._pa_page("Casino 99", "NV"), "Casino 99", "CA",
        )[0])
        self.assertFalse(DAEMON.pokeratlas_room_page_identity(
            self._pa_page("Casino 199", "CA"), "Casino 99", "CA",
        )[0])
        self.assertFalse(DAEMON.pokeratlas_room_page_identity(
            self._pa_page("Casino", "CA"), "Casino", "CA",
        )[0])

    def test_actual_numeric_room_keeps_only_exception_free_schedule(self):
        # Actual Casino 99 markup at 2026-10-10T06:18Z states excluded dates
        # for its first weekly definition without naming the excluded dates.
        # That definition cannot establish future dated occurrences.
        def block(name, price, time, active, exception=False):
            days = ''.join(f'<li class="{"active" if i in active else ""}">{d}</li>'
                           for i, d in enumerate("MTWTFSS"))
            if exception:
                days += '<li class="exception" title="Some days excluded.">with an exception</li>'
            return f'''<div class="tournament"><h2><span class="name"><span>{name}</span></span></h2>
              <span class="hour">{time}</span><div class="days"><ul>{days}</ul></div>
              <span class="buy-in">${price}</span><span class="type">NL Holdem</span></div>'''
        page = '<section class="tournament-schedule">' + ''.join([
            block("NLH", 35, "10:00am", {0, 2, 3, 5}, True),
            block("NLH Rebuy", 35, "10:00am", {1, 4}),
            block("NLH", 45, "5:00pm", {6}),
        ]) + '</section>'
        rows = DAEMON.parse_pa_html(page, "Casino 99", 52, "test",
            "https://www.pokeratlas.com/poker-room/casino-99-chico/tournaments", "CA")
        self.assertEqual([(r["day_of_week"], r["buy_in"], r["start_time"]) for r in rows],
                         [("Tuesday", 35, "10:00AM"), ("Friday", 35, "10:00AM"),
                          ("Sunday", 45, "5:00PM")])

    def test_weekly_definition_with_unresolved_exception_cannot_project_dates(self):
        page = self._hard_rock_current_schedule_page().replace(
            '</ul>', '<li class="exception" title="Some days excluded.">with an exception</li></ul>', 1,
        )
        rows = DAEMON.parse_pa_html(page, "Hard Rock", 1826, "test",
            "https://www.pokeratlas.com/poker-room/hard-rock-tampa/tournaments", "FL")
        self.assertEqual(len(rows), 3)
        self.assertFalse(any(r['game_type'] == 'Mixed' for r in rows))

    def test_pokeratlas_identity_rejects_same_state_city_collision(self):
        matched, _origins, reason = DAEMON.pokeratlas_room_page_identity(
            self._pa_page("Rivers Casino Philadelphia", "PA"),
            "Harrahs Philadelphia", "PA",
        )
        self.assertFalse(matched)
        self.assertEqual(reason, "room_name_identity_mismatch")

    @staticmethod
    def _pa_place_page(name: str, state: str, city: str, street: str = "") -> str:
        entity = {"@type": "Casino", "name": name,
                  "address": {"addressRegion": state, "addressLocality": city,
                              "streetAddress": street}}
        return (f"<html><head><title>{name} {city}, {state} Poker Tournaments</title></head>"
                f"<body><h1>{name}</h1><script type=\"application/ld+json\">{json.dumps(entity)}"
                "</script></body></html>")

    def test_apostrophes_do_not_split_a_room_name(self):
        # Binion's and Cadillac Jack's failed identity every day until 2026-11-29.
        self.assertEqual(DAEMON._name_tokens("Binion’s"), DAEMON._name_tokens("Binions"))
        matched, _o, _r = DAEMON.pokeratlas_room_page_identity(
            self._pa_place_page("Cadillac Jack's", "SD", "Deadwood"), "Cadillac Jacks", "SD")
        self.assertTrue(matched)

    def test_a_stored_page_can_prove_itself_by_place(self):
        page = self._pa_place_page("Peppermill Casino", "NV", "Reno")
        self.assertEqual(
            (True, "matched_configured_place"),
            DAEMON.pokeratlas_room_page_identity(page, "Peppermill Resort Spa Casino", "NV",
                                                 city="Reno", configured=True)[::2])
        # The same page is not enough for a guessed slug.
        self.assertFalse(DAEMON.pokeratlas_room_page_identity(
            page, "Peppermill Resort Spa Casino", "NV", city="Reno")[0])

    def test_a_room_named_only_in_common_words_proves_itself_by_place(self):
        page = self._pa_place_page("The Casino at Dania Beach", "FL", "Dania Beach")
        self.assertTrue(DAEMON.pokeratlas_room_page_identity(
            page, "The Casino", "FL", city="Dania", configured=True)[0])
        self.assertEqual(
            "venue_name_has_no_identity_tokens",
            DAEMON.pokeratlas_room_page_identity(page, "The Casino", "FL", city="Dania")[2])

    def test_a_renamed_room_at_the_same_address_is_accepted_and_another_is_not(self):
        # SA Poker Club is listed on PokerAtlas as SA Card House, same street
        # address and phone (13400 San Pedro Avenue), checked 2026-11-29.
        page = self._pa_place_page("SA Card House", "TX", "San Antonio", "13400 San Pedro Avenue")
        self.assertTrue(DAEMON.pokeratlas_room_page_identity(
            page, "SA Poker Club", "TX", city="San Antonio", configured=True,
            street_address="13400 San Pedro Avenue")[0])
        self.assertFalse(DAEMON.pokeratlas_room_page_identity(
            page, "SA Poker Club", "TX", city="San Antonio", configured=True,
            street_address="7616 Culebra Rd., Suite 117")[0])

    def test_place_never_admits_another_city_or_a_contradicting_name(self):
        # Gray Wolf Peak Casino's stored URL points at a room in Eureka.
        self.assertFalse(DAEMON.pokeratlas_room_page_identity(
            self._pa_place_page("93 Casino & Liquor", "MT", "Eureka"),
            "Gray Wolf Peak Casino", "MT", city="Missoula", configured=True)[0])
        # Two rooms in one city: the shared city word is not identity.
        self.assertFalse(DAEMON.pokeratlas_room_page_identity(
            self._pa_place_page("Rivers Casino Philadelphia", "PA", "Philadelphia"),
            "Harrahs Philadelphia", "PA", city="Philadelphia", configured=True)[0])

    def test_pokeratlas_identity_rejects_cross_state_room(self):
        matched, _origins, reason = DAEMON.pokeratlas_room_page_identity(
            self._pa_page("Bellagio", "NV"), "Del Lago Resort", "NY",
        )
        self.assertFalse(matched)
        self.assertEqual(reason, "json_ld_state_or_name_missing")

    def test_current_hard_rock_recurring_markup_yields_four_exact_rows(self):
        rows = DAEMON.parse_pa_html(
            self._hard_rock_current_schedule_page(),
            "Seminole Hard Rock Tampa", 1826, "offline-batch",
            "https://www.pokeratlas.com/poker-room/hard-rock-tampa/tournaments",
            "FL",
        )
        self.assertEqual(
            [
                (
                    row["tournament_name"], row["day_of_week"],
                    row["start_time"], row["buy_in"], row["game_type"],
                )
                for row in rows
            ],
            [
                ("Limit Omaha 8 / Stud 8 or Better", "Wednesday", "11:00AM", 150, "Mixed"),
                ("Deep Stack", "Thursday", "11:00AM", 150, "NLH"),
                ("Pot Limit Omaha Deep Stack", "Wednesday", "6:00PM", 160, "PLO"),
                ("NLH Quad Stack Bounty", "Friday", "6:00PM", 200, "NLH"),
            ],
        )
        self.assertTrue(all(row["is_recurring"] for row in rows))

    def test_only_combined_o8_s8_type_is_classified_as_mixed(self):
        self.assertEqual(DAEMON.game_from("O8/S8"), "Mixed")
        self.assertNotEqual(DAEMON.game_from("O8"), "Mixed")

    def test_yearless_past_date_is_not_rolled_into_next_year(self):
        real_datetime = DAEMON.datetime

        class FixedDatetime(real_datetime):
            @classmethod
            def now(cls, tz=None):
                return cls(2026, 10, 10, 12, 0, tzinfo=DAEMON.timezone.utc)

        with mock.patch.object(DAEMON, "datetime", FixedDatetime):
            self.assertIsNone(DAEMON.parse_date("Oct 9"))
            self.assertIsNone(DAEMON.parse_date("10/9"))
            self.assertIsNone(DAEMON.parse_date("Oct 9, 2025"))
            self.assertIsNone(DAEMON.parse_date("10/9/2025"))
            self.assertEqual(DAEMON.parse_date("Oct 11"), "2026-10-11")
            self.assertEqual(DAEMON.parse_date("Oct 9, 2027"), "2027-10-09")
            self.assertEqual(DAEMON.parse_date("10/9/2027"), "2027-10-09")

    def test_pokeratlas_schedule_response_accepts_exact_final_and_canonical_room(self):
        requested = "https://www.pokeratlas.com/poker-room/verified-room/tournaments"
        page = (
            '<link rel="canonical" href="/poker-room/verified-room">'
            '<meta property="og:url" content="https://pokeratlas.com/poker-room/'
            'verified-room/tournaments">'
        )
        self.assertEqual(
            DAEMON.pokeratlas_schedule_response_identity(requested, page, requested),
            (True, "matched"),
        )

    def test_pokeratlas_schedule_response_rejects_different_final_room(self):
        requested = "https://www.pokeratlas.com/poker-room/verified-room/tournaments"
        self.assertEqual(
            DAEMON.pokeratlas_schedule_response_identity(
                requested,
                self._pa_page("Verified Room", "NV"),
                "https://www.pokeratlas.com/poker-room/other-room/tournaments",
            ),
            (False, "final_room_path_mismatch"),
        )

    def test_pokeratlas_schedule_response_rejects_different_canonical_room(self):
        requested = "https://www.pokeratlas.com/poker-room/verified-room/tournaments"
        page = '<link rel="canonical" href="/poker-room/other-room/tournaments">'
        self.assertEqual(
            DAEMON.pokeratlas_schedule_response_identity(requested, page, requested),
            (False, "canonical_room_path_mismatch"),
        )

    def test_pokeratlas_schedule_response_rejects_missing_final_url(self):
        requested = "https://www.pokeratlas.com/poker-room/verified-room/tournaments"
        self.assertEqual(
            DAEMON.pokeratlas_schedule_response_identity(requested, "", ""),
            (False, "final_room_path_missing_or_invalid"),
        )

    def test_bravo_identity_accepts_matching_room(self):
        matched, reason = DAEMON.bravo_room_page_identity(
            self._bravo_page("South Point", "NV"), "South Point", "NV",
        )
        self.assertTrue(matched)
        self.assertEqual(reason, "matched")

    def test_bravo_identity_rejects_guessed_slug_for_another_room(self):
        matched, reason = DAEMON.bravo_room_page_identity(
            self._bravo_page("Rivers Casino Philadelphia", "PA"),
            "Harrahs Philadelphia", "PA",
        )
        self.assertFalse(matched)
        self.assertEqual(reason, "room_name_identity_mismatch")

    def test_bravo_identity_rejects_structured_cross_state_page(self):
        matched, reason = DAEMON.bravo_room_page_identity(
            self._bravo_page("South Point", "CA"), "South Point", "NV",
        )
        self.assertFalse(matched)
        self.assertEqual(reason, "structured_state_mismatch")

    def test_rejects_daytona_cash_promotion_copy(self):
        candidates = (
            "No Limit Hold'em 2AM $200 every 30 minutes Mega Money Wheel",
            "Power Hours No Limit Hold'em 11AM win $1,000 every 20 minutes",
            "Saturday 11AM $500 High Hand promotion",
            "Poker Tournament Monthly Leaderboard 7PM $750 prize",
        )
        for candidate in candidates:
            with self.subTest(candidate=candidate):
                self.assertFalse(DAEMON.is_generic_tournament_candidate(candidate))

    def test_accepts_explicitly_priced_tournament_candidate(self):
        candidate = "Friday 7:00 PM $150 Buy-In No Limit Hold'em Tournament"
        self.assertTrue(DAEMON.is_generic_tournament_candidate(candidate))

    def test_page_wide_navigation_cannot_legitimize_promotion(self):
        html = """
          <nav>Poker Tournament Schedule</nav>
          <div class="event promo-card">
            <h2>Power Hours</h2><p>No Limit Hold'em 11AM</p>
            <p>Win $1,000 every 20 minutes</p>
          </div>
        """
        rows = DAEMON.extract_html(
            html, "Daytona Beach Racing and Card Club", 2037,
            "offline-batch", "https://example.com/poker", "website", "FL",
        )
        self.assertEqual(rows, [])

    def test_semantic_event_container_produces_inferred_row(self):
        html = """
          <div class="poker-tournament event">
            Friday 7:00 PM $150 Buy-In No Limit Hold'em Tournament
          </div>
        """
        rows = DAEMON.extract_html(
            html, "Verified Room", 99, "offline-batch",
            "https://example.com/tournaments", "website", "NV",
        )
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]["buy_in"], 150)
        self.assertEqual(rows[0]["day_of_week"], "Friday")
        self.assertEqual(rows[0]["data_quality"], "scraped_inferred")

    def test_semantic_undated_container_cannot_become_daily_template(self):
        html = """
          <div class="poker-tournament event">
            11:00 AM $150 Buy-In No Limit Hold'em Tournament
          </div>
        """
        rows = DAEMON.extract_html(
            html, "Verified Room", 99, "offline-batch",
            "https://example.com/tournaments", "website", "NV",
        )
        self.assertEqual(rows, [])

    def test_semantic_explicit_daily_container_remains_recurring(self):
        html = """
          <div class="poker-tournament event">
            Daily 11:00 AM $150 Buy-In No Limit Hold'em Tournament
          </div>
        """
        rows = DAEMON.extract_html(
            html, "Verified Room", 99, "offline-batch",
            "https://example.com/tournaments", "website", "NV",
        )
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]["day_of_week"], "Daily")
        self.assertTrue(rows[0]["is_recurring"])

    def test_archived_pdf_url_cannot_create_current_daily_projection(self):
        # Trimmed from the exact SHRT 2019 PDF that produced one undated
        # template and was expanded into 14 current October 2026 rows.
        pdf_text = """
          DAY 1C • FEB 21 | 11AM DAY 1F • FEB 23 | 11AM
          DAY 2 • FEB 24 | NOON
          $360 BUY-IN • NLH (RE-ENTRY) • BIG BLIND ANTE • 25,000 STARTING UNITS
        """
        rows = DAEMON.extract_html(
            pdf_text, "Seminole Hard Rock Tampa", 1826, "offline-batch",
            "https://www.shrtpoker.com/wp-content/uploads/2019/01/"
            "SHRTPC-Event-1-360-NLH-200K_final.pdf",
            "pdf_website", "FL",
        )
        self.assertEqual(rows, [])

    def test_an_old_flyer_never_borrows_this_year_and_a_december_upload_is_not_old(self):
        from datetime import date, timedelta
        archive = DAEMON.pdf_source_has_historical_archive_year
        root = "https://example.com/wp-content/uploads/"
        self.assertTrue(archive(root + "2019/01/event.pdf", date(2027, 1, 1)))
        self.assertTrue(archive(root + "2026/03/event.pdf", date(2027, 1, 1)))
        self.assertFalse(archive(root + "2026/12/january.pdf", date(2027, 1, 1)))
        self.assertFalse(archive(root + "2026/01/event.pdf", date(2026, 10, 1)))
        self.assertTrue(archive("https://example.com/2025/event.pdf", date(2026, 10, 1)))
        # Whatever day this runs, a date 20 days ahead with no year is refused
        # from an archive, and the same date with its year is kept.
        ahead = date.today() + timedelta(days=20)
        for written, kept in ((ahead.strftime("%b %d"), 0), (ahead.strftime("%b %d, %Y"), 1)):
            rows = DAEMON.extract_html(
                f"{written} 11AM $360 BUY-IN NLH Poker Tournament", "Verified Room", 99,
                "offline-batch", root + "2019/01/event.pdf", "pdf_website", "FL",
            )
            self.assertEqual(len(rows), kept, written)

    def test_undated_pdf_candidate_cannot_become_daily_template(self):
        rows = DAEMON.extract_html(
            "11AM $360 BUY-IN NLH Tournament", "Verified Room", 99,
            "offline-batch", "https://example.com/current-schedule.pdf",
            "pdf_website", "NV",
        )
        self.assertEqual(rows, [])

    def test_explicit_historical_pdf_date_cannot_become_weekly_template(self):
        rows = DAEMON.extract_html(
            "Friday February 20, 2019 11AM $360 BUY-IN NLH Tournament",
            "Verified Room", 99, "offline-batch",
            "https://example.com/schedule.pdf", "pdf_website", "NV",
        )
        self.assertEqual(rows, [])

    def test_explicit_future_pdf_date_remains_a_dated_event(self):
        real_datetime = DAEMON.datetime

        class FixedDatetime(real_datetime):
            @classmethod
            def now(cls, tz=None):
                return cls(2026, 10, 10, 12, 0, tzinfo=DAEMON.timezone.utc)

        with mock.patch.object(DAEMON, "datetime", FixedDatetime):
            rows = DAEMON.extract_html(
                "October 11, 2026 11AM $360 BUY-IN NLH Tournament",
                "Verified Room", 99, "offline-batch",
                "https://example.com/schedule.pdf", "pdf_website", "NV",
            )
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]["event_date"], "2026-10-11")
        # day_of_week is NOT NULL in production; a dated row carries the
        # weekday of its own date (2026-10-11 is a Sunday).
        self.assertEqual(rows[0]["day_of_week"], "Sunday")
        self.assertFalse(rows[0]["is_recurring"])

    def test_future_dated_pdf_at_old_upload_path_remains_a_fact(self):
        real_datetime = DAEMON.datetime

        class FixedDatetime(real_datetime):
            @classmethod
            def now(cls, tz=None):
                return cls(2026, 10, 10, 12, 0, tzinfo=DAEMON.timezone.utc)

        with mock.patch.object(DAEMON, "datetime", FixedDatetime):
            rows = DAEMON.extract_html(
                "October 11, 2026 11AM $360 BUY-IN NLH Tournament",
                "Verified Room", 99, "offline-batch",
                "https://example.com/wp-content/uploads/2019/01/schedule.pdf",
                "pdf_website", "NV",
            )
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]["event_date"], "2026-10-11")
        # day_of_week is NOT NULL in production; a dated row carries the
        # weekday of its own date (2026-10-11 is a Sunday).
        self.assertEqual(rows[0]["day_of_week"], "Sunday")
        self.assertFalse(rows[0]["is_recurring"])

    def test_dom_json_and_truncated_names_are_rejected(self):
        artifacts = (
            "@context", "false", "true", "content", "comp-jv7a5ybk",
            "color: #ffffff", "agency_aps_iFrame", "eventAttendanceMode",
            "at-above-post addthis_tool", "font_2 wixui-rich-text__text",
            "font_7 wixui-rich-text__text", "font_8 wixui-rich-text__text",
            "em Texas Hold", "em Friday @ 7PM Hold",
            "script", "id=",
            "social-wall-stream sqs-html-content",
            "sqs-block-content window.__webpack",
            "https://championsclubtexas.com/event/5k-midweek-plo/",
            "t miss out on the Best Promotion in town, The Big Blind",
        )
        for artifact in artifacts:
            with self.subTest(artifact=artifact):
                self.assertIsNone(DAEMON.sanitize_tournament_name(artifact))

    def test_valid_entity_encoded_name_is_decoded_as_text(self):
        self.assertEqual(
            "NLH w/Rebuys & Add-On",
            DAEMON.sanitize_tournament_name("NLH w/Rebuys &amp; Add-On"),
        )
        self.assertEqual(
            "High Roller - Final",
            DAEMON.sanitize_tournament_name("High Roller &mdash; Final"),
        )

    def test_css_and_javascript_titles_are_rejected_after_bounded_decode(self):
        artifacts = (
            'text-decoration:underline;', 'font-size:14pt',
            'font-family:Arial', 'font-weight:bold', 'display:none',
            '] { color: var(--text-color--brand); } [linkColor=',
            'background-color:#fff', 'document.querySelector("table")',
            'window.addEventListener("load")',
        )
        for artifact in artifacts:
            for encoded in (artifact, artifact.replace(':', '&#58;'), artifact.replace(':', '&amp;#58;')):
                with self.subTest(encoded=encoded):
                    self.assertIsNone(DAEMON.sanitize_tournament_name(encoded))
        for name in ('Color Up', 'High Roller: $1,100', 'NLH w/Rebuys &amp; Add-On'):
            self.assertIsNotNone(DAEMON.sanitize_tournament_name(name))

    def test_explicit_artifact_is_not_replaced_with_generated_event_name(self):
        row = DAEMON.make_rec(
            "Verified Room", 99, "offline-batch", "Friday", None,
            "7:00 PM", 150, "NLH", None, None, "script",
            "https://example.com/tournaments", "website", "a" * 64,
            state="NV",
        )
        self.assertIsNone(row)

    def test_unlabelled_inferred_five_figure_buyin_is_rejected(self):
        row = DAEMON.make_rec(
            "Lucky Lady", 99, "offline-batch", "Friday", None,
            "7:00 PM", 95191, "NLH", None, None, "Friday Main Event",
            "https://example.com/tournaments", "website", "a" * 64,
            state="NV", quality="scraped_inferred", buyin_labelled=False,
        )
        self.assertIsNone(row)

    def test_labelled_clean_inferred_high_roller_is_preserved(self):
        row = DAEMON.make_rec(
            "Verified Room", 99, "offline-batch", "Friday", None,
            "7:00 PM", 10000, "NLH", None, None, "High Roller Main Event",
            "https://example.com/tournaments", "website", "a" * 64,
            state="NV", quality="scraped_inferred", buyin_labelled=True,
        )
        self.assertIsNotNone(row)
        self.assertEqual(row["buy_in"], 10000)

    def test_structured_verified_high_roller_does_not_use_blanket_ceiling(self):
        row = DAEMON.make_rec(
            "Verified Room", 99, "offline-batch", "Friday", None,
            "7:00 PM", 25000, "NLH", None, None, "Championship Event",
            "https://example.com/tournaments", "pokeratlas", "a" * 64,
            state="NV", quality="scraped_verified",
        )
        self.assertIsNotNone(row)
        self.assertEqual(row["buy_in"], 25000)

    def test_verified_pokeratlas_morning_schedule_is_preserved_with_source_identity(self):
        row = DAEMON.make_rec(
            "Horseshoe Las Vegas", 3123,
            "123e4567-e89b-42d3-a456-426614174000", "Daily", None,
            "9:00AM", 100, "NLH", None, None,
            "No Limit Hold'em 9:00AM $100 Buy In",
            "https://www.pokeratlas.com/poker-room/horseshoe-las-vegas/tournaments",
            "pokeratlas", "a" * 64, state="NV",
            quality="scraped_verified", buyin_labelled=True,
        )
        self.assertIsNotNone(row)
        self.assertEqual(row["scrape_source"], "pokeratlas")

    def test_unverified_or_spoofed_pre_ten_rows_fail_closed(self):
        valid_args = (
            "Horseshoe Las Vegas", 3123,
            "123e4567-e89b-42d3-a456-426614174000", "Daily", None,
            "9:00AM", 100, "NLH", None, None,
            "No Limit Hold'em 9:00AM $100 Buy In",
        )
        pokeratlas_url = (
            "https://www.pokeratlas.com/poker-room/"
            "horseshoe-las-vegas/tournaments"
        )
        cases = (
            (pokeratlas_url, "pokeratlas", "a" * 64, "scraped_inferred"),
            (pokeratlas_url, "cardplayer", "a" * 64, "scraped_verified"),
            ("https://example.com/tournaments", "pokeratlas", "a" * 64,
             "scraped_verified"),
            (pokeratlas_url, "pokeratlas", "0" * 64, "scraped_verified"),
        )
        for source_url, source_type, digest, quality in cases:
            with self.subTest(
                source_url=source_url, source_type=source_type, quality=quality,
            ):
                self.assertIsNone(DAEMON.make_rec(
                    *valid_args, source_url, source_type, digest,
                    state="NV", quality=quality, buyin_labelled=True,
                ))

        self.assertFalse(DAEMON.has_verified_morning_source_evidence(
            "9:00AM", pokeratlas_url, "pokeratlas", "a" * 64,
            "123e4567-e89b-42d3-a456-426614174000", "scraped_verified", 100,
            "2099-01-01T00:00:00Z",
        ))

    def test_sub_eight_rows_remain_rejected_even_when_source_verified(self):
        self.assertIsNone(DAEMON.make_rec(
            "Verified Room", 99,
            "123e4567-e89b-42d3-a456-426614174000", "Daily", None,
            "7:59AM", 100, "NLH", None, None, "Early Event",
            "https://www.pokeratlas.com/poker-room/verified-room/tournaments",
            "pokeratlas", "a" * 64, state="NV",
            quality="scraped_verified", buyin_labelled=True,
        ))

    def test_dated_daily_and_exact_weekday_share_one_public_identity(self):
        base = {
            "venue_id": 99,
            "venue_name": "Verified Room",
            "event_date": "2099-09-20",
            "start_time": "7:00 PM",
            "buy_in": 150,
            "game_type": "NLH",
            "tournament_name": "Friday Event",
            "human_verified": False,
            "data_quality": "scraped_inferred",
        }
        daily = {**base, "day_of_week": "Daily"}
        weekday = {**base, "day_of_week": "Friday"}
        self.assertEqual(DAEMON.dedup_key(daily), DAEMON.dedup_key(weekday))
        self.assertEqual(
            DAEMON.collapse_occurrence_duplicates([daily, weekday]),
            [daily],
        )

    def test_undated_recurring_weekdays_remain_distinct(self):
        base = {
            "venue_id": 99, "venue_name": "Verified Room",
            "event_date": "1970-01-01", "start_time": "7:00 PM",
            "buy_in": 150, "game_type": "NLH",
        }
        monday = {**base, "day_of_week": "Monday"}
        friday = {**base, "day_of_week": "Friday"}
        self.assertNotEqual(DAEMON.dedup_key(monday), DAEMON.dedup_key(friday))
        self.assertEqual(len(DAEMON.collapse_occurrence_duplicates([monday, friday])), 2)

    def test_undated_templates_cannot_create_calendar_dates_or_freshness(self):
        template = DAEMON.make_rec(
            "Verified Room", 99, "offline-batch", "Daily", None,
            "7:00 PM", 150, "NLH", None, None, "Daily Event",
            "https://example.com/tournaments", "website", "a" * 64, state="NV",
        )
        for row in (template, dict(template, event_date="2030-01-01",
                                  flags=["pnm_recurring_projection"], is_recurring=False)):
            with mock.patch.object(DAEMON, "sb_upsert", return_value=0) as write, mock.patch.object(
                    DAEMON, "sb_patch_venue") as stamp:
                outcome = DAEMON.flush_chunk([dict(vid=99, records=[row], found=True)], "batch")
            self.assertEqual(outcome["attempted"], 0)
            write.assert_not_called()
            stamp.assert_not_called()

    def test_dated_event_is_not_mislabeled_as_recurring_template(self):
        dated = DAEMON.make_rec(
            "Verified Room", 99, "offline-batch", "Friday", "2026-10-02",
            "7:00 PM", 150, "NLH", None, None, "Friday Event",
            "https://example.com/tournaments", "website", "a" * 64, state="NV",
        )
        recurring = DAEMON.make_rec(
            "Verified Room", 99, "offline-batch", "Friday", None,
            "7:00 PM", 150, "NLH", None, None, "Friday Weekly",
            "https://example.com/tournaments", "website", "b" * 64, state="NV",
        )
        self.assertFalse(dated["is_recurring"])
        self.assertTrue(recurring["is_recurring"])

    def test_dated_event_without_day_label_carries_its_own_weekday(self):
        # 2026-11-26 production: three inserts refused with
        # 'null value in column "day_of_week"' because a dated listing with
        # no day label was written with day_of_week=None (column is NOT NULL).
        row = DAEMON.make_rec(
            "Players Casino", 2884, "offline-batch", None, "2026-11-29",
            "12:00 PM", 180, "NLH", "Bounty", None, None,
            "https://example.com/tournaments", "website", "a" * 64, state="CA",
        )
        self.assertIsNotNone(row)
        self.assertEqual(row["day_of_week"], "Sunday")
        self.assertEqual(row["event_date"], "2026-11-29")
        self.assertFalse(row["is_recurring"])

    def test_every_make_rec_shape_has_a_non_null_day_of_week(self):
        for day in (None, "", "Daily", "Friday"):
            for event_date in (None, "", "2026-10-02"):
                with self.subTest(day=day, event_date=event_date):
                    row = DAEMON.make_rec(
                        "Verified Room", 99, "offline-batch", day, event_date,
                        "7:00 PM", 150, "NLH", None, None, "Evening Event",
                        "https://example.com/tournaments", "website", "c" * 64, state="NV",
                    )
                    self.assertIsNotNone(row)
                    self.assertTrue(row["day_of_week"])
        self.assertIsNone(DAEMON.weekday_label("1970-01-01"))
        self.assertEqual(DAEMON.weekday_label("2026-10-02"), "Friday")
        self.assertIsNone(DAEMON.weekday_label("not-a-date"))

    def test_valid_empty_requires_explicit_source_marker(self):
        self.assertTrue(DAEMON.source_confirms_valid_empty(
            '<section class="schedule no-tournaments">No events</section>',
        ))
        self.assertFalse(DAEMON.source_confirms_valid_empty(
            '<p>We do not know whether tournaments are scheduled.</p>',
        ))

    @mock.patch.object(DAEMON.time, "sleep")
    def test_identity_checked_empty_schedule_is_wired_to_venue_result(self, _sleep):
        page = self._pa_page("Verified Room", "NV").replace(
            "</body>", '''
              <section class="tournament-schedule"><h2>Tournament Schedule</h2>
                <p class="no-tournaments">
                  Bad beat! We are told that Verified Room does not currently run any poker tournaments.
                </p>
              </section>
              <table><tr class="live-tournament">
                <td>Oct 9 10:00am $300 Buy In No Limit Hold'em Tournament</td>
              </tr></table>
            </body>''',
        )
        session = mock.Mock()
        session.source_errors = 0

        def fetch_page(url, **_kwargs):
            session.last_fetch_final_url = url
            return (
                page
                if url == "https://www.pokeratlas.com/poker-room/verified-room/tournaments"
                else ""
            )

        session.fetch_page.side_effect = fetch_page
        venue = {
            "id": 99, "name": "Verified Room", "city": "Las Vegas", "state": "NV",
            "pokeratlas_slug": "verified-room",
        }
        with mock.patch.object(DAEMON, "save_evidence", return_value="offline.json"):
            result = DAEMON.scrape_venue(venue, session, "offline-batch", {}, {})
        self.assertFalse(result["found"])
        self.assertEqual(result["records"], [])
        self.assertTrue(result["valid_empty"])
        self.assertEqual(result["source"], "pokeratlas")
        self.assertEqual(
            result["primary_url"],
            "https://www.pokeratlas.com/poker-room/verified-room/tournaments",
        )

    @mock.patch.object(DAEMON.time, "sleep")
    def test_pokeratlas_redirect_to_different_room_never_writes_schedule(self, _sleep):
        page = self._pa_page("Verified Room", "NV").replace(
            "</body>", '''
              <section class="tournament-schedule">
                <div class="tournament">
                  <span class="hour">7:00pm</span>
                  <span class="name"><span>Friday Freezeout</span></span>
                  <span class="buy-in">$150</span>
                  <span class="type">No Limit Hold'em</span>
                </div>
              </section></body>
            ''',
        )

        class Session:
            source_errors = 0
            last_fetch_final_url = ""

            def note_source_error(self):
                self.source_errors += 1

            def fetch_page(self, url, **_kwargs):
                if url == "https://www.pokeratlas.com/poker-room/verified-room/tournaments":
                    self.last_fetch_final_url = (
                        "https://www.pokeratlas.com/poker-room/other-room/tournaments"
                    )
                    return page
                self.last_fetch_final_url = url
                return ""

        venue = {
            "id": 99, "name": "Verified Room", "city": "Las Vegas", "state": "NV",
            "pokeratlas_slug": "verified-room",
        }
        session = Session()
        with mock.patch.object(DAEMON, "save_evidence", return_value="offline.json"):
            result = DAEMON.scrape_venue(venue, session, "offline-batch", {}, {})
        self.assertFalse(result["found"])
        self.assertEqual(result["records"], [])
        self.assertGreaterEqual(session.source_errors, 1)

    def test_official_website_rejects_unrelated_casino_before_attribution(self):
        unrelated = """
          <html><head><title>Other Casino Poker Tournaments</title></head>
          <body><h1>Other Casino</h1><div class="poker-tournament event">
          Friday 7:00 PM $150 Buy-In No Limit Hold'em Tournament
          </div></body></html>
        """

        class Session:
            source_errors = 0
            last_fetch_status = 0
            last_fetch_final_url = ""

            def note_source_error(self):
                self.source_errors += 1

            def fetch_page(self, url, **_kwargs):
                self.last_fetch_status = 200
                self.last_fetch_final_url = url
                return unrelated if url.startswith("https://victim.test/") else ""

        venue = {
            "id": 99, "name": "Victim Casino", "city": "Las Vegas",
            "state": "NV", "website": "https://victim.test",
        }
        with mock.patch.object(DAEMON.time, "sleep"), mock.patch.object(
            DAEMON, "save_evidence", return_value="offline.json",
        ):
            result = DAEMON.scrape_venue(venue, Session(), "offline-batch", {}, {})
        self.assertFalse(result["found"])
        self.assertEqual(result["records"], [])

    def test_official_website_requires_origin_preserving_final_url(self):
        page = "<title>Victim Casino Tournaments</title><h1>Victim Casino</h1>"
        self.assertEqual(
            DAEMON.official_website_page_identity(
                page, "Victim Casino", "NV",
                "https://victim.test/poker",
                "https://other.test/poker",
            ),
            (False, "redirect_origin_mismatch"),
        )

    def test_global_same_name_rows_are_filtered_to_target_state(self):
        rows = [
            {"raw_text": "Rivers Casino Pittsburgh PA", "source_states": ["PA"]},
            {"raw_text": "Rivers Casino Wheeling WV", "source_states": ["WV"]},
        ]
        source_map = {"rivers casino": rows}
        self.assertEqual(
            DAEMON.match_global("Rivers Casino", source_map, "PA"),
            [rows[0]],
        )
        self.assertEqual(
            DAEMON.match_global("Rivers Casino", source_map, "WV"),
            [rows[1]],
        )

    def test_stateless_global_row_cannot_fan_out_to_same_name_multi_state_rooms(self):
        row = {
            "raw_text": "Rivers Casino Friday 7:00 PM $150 Buy-In",
            "source_states": [],
        }
        source_map = {"rivers casino": [row]}
        name_states = DAEMON.catalog_venue_name_states([
            {"name": "Rivers Casino", "state": "PA"},
            {"name": "Rivers Casino", "state": "WV"},
        ])

        self.assertEqual(
            DAEMON.match_global(
                "Rivers Casino", source_map, "PA", name_states,
            ),
            [],
        )
        self.assertEqual(
            DAEMON.match_global(
                "Rivers Casino", source_map, "WV", name_states,
            ),
            [],
        )


class GlobalSourceTruthTests(unittest.TestCase):
    class Session:
        def __init__(self, html, status=200, final_url=""):
            self.html = html
            self.last_fetch_status = status
            self.last_fetch_final_url = final_url
            self.source_errors = 0

        def fetch_page(self, _url, **_kwargs):
            return self.html

        def note_source_error(self):
            self.source_errors += 1

    def test_cardplayer_http_200_parser_zero_counts_source_error(self):
        session = self.Session(
            "<title>CardPlayer Poker Tournament Schedule</title><p>No rows parsed</p>",
            final_url="https://www.cardplayer.com/poker-tournaments",
        )
        with mock.patch.object(DAEMON, "save_evidence", return_value="ignored"):
            self.assertEqual(DAEMON.fetch_cardplayer(session), {})
        self.assertEqual(session.source_errors, 1)

    def test_hendonmob_unrelated_http_200_counts_source_error(self):
        session = self.Session(
            "<title>Other Casino Tournament Schedule</title>",
            final_url="https://pokerdb.thehendonmob.com/event.php",
        )
        self.assertEqual(DAEMON.fetch_hendonmob(session), {})
        self.assertEqual(session.source_errors, 1)

    def test_fixed_endpoint_404_counts_source_error(self):
        session = self.Session("", status=404)
        self.assertEqual(DAEMON.fetch_cardplayer(session), {})
        self.assertEqual(session.source_errors, 1)


class RequiredReadTests(unittest.TestCase):
    def test_primary_venue_cohort_failure_is_not_an_empty_success(self):
        DAEMON.WRITE_FAILURES = 0
        with mock.patch.object(DAEMON, "sb_get_checked", return_value=None):
            self.assertIsNone(DAEMON.load_venues())

    def test_retry_venue_cohort_failure_discards_partial_primary_rows(self):
        DAEMON.WRITE_FAILURES = 0
        primary = [{"id": 1, "name": "Room", "venue_type": "casino"}]
        with mock.patch.object(
            DAEMON, "sb_get_checked", side_effect=[primary, None],
        ):
            self.assertIsNone(DAEMON.load_venues())

    def test_missing_venue_pagination_failure_discards_partial_cohort(self):
        DAEMON.WRITE_FAILURES = 0
        venues = [{"id": 1, "name": "Room", "venue_type": "casino"}]
        full_page = [{"venue_id": 2}] * 1000
        with mock.patch.object(
            DAEMON, "sb_get_checked", side_effect=[venues, full_page, None],
        ):
            self.assertIsNone(DAEMON.load_missing_venues())


class MetricTruthTests(unittest.TestCase):
    def test_metric_failure_degrades_success_and_fails_valid_empty(self):
        success = DAEMON.classify_persisted_run(attempted=1, persisted=1)
        degraded = DAEMON.outcome_with_metric_failure(success)
        self.assertEqual(degraded["run_status"], "partial")
        self.assertIn("scraper_metrics_write_failed", degraded["status_reason"])

        empty = DAEMON.classify_persisted_run(
            attempted=0, persisted=0, valid_empty=True,
        )
        failed = DAEMON.outcome_with_metric_failure(empty)
        self.assertEqual(failed["run_status"], "failed")

    def test_persist_metric_counts_failure_for_cycle_health(self):
        DAEMON.WRITE_FAILURES = 0
        outcome = DAEMON.classify_persisted_run(attempted=1, persisted=1)
        with mock.patch.object(DAEMON, "write_scraper_metric", return_value=False):
            final, metric_failed = DAEMON.persist_scraper_metric(
                DAEMON.datetime.now(DAEMON.timezone.utc), outcome, 1, 1,
            )
        self.assertTrue(metric_failed)
        self.assertEqual(final["run_status"], "partial")
        self.assertEqual(DAEMON.WRITE_FAILURES, 1)


class EnrichmentTruthTests(unittest.TestCase):
    def setUp(self):
        DAEMON.WRITE_FAILURES = 0

    LINK = ("https://www.pokeratlas.com/poker-tournament/caesars-palace-las-vegas-100-1000am-"
            "nl-holdem-no-limit-holdem-poker-tournament?topid=100359-2026-12-01")

    def _page(self, link=None, late="Late Reg: 12:10pm", price="$100", start="10:00am"):
        block = f'<div class="late-registration">\n          {late}\n      </div>' if late else ""
        return f'''<ul><li class="crumb"><a class="current" href="{link or self.LINK}">Caesars Palace</a></li></ul>
          <div class="meta"><h1>Caesars Palace 10:00am $100 NL Holdem</h1>
          <div class="time"> <span>{start}</span> {block} </div>
          <div class="game"><span class="buy-in"> {price} No Limit Holdem </span></div></div>
          <aside>Late Reg: 11:59pm Starting Chips: 99,000</aside>'''

    def _row(self, row_id, day, **extra):
        return {"id": row_id, "event_date": day, "start_time": "10:00AM", "buy_in": 100,
                "late_registration": None,
                "best_scrape_url": self.LINK.replace("2026-12-01", day), **extra}

    def test_an_event_page_is_read_only_when_it_is_that_event(self):
        facts = DAEMON.read_pa_event_page(self._page(), self.LINK)
        self.assertEqual(facts, {"start_minutes": 600, "buy_in": 100, "late_registration": "Until 12:10 PM"})
        other = self.LINK.replace("100359", "100360")
        self.assertIsNone(DAEMON.read_pa_event_page(self._page(link=other), self.LINK))
        self.assertIsNone(DAEMON.read_pa_event_page("<h1>Just a page</h1>", self.LINK))
        self.assertIsNone(DAEMON.read_pa_event_page(self._page(late=None), self.LINK)["late_registration"])
        self.assertIsNone(DAEMON.read_pa_event_page(self._page(late="Late Reg: 9:00am"), self.LINK),
                          "a cut-off before the start is not a cut-off")
        after_midnight = DAEMON.read_pa_event_page(self._page(start="9:00pm", late="Late Reg: 12:15am"), self.LINK)
        self.assertEqual(after_midnight["late_registration"], "Until 12:15 AM")

    def test_late_registration_is_a_time_or_a_level_never_a_fragment(self):
        for raw, expected in {
            "12:10pm": "Until 12:10 PM", "Until 8:45 PM": "Until 8:45 PM", "7 PM": "Until 7:00 PM",
            "Late Reg: Level 8": "Until Level 8", "End of Level 9": "Until The End Of Level 9",
        }.items():
            self.assertEqual(DAEMON.clean_late_registration(raw), expected)
        for junk in ("ISTRATION", "is available through the", ". 2PM Re-Entry allowed (Up to",
                     "istration &amp; Re-Entry Until", "1 hour", "7:15PM :15 PM 20", "", None):
            self.assertIsNone(DAEMON.clean_late_registration(junk), junk)

    def test_each_calendar_row_keeps_its_own_event_link(self):
        rows = DAEMON.parse_pa_calendar(WYNN_CALENDAR_PAGE, "Wynn Las Vegas", 42, "batch", WYNN_URL,
                                        "NV", today=CALENDAR_TODAY)
        self.assertTrue(rows)
        for row in rows:
            self.assertTrue(DAEMON.pa_detail_event_key(row["best_scrape_url"]), row["best_scrape_url"])
            self.assertEqual(row["source_url"], WYNN_URL)

    def test_a_new_date_takes_the_saved_cut_off_and_another_price_never_does(self):
        # Event 100359 is due for its weekly re-read when ordinal % 7 matches.
        today = next(d for d in (DAEMON.date(2026, 12, 1) + DAEMON.timedelta(days=n) for n in range(7))
                     if d.toordinal() % 7 != 100359 % 7)
        rows = [self._row("a", "2026-12-08", late_registration="Until 12:10 PM"),
                self._row("b", "2026-12-15"), self._row("c", "2026-12-15", buy_in=200)]
        fills, reads = DAEMON.plan_late_registration(rows, today)
        self.assertEqual(fills, [("b", "Until 12:10 PM")])
        self.assertEqual([[r["id"] for r in g] for g in reads], [["c"]])
        due = next(d for d in (today + DAEMON.timedelta(days=n) for n in range(7)) if d.toordinal() % 7 == 100359 % 7)
        fills, reads = DAEMON.plan_late_registration(rows[:2], due)
        self.assertEqual((fills, len(reads)), ([], 1), "a saved cut-off is checked again every week")

    def _run_pass(self, rows, pages):
        saved = {}
        class Session:
            def connect(self): return True
            ensure_connected = connect
            def disconnect(self): pass
            def fetch_page(self, url, **_kw): return pages(url)
        with mock.patch.object(DAEMON, "sb_get_checked", return_value=rows), \
                mock.patch.object(DAEMON, "DaemonSessionManager", Session), \
                mock.patch.object(DAEMON.time, "sleep"), \
                mock.patch.object(DAEMON, "sb_patch_exact_row",
                                  side_effect=lambda _t, i, p: saved.update({i: p["late_registration"]}) or True):
            return DAEMON.run_enrichment_pass(), saved

    def test_the_pass_saves_the_cut_off_to_every_date_of_that_event(self):
        ok, saved = self._run_pass([self._row("a", "2026-12-08"), self._row("b", "2026-12-15")],
                                   lambda url: self._page(link=url))
        self.assertTrue(ok)
        self.assertEqual(saved, {"a": "Until 12:10 PM", "b": "Until 12:10 PM"})

    def test_a_pass_that_recognises_no_page_is_a_failure(self):
        rows = [self._row(str(n), "2026-12-08",
                          best_scrape_url=self.LINK.replace("100359", str(200000 + n))) for n in range(20)]
        ok, saved = self._run_pass(rows, lambda _url: "<html>new layout</html>")
        self.assertFalse(ok)
        self.assertEqual(saved, {})
        self.assertEqual(DAEMON.WRITE_FAILURES, 1)

    def test_enrichment_patch_requires_exact_returned_identity(self):
        class Response:
            status = 200

            def __enter__(self):
                return self

            def __exit__(self, *_args):
                return False

            def read(self):
                return b"[]"

        with mock.patch.object(
            DAEMON.urllib.request, "urlopen", return_value=Response(),
        ):
            self.assertFalse(DAEMON.sb_patch_exact_row(
                "venue_daily_tournaments", "event-a", {"starting_stack": 30000},
            ))
        self.assertEqual(DAEMON.WRITE_FAILURES, 1)

    def test_enrichment_source_has_no_venue_wide_detail_merge(self):
        source = Path(DAEMON.__file__).read_text()
        self.assertNotIn("venue_enrichment", source)


class PatchRetryTests(unittest.TestCase):
    class _Response:
        status = 204

        def __enter__(self):
            return self

        def __exit__(self, *_args):
            return False

    def setUp(self):
        DAEMON.WRITE_FAILURES = 0

    @mock.patch.object(DAEMON.time, "sleep")
    def test_retries_statement_timeout_without_recording_terminal_failure(self, sleep):
        timeout = urllib.error.HTTPError(
            "https://example.test", 500, "Internal Server Error", {},
            io.BytesIO(b'{"code":"57014","message":"canceling statement due to statement timeout"}'),
        )
        with mock.patch.object(
            DAEMON.urllib.request,
            "urlopen",
            side_effect=[timeout, self._Response()],
        ) as urlopen:
            self.assertTrue(DAEMON.sb_patch_rows("example", "?id=eq.1", {"active": False}))

        self.assertEqual(urlopen.call_count, 2)
        sleep.assert_called_once_with(2)
        self.assertEqual(DAEMON.WRITE_FAILURES, 0)

    def test_a_venue_save_survives_one_slow_database_answer(self):
        # 2026-12-31: two rooms lost their nightly stamp to one timeout each.
        accepted = mock.MagicMock()
        accepted.__enter__.return_value.status = 204
        with mock.patch.object(DAEMON.urllib.request, "urlopen", side_effect=[TimeoutError("timed out"), accepted]) as send, \
                mock.patch.object(DAEMON.time, "sleep"), mock.patch.object(DAEMON, "WRITE_FAILURES", 0):
            self.assertTrue(DAEMON.sb_patch_venue(3082, {"scrape_status": "complete"}))
            self.assertEqual((send.call_count, DAEMON.WRITE_FAILURES), (2, 0))

    def test_deterministic_contract_error_fails_without_retry(self):
        bad_request = urllib.error.HTTPError(
            "https://example.test", 400, "Bad Request", {},
            io.BytesIO(b'{"code":"PGRST102","message":"invalid json"}'),
        )
        with mock.patch.object(
            DAEMON.urllib.request,
            "urlopen",
            side_effect=bad_request,
        ) as urlopen:
            self.assertFalse(DAEMON.sb_patch_rows("example", "?id=eq.1", {"active": False}))

        self.assertEqual(urlopen.call_count, 1)
        self.assertEqual(DAEMON.WRITE_FAILURES, 1)

    def test_stale_cleanup_patches_only_exact_old_row_ids(self):
        rows = [
            {"id": "00000000-0000-0000-0000-000000000010", "scrape_batch_id": "old", "last_scraped": "2000-01-01T00:00:00+00:00"},
            {"id": "00000000-0000-0000-0000-000000000011", "scrape_batch_id": "current", "last_scraped": "2000-01-01T00:00:00+00:00"},
            {"id": "00000000-0000-0000-0000-000000000012", "scrape_batch_id": None, "last_scraped": None},
            {"id": "00000000-0000-0000-0000-000000000013", "scrape_batch_id": "recent", "last_scraped": "2099-01-01T00:00:00+00:00"},
        ]
        with mock.patch.object(DAEMON, "sb_get_checked", return_value=rows), mock.patch.object(
            DAEMON, "sb_patch_rows", return_value=True,
        ) as patch_rows:
            self.assertTrue(DAEMON.deactivate_stale_rows(3410, "current"))

        patch_rows.assert_called_once_with(
            "venue_daily_tournaments",
            "?id=in.(00000000-0000-0000-0000-000000000010,00000000-0000-0000-0000-000000000012)&is_active=eq.true",
            {"is_active": False},
        )

    def test_past_event_sweep_uses_bounded_exact_id_updates(self):
        row_id = "10000000-0000-0000-0000-000000000001"
        row = {"id": row_id, "event_date": "2000-01-01", "timezone": "America/New_York"}
        with mock.patch.object(
            DAEMON, "sb_get_checked", side_effect=[[row], []],
        ), mock.patch.object(DAEMON, "sb_patch_rows", return_value=True) as patch_rows:
            self.assertTrue(DAEMON.deactivate_past_events(max_rows=2))

        patch_rows.assert_called_once_with(
            "venue_daily_tournaments",
            f"?id=in.({row_id})&is_active=eq.true",
            {"is_active": False},
        )

    def test_recurring_freshness_sweep_uses_exact_ids(self):
        row_id = "20000000-0000-0000-0000-000000000001"
        with mock.patch.object(
            DAEMON, "sb_get_checked",
            side_effect=[[], [], [], [], [], [], [{"id": row_id}]],
        ) as get_rows, mock.patch.object(
            DAEMON, "sb_patch_rows", return_value=True,
        ) as patch_rows:
            self.assertTrue(DAEMON.deactivate_stale_recurring_projections())

        self.assertEqual(get_rows.call_count, 7)
        patch_rows.assert_called_once()
        table, where, change = patch_rows.call_args.args
        self.assertEqual(table, "venue_daily_tournaments")
        self.assertIn(f"id=in.({row_id})&is_active=eq.true", where)
        self.assertIn("flags=cs.", where)
        self.assertIn("pnm_recurring_projection", where)
        self.assertIn("human_verified=not.is.true", where)
        self.assertNotIn("last_scraped", where)
        self.assertEqual(change, {"is_active": False, "data_quality": "stale"})


class SessionTruthTests(unittest.TestCase):
    class _Response:
        def __init__(self, status, html="", body=b""):
            self.status = status
            self.html_content = html
            self.body = body

    def _assert_finished_connect_cannot_be_killed(self, failed):
        """cancel() cannot recall a callback the timer has already dispatched."""
        import sys, types
        fetchers = types.ModuleType("scrapling.fetchers")
        fetchers.AsyncStealthySession = mock.Mock()
        timers = []

        class _DispatchedTimer:
            def __init__(self, interval, function, args=()):
                self.function, self.args = function, args
                self.cancelled = False
                timers.append(self)
            def start(self):
                pass
            def cancel(self):
                self.cancelled = True

        manager = DAEMON.DaemonSessionManager()
        def finish_start(coro, timeout=120):
            coro.close()
            if failed:
                raise TimeoutError()
            return mock.Mock()

        with (
            mock.patch.dict(sys.modules, {"scrapling": types.ModuleType("scrapling"),
                                          "scrapling.fetchers": fetchers}),
            mock.patch.object(DAEMON, "_browser_heal", None),
            mock.patch.object(DAEMON, "_kill_zombie_browsers"),
            mock.patch.object(DAEMON, "_network_available", return_value=True),
            mock.patch.object(DAEMON.threading, "Timer", _DispatchedTimer),
            mock.patch.object(DAEMON, "_hard_kill_on_hang") as hard_kill,
            mock.patch.object(manager, "_await", side_effect=finish_start),
        ):
            self.assertEqual(manager.connect(), not failed)
            self.assertEqual(len(timers), 1)
            self.assertTrue(timers[0].cancelled)
            # The callback was dispatched before cancel and resumes afterwards.
            timers[0].function(*timers[0].args)
            hard_kill.assert_not_called()

    def test_completed_connect_retires_an_already_dispatched_deadline(self):
        self._assert_finished_connect_cannot_be_killed(failed=False)

    def test_failed_connect_retires_an_already_dispatched_deadline(self):
        self._assert_finished_connect_cannot_be_killed(failed=True)

    def test_a_stalled_connect_still_exits_at_its_real_hard_deadline(self):
        import subprocess, sys, textwrap
        child = textwrap.dedent("""
            import sys, threading, types
            from unittest import mock
            from test_tournament_schedule_daemon import DAEMON
            fetchers = types.ModuleType("scrapling.fetchers")
            fetchers.AsyncStealthySession = mock.Mock()
            sys.modules["scrapling"] = types.ModuleType("scrapling")
            sys.modules["scrapling.fetchers"] = fetchers
            DAEMON._browser_heal = None
            DAEMON._kill_zombie_browsers = lambda: None
            DAEMON._network_available = lambda: True
            DAEMON.CONNECT_TIMEOUT_SECONDS = 0.05
            DAEMON.CONNECT_HARD_KILL_GRACE_SECONDS = 0
            manager = DAEMON.DaemonSessionManager()
            def never_returns(coro, timeout=120):
                coro.close()
                threading.Event().wait(30)
            manager._await = never_returns
            manager.connect()
            raise AssertionError("a stalled connect returned")
        """)
        result = subprocess.run(
            [sys.executable, "-c", child], cwd=MODULE_PATH.parent,
            capture_output=True, text=True, timeout=5,
        )
        self.assertEqual(result.returncode, 1, result.stdout + result.stderr)
        self.assertIn("HARD KILL: connect() did not return", result.stdout)

    def test_slow_browser_start_is_a_logged_retry_not_a_silent_hard_kill(self):
        """2026-11-13: the 90s hard-kill timer raced the 90s start timeout and
        killed the process (daemon_exited_1) instead of retrying."""
        import sys, types
        fetchers = types.ModuleType("scrapling.fetchers")
        fetchers.AsyncStealthySession = mock.Mock()
        timers = []

        class _Timer:
            def __init__(self, interval, function, args=()):
                self.interval, self.function, self.args = interval, function, args
                self.daemon = False
                self.cancelled = False
                timers.append(self)
            def start(self):
                pass
            def cancel(self):
                self.cancelled = True

        manager = DAEMON.DaemonSessionManager()
        lines = []
        def _timeout(coro, timeout=120):
            coro.close()
            self.assertEqual(timeout, DAEMON.CONNECT_TIMEOUT_SECONDS)
            raise TimeoutError()
        with mock.patch.dict(sys.modules, {"scrapling": types.ModuleType("scrapling"),
                                           "scrapling.fetchers": fetchers}), \
             mock.patch.object(DAEMON, "_browser_heal", None), \
             mock.patch.object(DAEMON, "_kill_zombie_browsers") as kill, \
             mock.patch.object(DAEMON, "_network_available", return_value=True), \
             mock.patch.object(DAEMON.threading, "Timer", _Timer), \
             mock.patch.object(DAEMON, "log", side_effect=lines.append), \
             mock.patch.object(manager, "_await", side_effect=_timeout):
            self.assertFalse(manager.connect())
        self.assertEqual(len(timers), 1)
        self.assertGreater(timers[0].interval, DAEMON.CONNECT_TIMEOUT_SECONDS)
        self.assertTrue(timers[0].cancelled)
        self.assertTrue(any("start failed: no session within" in line for line in lines))
        self.assertGreaterEqual(kill.call_count, 2)

    def test_timed_out_await_cancels_the_abandoned_coroutine(self):
        import asyncio, threading
        cancelled = threading.Event()
        async def _slow():
            try:
                await asyncio.sleep(30)
            except asyncio.CancelledError:
                cancelled.set()
                raise
        manager = DAEMON.DaemonSessionManager()
        with self.assertRaises(TimeoutError):
            manager._await(_slow(), timeout=0.05)
        self.assertTrue(cancelled.wait(2))
        manager._loop.call_soon_threadsafe(manager._loop.stop)

    def test_hard_kill_says_why_before_it_exits(self):
        lines = []
        with mock.patch.object(DAEMON, "log", side_effect=lines.append), \
             mock.patch.object(DAEMON, "_kill_zombie_browsers") as kill, \
             mock.patch.object(DAEMON.os, "_exit") as exit_:
            DAEMON._hard_kill_on_hang("connect() did not return 150s after it started")
        exit_.assert_called_once_with(1)
        kill.assert_called_once()
        self.assertTrue(any("HARD KILL: connect() did not return" in line for line in lines))

    def test_access_blocks_count_as_errors_but_guessed_404s_do_not(self):
        manager = DAEMON.DaemonSessionManager()
        manager.session = mock.Mock()
        manager.session.fetch.return_value = object()
        with mock.patch.object(
            manager, "_await",
            side_effect=[self._Response(404), self._Response(403)],
        ):
            self.assertEqual(manager.fetch_page("https://example.test/missing"), "")
            self.assertEqual(manager.source_errors, 0)
            self.assertEqual(manager.fetch_page("https://example.test/blocked"), "")
            self.assertEqual(manager.source_errors, 1)
            self.assertEqual(manager.fetch_attempts, 2)

    def test_http_200_empty_body_is_rejected_and_counted(self):
        manager = DAEMON.DaemonSessionManager()
        manager.session = mock.Mock()
        manager.session.fetch.return_value = object()
        with mock.patch.object(manager, "_await", return_value=self._Response(200, "   ")):
            self.assertEqual(manager.fetch_page("https://example.test/empty"), "")
        self.assertEqual(manager.source_errors, 1)
        self.assertEqual(manager.consecutive_fetch_failures, 1)

    def test_http_200_challenge_is_counted_and_never_returned_as_evidence(self):
        manager = DAEMON.DaemonSessionManager()
        manager.session = mock.Mock()
        manager.session.fetch.return_value = object()
        challenge = "<html><title>Just a moment...</title><div id='cf-chl-widget'></div></html>"
        with mock.patch.object(manager, "_await", return_value=self._Response(200, challenge)), mock.patch.object(
            manager, "connect", return_value=False,
        ):
            self.assertEqual(manager.fetch_page("https://example.test/challenge"), "")
        self.assertEqual(manager.source_errors, 1)
        self.assertEqual(manager.fetch_attempts, 1)

    def test_valid_page_with_cloudflare_instrumentation_is_not_a_challenge(self):
        manager = DAEMON.DaemonSessionManager()
        manager.session = mock.Mock()
        manager.session.fetch.return_value = object()
        page = '''
          <html><head><title>Verified Room Poker Tournaments</title></head>
          <body><main><h1>Verified Room</h1>
            <section class="tournament-schedule">
              <div class="tournament"><span class="hour">7:00pm</span>
                <span class="buy-in">$150</span><span class="type">NL Holdem</span>
              </div>
            </section>
          </main><script src="/cdn-cgi/challenge-platform/scripts/jsd/main.js"></script>
          </body></html>
        '''
        with mock.patch.object(
            manager, "_await", return_value=self._Response(200, page),
        ), mock.patch.object(
            manager, "connect", side_effect=AssertionError("valid page retried"),
        ):
            self.assertEqual(manager.fetch_page("https://example.test/schedule"), page)
        self.assertEqual(manager.source_errors, 0)
        self.assertEqual(manager.fetch_attempts, 1)

    def test_challenge_retry_must_return_real_nonempty_html(self):
        manager = DAEMON.DaemonSessionManager()
        manager.session = mock.Mock()
        manager.session.fetch.return_value = object()
        responses = [
            self._Response(200, "<title>Security verification</title>"),
            self._Response(200, "<html><h1>Verified tournament schedule</h1></html>"),
        ]
        with mock.patch.object(manager, "_await", side_effect=responses), mock.patch.object(
            manager, "connect", return_value=True,
        ):
            html = manager.fetch_page("https://example.test/recovered")
        self.assertIn("Verified tournament schedule", html)
        self.assertEqual(manager.source_errors, 1)
        self.assertEqual(manager.fetch_attempts, 2)
        self.assertEqual(manager.consecutive_fetch_failures, 0)


class PdfTruthTests(unittest.TestCase):
    class _Response:
        def __init__(self, body):
            self.body = body

        def read(self):
            return self.body

        def __enter__(self):
            return self

        def __exit__(self, *_args):
            return False

    def test_pdf_network_error_is_counted(self):
        session = mock.Mock()
        with mock.patch.object(DAEMON, "PDF_OK", True), mock.patch.object(
            DAEMON.urllib.request, "urlopen", side_effect=OSError("network down"),
        ):
            self.assertEqual(DAEMON.extract_pdf("https://example.test/schedule.pdf", session), "")
        session.note_source_error.assert_called_once_with()

    def test_pdf_parser_error_is_counted(self):
        session = mock.Mock()
        parser = mock.Mock()
        parser.open.side_effect = ValueError("malformed PDF")
        with mock.patch.object(DAEMON, "PDF_OK", True), mock.patch.object(
            DAEMON.urllib.request, "urlopen", return_value=self._Response(b"%PDF-invalid"),
        ), mock.patch.object(DAEMON, "pdfplumber", parser, create=True):
            self.assertEqual(DAEMON.extract_pdf("https://example.test/schedule.pdf", session), "")
        session.note_source_error.assert_called_once_with()


class DryRunTruthTests(unittest.TestCase):
    def test_clean_source_evidence_is_success(self):
        outcome = DAEMON.classify_dry_run_cycle(
            records_observed=3, venues_processed=1, valid_empty_venues=0,
            source_errors=0, venue_exceptions=0,
        )
        self.assertEqual(outcome["run_status"], "success")

    def test_source_error_fails_even_when_some_evidence_was_found(self):
        outcome = DAEMON.classify_dry_run_cycle(
            records_observed=3, venues_processed=1, valid_empty_venues=0,
            source_errors=1, venue_exceptions=0,
        )
        self.assertEqual(outcome["run_status"], "partial")

    def test_venue_exception_fails_even_when_some_evidence_was_found(self):
        outcome = DAEMON.classify_dry_run_cycle(
            records_observed=1, venues_processed=2, valid_empty_venues=0,
            source_errors=0, venue_exceptions=1,
        )
        self.assertEqual(outcome["run_status"], "partial")

    def test_zero_evidence_is_failure_without_explicit_valid_empty(self):
        outcome = DAEMON.classify_dry_run_cycle(
            records_observed=0, venues_processed=1, valid_empty_venues=0,
            source_errors=0, venue_exceptions=0,
        )
        self.assertEqual(outcome["run_status"], "failed")
        self.assertEqual(outcome["status_reason"], "dry_run_zero_source_evidence")

    def test_zero_evidence_can_be_valid_empty_only_for_every_venue(self):
        outcome = DAEMON.classify_dry_run_cycle(
            records_observed=0, venues_processed=2, valid_empty_venues=2,
            source_errors=0, venue_exceptions=0,
        )
        self.assertEqual(outcome["run_status"], "valid_empty")


class HeartbeatTruthTests(unittest.TestCase):
    def test_main_refreshes_progress_heartbeat_before_and_during_venue_loop(self):
        source = MODULE_PATH.read_text(encoding="utf-8")
        self.assertIn(
            "carrying forward the prior PID/status during that window",
            source,
        )
        self.assertGreaterEqual(source.count('run_status="progress"'), 5)

    def test_heartbeat_persists_accumulated_source_error_counts(self):
        with tempfile.TemporaryDirectory() as temp_dir, mock.patch.object(
            DAEMON, "LOG_DIR", Path(temp_dir),
        ):
            DAEMON.write_heartbeat(
                4, 25, 8, "batch", source_errors=3, venue_exceptions=2,
            )
            payload = json.loads((Path(temp_dir) / "heartbeat.json").read_text())
        self.assertEqual(payload["source_errors"], 3)
        self.assertEqual(payload["venue_exceptions"], 2)


class ConfirmedEmptyPersistenceTests(unittest.TestCase):
    """A source-confirmed empty schedule is a current read, not silence.

    Regression for venue 1828 (Lodge Austin): PokerAtlas returned its explicit
    "does not currently run any poker tournaments" marker every day from
    2026-09-13 to 2026-11-27, the daemon recognised it, and nothing was
    written, so the public page kept the 2026-09-06 freshness stamp.
    """

    PA_URL = "https://www.pokeratlas.com/poker-room/lodge-card-club-austin-round-rock/tournaments"

    def _empty(self, **extra):
        result = {"name": "Lodge Poker Club", "vid": 1828, "found": False,
                  "records": [], "valid_empty": True,
                  "primary_url": self.PA_URL, "source": "pokeratlas"}
        result.update(extra)
        return result

    def test_valid_empty_venue_is_stamped_even_when_chunk_has_no_rows(self):
        with mock.patch.object(DAEMON, "sb_patch_venue", return_value=True) as patch_venue, \
                mock.patch.object(DAEMON, "deactivate_stale_rows", return_value=True) as retire, \
                mock.patch.object(DAEMON, "sb_upsert") as upsert:
            outcome = DAEMON.flush_chunk([self._empty()], "batch-1")

        upsert.assert_not_called()
        self.assertEqual(outcome["confirmed_empty_venues"], 1)
        self.assertEqual(outcome["persisted"], 0)
        vid, patch = patch_venue.call_args.args
        self.assertEqual(vid, 1828)
        self.assertEqual(patch["scrape_status"], "no_tournaments")
        self.assertEqual(patch["schedule_scrape_url"], self.PA_URL)
        self.assertEqual(patch["scrape_source"], "pokeratlas")
        self.assertEqual(patch["schedule_last_scraped_at"], patch["last_scraped_at"])
        self.assertNotIn("has_tournaments", patch)
        retire.assert_called_once_with(1828, "batch-1", superseded_sources=())

    def test_failed_read_is_never_stamped_fresh_or_retired(self):
        failed = self._empty(valid_empty=False, primary_url="", source="")
        with mock.patch.object(DAEMON, "sb_patch_venue", return_value=True) as patch_venue, \
                mock.patch.object(DAEMON, "sb_insert_audit_rows", return_value=True), \
                mock.patch.object(DAEMON, "deactivate_stale_rows", return_value=True) as retire:
            outcome = DAEMON.flush_chunk([failed], "batch-1")

        # The failure is recorded, but no success stamp is written.
        patch_venue.assert_called_once_with(1828, {"scrape_status": "error"})
        retire.assert_not_called()
        self.assertEqual(outcome["confirmed_empty_venues"], 0)

    def test_venue_with_rows_is_not_treated_as_empty(self):
        found = self._empty(found=True, valid_empty=False,
                            records=[{"venue_id": 1828}])
        self.assertEqual(DAEMON.persist_confirmed_empty_schedules([found], "b"), 0)

    def test_rejected_patch_does_not_retire_rows(self):
        with mock.patch.object(DAEMON, "sb_patch_venue", return_value=False), \
                mock.patch.object(DAEMON, "deactivate_stale_rows") as retire:
            self.assertEqual(DAEMON.persist_confirmed_empty_schedules([self._empty()], "b"), 0)
        retire.assert_not_called()


# Trimmed from the saved PokerAtlas page for Lodge Card Club Austin (venue
# 1828), the only saved copy of PokerAtlas' empty-schedule markup. Reviews,
# member names, phone, street address, tokens and scripts are removed; the
# head identity, the room heading, the calendar and the schedule section are
# kept as served.
LODGE_EMPTY_PAGE = """
<html><head><title>Lodge Austin Round Rock, TX Poker Tournaments</title>
<link rel="canonical" href="https://www.pokeratlas.com/poker-room/lodge-card-club-austin-round-rock/tournaments">
<script type="application/ld+json">{"@context": "https://schema.org", "@type": "Casino",
 "@id": "https://thelodgepokerclub.com/austin/", "name": "Lodge Card Club Austin",
 "url": "https://thelodgepokerclub.com/austin/",
 "address": {"@type": "PostalAddress", "addressLocality": "Round Rock", "addressRegion": "TX",
             "addressCountry": "United States"}}</script>
</head><body><main><header><div class="venue-header temporarily-closed"><div class="primary">
  <div class="main-info"><div class="venue-name"><h1>
    <span class="current-name">Lodge Card Club Austin</span>
  </h1></div></div></div></div>
<nav class="venue-nav tournaments"><a class="tournaments nav-link" id="tournaments-tab"
  href="/poker-room/lodge-card-club-austin-round-rock/tournaments"><div class="nav-wrapper">
  <span class="nav-label">Tournaments</span></div></a></nav></header>
<section class="tournament-calendar"><h2>Tournament Calendar</h2>
  <div class="simple-calendar"><div class="calendar-heading">
    <span class="calendar-title">April 2026</span></div>
  <table class="table table-striped"><tbody><tr>
    <td class="day wday-0 future current-month">19</td>
    <td class="day wday-1 future current-month">20</td>
  </tr></tbody></table>
  <div class="popover-container"><div class="popover-body"><div class="popover-close"></div></div></div></div>
</section><section class="tournament-schedule"><h2>Tournament Schedule</h2>
  <p class="no-tournaments">
    Bad beat! We are told that Lodge Austin does not currently run any poker tournaments.
      Find other <a href="/poker-tournaments/texas/upcoming">nearby poker tournaments here</a>.
    Have a question about Lodge Austin?
    <a href="/table-talk">Ask our community!</a>
  </p>
</section></main><aside class="sidebar"><section class="panel live-info-panel">
  <h2 class="panel-header">Games in Progress</h2></section></aside></body></html>
"""

LODGE_URL = "https://www.pokeratlas.com/poker-room/lodge-card-club-austin-round-rock/tournaments"


def _pa_block(name, hour, price, active=(4,)):
    days = "".join(
        f'<li class="{"active" if i in active else ""}">{d}</li>'
        for i, d in enumerate("MTWTFSS")
    )
    return (
        f'<li><a><div class="tournament"><h2><span class="name"><span>{name}</span></span></h2>'
        f'<div class="details"><div class="time"><span class="hour">{hour}</span>'
        f'<div class="days"><ul>{days}</ul></div></div>'
        f'<div class="game"><span class="buy-in">${price}</span>'
        f'<span class="type">NL Holdem</span></div></div></div></a></li>'
    )


class ConfirmedEmptyMarkerTests(unittest.TestCase):
    """A confirmed empty needs PokerAtlas' own statement about this room.

    2026-11-28 audit: 222 of 446 rooms were "confirmed empty" daily, among
    them Wynn, The Venetian, The Bicycle Casino, Thunder Valley and WinStar.
    The old rule matched a ``no-tournaments`` class anywhere in the page.
    """

    def test_saved_lodge_page_is_a_real_room_owned_empty_statement(self):
        self.assertEqual(
            DAEMON.pokeratlas_schedule_confirms_empty(LODGE_EMPTY_PAGE, "Lodge Poker Club"),
            (True, "matched"),
        )
        ok, _origins, reason = DAEMON.pokeratlas_room_page_identity(
            LODGE_EMPTY_PAGE, "Lodge Card Club Austin", "TX",
        )
        self.assertTrue(ok, reason)
        self.assertEqual(
            DAEMON.pokeratlas_schedule_response_identity(LODGE_URL, LODGE_EMPTY_PAGE, LODGE_URL),
            (True, "matched"),
        )

    def test_marker_naming_another_room_is_not_this_rooms_empty(self):
        page = LODGE_EMPTY_PAGE.replace(
            "We are told that Lodge Austin", "We are told that Golden Spur Saloon",
        )
        self.assertEqual(
            DAEMON.pokeratlas_schedule_confirms_empty(page, "Lodge Poker Club"),
            (False, "empty_marker_names_another_room"),
        )

    def test_a_room_named_only_in_common_words_can_be_confirmed_empty(self):
        # "We are told that The D does not currently run any poker tournaments"
        # used to read as naming another room: "The D" has no identity token.
        page = LODGE_EMPTY_PAGE.replace("We are told that Lodge Austin", "We are told that The D")
        self.assertEqual(DAEMON.pokeratlas_schedule_confirms_empty(page, "The D"),
                         (True, "matched_full_name"))
        self.assertEqual(DAEMON.pokeratlas_schedule_confirms_empty(page, "The Dunes"),
                         (False, "empty_marker_names_another_room"))

    def test_no_daily_recurring_schedule_marker_confirms_empty_including_initials(self):
        # PokerAtlas' second explicit empty-schedule copy ("Although <room> does
        # not have a daily (recurring) tournament schedule, it does host some
        # tournaments.") used to log empty_marker_text_unrecognized and leave
        # rooms like Moneymaker Social Club and West Texas Card House ("WTCH")
        # stuck in scrape_status = 'error' when the calendar was empty.
        page = LODGE_EMPTY_PAGE.replace(
            "We are told that Lodge Austin does not currently run any poker tournaments.",
            "Although Moneymaker does not have a daily (recurring) tournament schedule, "
            "it does host some tournaments. See the \"Upcoming Tournaments\" list on this page.",
        )
        self.assertEqual(
            DAEMON.pokeratlas_schedule_confirms_empty(page, "Moneymaker Social Club"),
            (True, "matched_no_recurring"),
        )
        self.assertEqual(
            DAEMON.pokeratlas_schedule_confirms_empty(page, "Other Room Casino"),
            (False, "empty_marker_names_another_room"),
        )
        wtch_page = LODGE_EMPTY_PAGE.replace(
            "We are told that Lodge Austin does not currently run any poker tournaments.",
            "Although WTCH does not have a daily (recurring) tournament schedule, "
            "it does host some tournaments.",
        )
        self.assertEqual(
            DAEMON.pokeratlas_schedule_confirms_empty(wtch_page, "West Texas Card House"),
            (True, "matched_no_recurring"),
        )
        self.assertEqual(
            DAEMON.pokeratlas_schedule_confirms_empty(wtch_page, "Lodge Poker Club"),
            (False, "empty_marker_names_another_room"),
        )

    def test_marker_outside_the_schedule_section_does_not_count(self):
        page = LODGE_EMPTY_PAGE.replace(
            '<p class="no-tournaments">', '<p class="schedule-note">', 1,
        ).replace(
            '<div class="popover-close"></div>',
            '<div class="popover-close"></div><p class="no-tournaments">'
            'We are told that Lodge Austin does not currently run any poker tournaments.</p>',
        )
        self.assertFalse(DAEMON.pokeratlas_schedule_confirms_empty(page, "Lodge Poker Club")[0])

    def test_generic_or_blocked_page_with_the_class_is_never_empty(self):
        for page in (
            '<html><title>Poker Rooms</title><p class="no-tournaments">'
            'We are told that Lodge Austin does not currently run any poker tournaments.</p></html>',
            '<html><title>Access denied</title><section class="tournament-schedule">'
            '<p class="no-tournaments"></p></section></html>',
            '<section class="tournament-schedule"><p class="no-tournaments">'
            'No recurring tournament schedule.</p></section>',
        ):
            with self.subTest(page=page[:40]):
                self.assertFalse(
                    DAEMON.pokeratlas_schedule_confirms_empty(page, "Lodge Poker Club")[0],
                )

    def test_populated_schedule_with_a_stray_empty_widget_is_parsed_not_emptied(self):
        page = LODGE_EMPTY_PAGE.replace(
            '<p class="no-tournaments">',
            '<ol>' + _pa_block("Friday Deep Stack", "7:00pm", 150) + '</ol><p class="hidden-note">',
            1,
        ).replace(
            '<h2 class="panel-header">Games in Progress</h2>',
            '<p class="no-tournaments">No tournaments today.</p>',
        )
        self.assertFalse(DAEMON.pokeratlas_schedule_confirms_empty(page, "Lodge Poker Club")[0])
        rows = DAEMON.parse_pa_html(page, "Lodge Poker Club", 1828, "b", LODGE_URL, "TX")
        self.assertEqual([(r["day_of_week"], r["buy_in"]) for r in rows], [("Friday", 150)])

    def test_schedule_with_nested_sections_is_read_to_its_own_close(self):
        page = (
            '<section class="tournament-schedule"><h2>Tournament Schedule</h2>'
            '<section class="day-group"><ol>' + _pa_block("Monday Turbo", "11:00am", 80, (0,))
            + '</ol></section><section class="day-group"><ol>'
            + _pa_block("Friday Main", "7:00pm", 200, (4,))
            + '</ol></section></section><section class="sidebar"></section>'
        )
        rows = DAEMON.parse_pa_html(page, "Verified Room", 1, "b", LODGE_URL, "NV")
        self.assertEqual(sorted((r["day_of_week"], r["buy_in"]) for r in rows),
                         [("Friday", 200), ("Monday", 80)])

    def test_only_the_schedule_section_itself_is_read(self):
        page = ('<section class="tournament-schedule-header"><p>Header</p></section>'
                '<section class="panel tournament-schedule"><ol>'
                + _pa_block("Friday Main", "7:00pm", 200) + '</ol></section>')
        section = DAEMON.pokeratlas_schedule_section(page)
        self.assertIn("Friday Main", section)
        self.assertNotIn("Header", section)

    def test_website_marker_needs_words_not_only_a_class(self):
        self.assertFalse(DAEMON.page_marker_confirms_empty(
            '<div class="no-tournaments" hidden></div>'))
        self.assertFalse(DAEMON.page_marker_confirms_empty(
            '<div class="no-tournaments">Check back soon</div>'))
        self.assertTrue(DAEMON.page_marker_confirms_empty(
            '<div class="event-list no-tournaments">There are no tournaments scheduled.</div>'))

    def test_schedule_shape_is_reported_for_evidence(self):
        page = ('<section class="tournament-schedule">'
                + _pa_block("A", "7:00pm", 100)
                + '<div class="tournament"><li class="exception">with an exception</li></div>'
                + '</section>')
        self.assertEqual(DAEMON.pokeratlas_schedule_shape(page),
                         {"schedule_section": True, "schedule_blocks": 2, "exception_blocks": 1})
        self.assertEqual(DAEMON.pokeratlas_schedule_shape("<html></html>")["schedule_section"], False)


class PokerAtlasProbeAccountingTests(unittest.TestCase):
    """Guessed slugs that do not exist are answers, not source errors."""

    FOXWOODS = {
        "id": 1835, "name": "Foxwoods Resort Casino", "city": "Mashantucket", "state": "CT",
        "pokeratlas_slug": "foxwoods-resort-casino-mashantucket",
        "pokeratlas_url": "https://www.pokeratlas.com/poker-room/foxwoods-mashantucket/tournaments",
        "scrape_url": "https://www.pokeratlas.com/poker-room/foxwoods-mashantucket/tournaments",
    }

    def test_verified_urls_come_before_the_seeded_slug_and_guesses(self):
        urls = DAEMON.pokeratlas_candidate_urls(self.FOXWOODS)
        self.assertEqual(urls[0], (
            "https://www.pokeratlas.com/poker-room/foxwoods-mashantucket/tournaments", True))
        self.assertEqual(urls[1], (
            "https://www.pokeratlas.com/poker-room/foxwoods-resort-casino-mashantucket/tournaments",
            True))
        self.assertTrue(all(not configured for _url, configured in urls[2:]))
        self.assertEqual(len({u for u, _c in urls}), len(urls))

    class Session:
        def __init__(self, pages):
            self.pages = pages
            self.fetched = []
            self.source_errors = 0
            self.failure_causes = {}
            self.probe_outcomes = {}
            self.last_fetch_status = 0
            self.last_fetch_final_url = ""

        def note_source_error(self):
            self.source_errors += 1

        def record_failure_cause(self, cause):
            self.failure_causes[cause] = self.failure_causes.get(cause, 0) + 1

        def record_probe_outcome(self, kind):
            self.probe_outcomes[kind] = self.probe_outcomes.get(kind, 0) + 1

        def fetch_page(self, url, **_kwargs):
            self.fetched.append(url)
            page = self.pages.get(url)
            self.last_fetch_final_url = url
            self.last_fetch_status = 200 if page else 404
            return page or ""

    def _scrape(self, venue, session):
        with mock.patch.object(DAEMON.time, "sleep"), \
                mock.patch.object(DAEMON, "save_evidence", return_value="x.json"), \
                mock.patch.object(DAEMON, "save_html_snapshot", return_value=None):
            return DAEMON.scrape_venue(venue, session, "b", {}, {})

    def test_empty_room_is_read_once_and_guessed_404s_are_not_errors(self):
        venue = {"id": 1828, "name": "Lodge Poker Club", "city": "Austin", "state": "TX",
                 "pokeratlas_slug": "lodge-poker-club-austin", "scrape_url": LODGE_URL}
        session = self.Session({LODGE_URL: LODGE_EMPTY_PAGE})
        result = self._scrape(venue, session)
        self.assertTrue(result["valid_empty"])
        self.assertEqual(result["primary_url"], LODGE_URL)
        pa_fetches = [u for u in session.fetched if "pokeratlas.com" in u]
        self.assertEqual(pa_fetches, [LODGE_URL])
        self.assertEqual(session.source_errors, 0)

    def test_unknown_room_guesses_are_counted_as_probes(self):
        venue = {"id": 7, "name": "Nowhere Card Room", "city": "Reno", "state": "NV"}
        session = self.Session({})
        result = self._scrape(venue, session)
        self.assertFalse(result["found"])
        self.assertFalse(result["valid_empty"])
        self.assertEqual(session.source_errors, 0)
        self.assertGreaterEqual(session.probe_outcomes.get("pa_guessed_slug_not_found", 0), 3)
        self.assertTrue(result["source_unresolvable"])

    def test_stored_slug_404_is_a_catalog_finding_not_an_outage(self):
        venue = dict(self.FOXWOODS, scrape_url="", pokeratlas_url="")
        session = self.Session({})
        self._scrape(venue, session)
        self.assertEqual(session.probe_outcomes.get("pa_configured_url_not_found"), 1)
        self.assertEqual(session.source_errors, 0)
        self.assertFalse(DAEMON.venue_has_no_configured_source(venue))

    def test_real_fetch_failure_is_still_an_error_with_its_cause(self):
        venue = {"id": 7, "name": "Blocked Room", "city": "Reno", "state": "NV",
                 "scrape_url": "https://www.pokeratlas.com/poker-room/blocked-room/tournaments"}
        session = self.Session({})
        original = session.fetch_page

        def blocked(url, **kwargs):
            html = original(url, **kwargs)
            if url.endswith("/blocked-room/tournaments"):
                session.last_fetch_status = 403
                session.note_source_error()
                session.record_failure_cause("http_403_blocked")
            return html

        session.fetch_page = blocked
        self._scrape(venue, session)
        self.assertEqual(session.source_errors, 1)
        self.assertEqual(session.failure_causes, {"http_403_blocked": 1})

    def test_slow_property_preserves_saved_and_discovered_links_but_bounds_guesses(self):
        root = "https://slow.test"
        venue = dict(id=10, name="Slow Casino", city="Reno", state="NV",
                     website=root, schedule_scrape_url=root+"/published")
        session = self.Session({root: '<title>Slow Casino</title><a href="/events">Poker tournaments</a>'})
        with mock.patch.object(DAEMON.time,"monotonic",side_effect=[0]+[50]*30), \
                mock.patch.object(DAEMON,"official_website_page_identity",return_value=(True,"ok")):
            result = self._scrape(venue, session)
        self.assertEqual([u for u in session.fetched if u.startswith(root)],
                         [root,root+"/events",root+"/published"])
        self.assertEqual(session.probe_outcomes["website_guess_budget"],1)
        self.assertFalse(result["valid_empty"])
        self.assertFalse(result["found"])
        self.assertTrue(DAEMON.venue_read_failed(result))

    def test_website_page_of_another_room_is_a_probe_not_an_error(self):
        venue = {"id": 9, "name": "Victim Casino", "city": "Reno", "state": "NV",
                 "website": "https://victim.test"}
        other = ("<html><head><title>Other Casino Poker</title></head>"
                 "<body><h1>Other Casino</h1></body></html>")
        pages = {f"https://victim.test{p}": other for p in (
            "/poker/tournaments", "/poker-room/tournaments", "/gaming/poker/tournaments",
            "/tournaments", "/events", "/poker", "/poker-room", "")}
        session = self.Session(pages)
        self._scrape(venue, session)
        self.assertEqual(session.source_errors, 0)
        self.assertEqual(session.probe_outcomes.get("website_room_name_identity_mismatch"), 8)

    def test_a_website_that_does_not_answer_is_asked_once_not_for_every_path(self):
        # 2026-11-29: lilaclanes.net timed out on all eight guessed paths at
        # about 75 s each and held the cycle for ten minutes.
        venue = {"id": 10, "name": "Lilac Lanes & Casino", "city": "Spokane", "state": "WA",
                 "website": "https://dead.test"}
        session = self.Session({})
        original = session.fetch_page

        def timing_out(url, **kwargs):
            html = original(url, **kwargs)
            session.last_fetch_cause = "timeout" if url.startswith("https://dead.test") else ""
            return html

        session.fetch_page = timing_out
        self._scrape(venue, session)
        self.assertEqual(["https://dead.test"],
                         [u for u in session.fetched if u.startswith("https://dead.test")])

    def test_property_links_are_bounded_and_external_links_are_ignored(self):
        html = ('<a href="calendar.htm">Poker schedule</a><a href="//elsewhere.test/poker">Other</a>'
                '<a href=/lincoln/poker>Room</a><a href="a.pdf">Poker</a>'
                '<a href="/poker3">3</a><a href="/poker4">4</a>')
        self.assertEqual(set(DAEMON.official_schedule_links(html, "https://example.test/lincoln/")),
                         {"https://example.test/lincoln/calendar.htm", "https://example.test/lincoln/poker",
                          "https://example.test/poker3"})

    def test_homepage_teaser_does_not_skip_real_calendar_or_known_schedule(self):
        base = "https://example.test/lincoln/"
        venue = {"id": 11, "name": "Quiet Casino", "city": "Lincoln", "state": "RI",
                 "website": base, "schedule_scrape_url": base + "known"}
        session = self.Session({base: '<a href="poker">Poker schedule</a>'})
        with mock.patch.object(DAEMON, "official_website_page_identity", return_value=(True, "ok")), \
             mock.patch.object(DAEMON, "has_tourn", return_value=True), \
             mock.patch.object(DAEMON, "extract_html", return_value=[{
                 "venue_id": 11, "event_date": "2027-01-01", "start_time": "6:20PM", "buy_in": 145,
             }]):
            self._scrape(venue, session)
        self.assertCountEqual([url for url in session.fetched if url.startswith(base)],
                              [base, base + "poker", base + "known"])
        self.assertNotIn("website_page_exception", session.failure_causes)

    def test_rank_schedule_above_poker_hostname_and_preserve_order_during_fetch(self):
        root = "https://pokerattheoffice.com/"
        unrelated = ('<a href="https://pokerattheoffice.com/about/">About</a>'
                     '<a href="https://pokerattheoffice.com/memberships-and-rules/">Rules</a>'
                     '<a href="/jobs?ref=tournaments">Jobs</a>'
                     '<a href="/rules#poker">FAQ</a>'
                     '<a href="https://other.example/tournaments">Poker</a>'
                     '<a href="https://[broken/tournaments">Poker</a>')
        self.assertEqual(DAEMON.official_schedule_links(unrelated, root), [])
        html = unrelated + ('<a href="/poker">Poker</a><a href="/poker-room">Room</a>'
                            '<a href="/games/">Games</a><a href="/tournaments">Tournaments</a>'
                            '<a href="/lineup/">Game&nbsp;<b>Schedule</b></a>'
                            '<a href="/lineup/#today">Game Schedule</a>')
        expected = [root+"tournaments", root+"lineup/", root+"games/"]
        self.assertEqual(DAEMON.official_schedule_links(html, root), expected)
        venue = {"id":2939, "name":"The Office Card House", "city":"San Antonio",
                 "state":"TX", "website":root}
        session = self.Session({root:html})
        with mock.patch.object(DAEMON, "official_website_page_identity", return_value=(True, "ok")):
            self._scrape(venue, session)
        fetched = [url for url in session.fetched if url.startswith(root)]
        self.assertEqual(fetched[:4], [root]+expected)
        self.assertEqual(fetched.count(root+"tournaments"), 1)

    def test_property_path_precedes_guesses_on_shared_brand_domains(self):
        website = "https://example.test/lincoln/"
        venue = {"id": 11, "name": "Quiet Casino", "city": "Lincoln", "state": "RI",
                 "website": website}
        session = self.Session({})
        self._scrape(venue, session)
        urls = [u for u in session.fetched if u.startswith("https://example.test")]
        self.assertEqual(urls[0], website)
        self.assertEqual(urls.count(website), 1)
        self.assertIn(website + "poker/tournaments", urls)

    def test_a_website_that_answers_404_still_gets_every_guessed_path(self):
        venue = {"id": 11, "name": "Quiet Casino", "city": "Reno", "state": "NV",
                 "website": "https://quiet.test"}
        session = self.Session({})
        session.last_fetch_cause = ""
        self._scrape(venue, session)
        self.assertEqual(8, len([u for u in session.fetched if u.startswith("https://quiet.test")]))

    def test_the_session_remembers_why_its_last_fetch_failed(self):
        manager = DAEMON.DaemonSessionManager()
        self.assertEqual("", manager.last_fetch_cause)
        manager._record_fetch_error("dns_dead_host")
        self.assertEqual("dns_dead_host", manager.last_fetch_cause)
        self.assertIn("dns_dead_host", DAEMON.UNREACHABLE_FETCH_CAUSES)
        self.assertNotIn("http_404", DAEMON.UNREACHABLE_FETCH_CAUSES)


class SourcelessVenueStatusTests(unittest.TestCase):
    def test_pending_sourceless_venue_is_labelled_no_url_without_freshness(self):
        vr = {"vid": 3485, "found": False, "records": [], "valid_empty": False,
              "source_unresolvable": True, "scrape_status": "pending"}
        with mock.patch.object(DAEMON, "sb_patch_venue", return_value=True) as patch_venue:
            self.assertEqual(DAEMON.persist_unresolvable_sources([vr]), 1)
        patch_venue.assert_called_once_with(3485, {"scrape_status": "no_url"})

    def test_labelled_or_resolvable_venues_are_left_alone(self):
        rows = [
            {"vid": 1, "source_unresolvable": True, "scrape_status": "no_url"},
            {"vid": 2, "source_unresolvable": False, "scrape_status": "pending"},
            {"vid": 3, "source_unresolvable": True, "scrape_status": "pending", "valid_empty": True},
        ]
        with mock.patch.object(DAEMON, "sb_patch_venue", return_value=True) as patch_venue:
            self.assertEqual(DAEMON.persist_unresolvable_sources(rows), 0)
        patch_venue.assert_not_called()


class FetchRetryAndCauseTests(unittest.TestCase):
    class _Response:
        def __init__(self, status, html=""):
            self.status = status
            self.html_content = html
            self.body = b""

    PAGE = "<html><h1>Verified Room</h1><p>Schedule</p></html>"

    def _manager(self):
        manager = DAEMON.DaemonSessionManager()
        manager.session = mock.Mock()
        manager.session.fetch.return_value = object()
        return manager

    @mock.patch.object(DAEMON.time, "sleep")
    def test_one_transient_5xx_is_retried_inside_the_request(self, sleep):
        manager = self._manager()
        with mock.patch.object(manager, "_await", side_effect=[
                self._Response(503), self._Response(200, self.PAGE)]):
            self.assertEqual(manager.fetch_page("https://example.test/a"), self.PAGE)
        self.assertEqual(manager.source_errors, 0)
        self.assertEqual(manager.fetch_attempts, 2)
        sleep.assert_called_once_with(2.0)

    @mock.patch.object(DAEMON.time, "sleep")
    def test_rate_limit_backs_off_longer_and_a_second_failure_counts(self, sleep):
        manager = self._manager()
        with mock.patch.object(manager, "_await", side_effect=[
                self._Response(429), self._Response(429)]):
            self.assertEqual(manager.fetch_page("https://example.test/a"), "")
        self.assertEqual(manager.source_errors, 1)
        self.assertEqual(manager.failure_causes, {"http_429_rate_limited": 1})
        sleep.assert_called_once_with(5.0)

    @mock.patch.object(DAEMON.time, "sleep")
    def test_timeout_is_retried_once_then_classified(self, _sleep):
        manager = self._manager()
        with mock.patch.object(manager, "_await", side_effect=[
                TimeoutError("Timeout 25000ms exceeded"), self._Response(200, self.PAGE)]):
            self.assertEqual(manager.fetch_page("https://example.test/a"), self.PAGE)
        self.assertEqual(manager.source_errors, 0)
        with mock.patch.object(manager, "_await", side_effect=[
                TimeoutError("Timeout 25000ms exceeded"), TimeoutError("Timeout 25000ms exceeded")]):
            self.assertEqual(manager.fetch_page("https://example.test/b"), "")
        self.assertEqual(manager.failure_causes, {"timeout": 1})

    @mock.patch.object(DAEMON.time, "sleep")
    def test_blocks_and_not_found_are_never_retried(self, sleep):
        manager = self._manager()
        with mock.patch.object(manager, "_await", side_effect=[
                self._Response(403), self._Response(404)]):
            self.assertEqual(manager.fetch_page("https://example.test/a"), "")
            self.assertEqual(manager.fetch_page("https://example.test/b"), "")
        sleep.assert_not_called()
        self.assertEqual(manager.failure_causes, {"http_403_blocked": 1})
        self.assertEqual(manager.source_errors, 1)

    def test_cause_names(self):
        self.assertEqual(DAEMON.http_status_cause(0), "http_status_0")
        self.assertEqual(DAEMON.http_status_cause(502), "http_5xx")
        self.assertEqual(DAEMON.fetch_exception_cause("net::ERR_NAME_NOT_RESOLVED"), "dns_dead_host")
        self.assertEqual(DAEMON.fetch_exception_cause("Target page, context or browser has been closed"),
                         "browser_closed")
        self.assertEqual(DAEMON.format_cause_counts({"b": 1, "a": 3, "c": 1}), "a:3,b:1,c:1")


class HtmlSnapshotTests(unittest.TestCase):
    def test_snapshot_is_gzipped_bounded_and_overwritten(self):
        import gzip
        with tempfile.TemporaryDirectory() as temp_dir, \
                mock.patch.object(DAEMON, "EVIDENCE_DIR", Path(temp_dir)):
            DAEMON.save_html_snapshot("pokeratlas_foxwoods-mashantucket", "<html>one</html>")
            name = DAEMON.save_html_snapshot("pokeratlas_foxwoods-mashantucket", "<html>two</html>")
            files = list((Path(temp_dir) / "snapshots").iterdir())
            self.assertEqual([f.name for f in files], [name])
            with gzip.open(files[0], "rb") as handle:
                self.assertEqual(handle.read(), b"<html>two</html>")


class RetryCohortTests(unittest.TestCase):
    def test_all_venue_reads_select_real_directory_columns(self):
        # Keep in sync with public.poker_venues. One missing field makes
        # PostgREST reject the entire cohort before the first website fetch.
        expected = set("id name state city address venue_type website phone poker_atlas_url "
                       "pokeratlas_url pokeratlas_slug scrape_url schedule_scrape_url "
                       "hours hours_weekday hours_weekend is_claimed commander_enabled is_sandbox "
                       "schedule_last_scraped_at has_tournaments is_suppressed scrape_status".split())
        with mock.patch.object(DAEMON, "sb_get_checked", return_value=[]) as read:
            DAEMON.load_venues()
            DAEMON.load_missing_venues([1])
        self.assertEqual(read.call_count, 3)
        for call in read.call_args_list:
            table, query = call.args
            self.assertEqual(table, "poker_venues")
            self.assertEqual(set(query.split("select=")[1].split("&")[0].split(",")), expected)

    def test_confirmed_empty_unproven_rooms_are_reread_daily(self):
        calls = []

        def fake_get(_table, params):
            calls.append(params)
            return []

        with mock.patch.object(DAEMON, "sb_get_checked", side_effect=fake_get):
            DAEMON.load_venues()
        retry = calls[1]
        self.assertIn("has_tournaments=not.is.true", retry)
        self.assertIn("scrape_status.eq.no_tournaments", retry)
        for key in ("website", "pokeratlas_slug", "pokeratlas_url", "poker_atlas_url", "scrape_url", "schedule_scrape_url"):
            self.assertIn(f"{key}.not.is.null", retry)
        self.assertLessEqual(DAEMON.CYCLE_SLEEP, 86400)
        self.assertIn("schedule_last_scraped_at.is.null", retry)
        self.assertNotIn("+", retry)
        self.assertIn("scrape_status", calls[0])


# Trimmed from real PokerAtlas room pages read in a browser on 2026-11-29.
# Wynn: no recurring schedule, series events on the calendar, PokerAtlas test
# entries ("test-1a" at $10,400 and a $0 test), aggregated busy days, and the
# next month appended by PA_NEXT_MONTH_CALENDAR_JS.
WYNN_CALENDAR_PAGE = '''<html><head><title>Wynn Las Vegas, NV Poker Tournaments - PokerAtlas</title>
<link rel="canonical" href="https://www.pokeratlas.com/poker-room/wynn-las-vegas/tournaments"></head><body>
<script type="application/ld+json">{"@context":"https://schema.org","@type":"Casino","name":"Wynn Las Vegas","address":{"@type":"PostalAddress","addressLocality":"Las Vegas","addressRegion":"NV"}}</script>
<h1><span class="current-name">Wynn Las Vegas</span></h1>
<section class="tournament-schedule"><h2>Tournament Schedule</h2><p class="no-tournaments"> Although Wynn does not have a daily (recurring) tournament schedule, it does host some tournaments. See the "Upcoming Tournaments" list on this page. </p></section>
<section class="tournament-calendar"><h2>Tournament Calendar</h2><div class="simple-calendar"><div class="calendar-heading"><a class="prev-month-control" data-remote="true" href="/poker-room/wynn-las-vegas/tournaments_calendar?start_date=2026-10-01"></a><span class="calendar-title">November 2026</span><a class="next-month-control" data-remote="true" href="/poker-room/wynn-las-vegas/tournaments_calendar?start_date=2026-12-06"></a></div><table class="table table-striped"><tbody><tr>
<td class="day wday-6 past current-month has-events"> 07 <div class="calendar-date" style=""><h2 style="display: none;">Saturday Nov 07, 2026</h2><div class="tournaments-in-date"><a class="tournament-link live" href="/poker-tournament/wynn-las-vegas-10400-1153am-nl-holdem-test-1a-poker-tournament?topid=310677-2026-11-07"><b>11:53am</b> $10,400NL
</a><a class="tournament-link live" href="/poker-tournament/wynn-las-vegas-200-1200pm-nl-holdem-25-000-gtd-200-nlh-poker-tournament-293527?topid=293527-2026-11-07"><b>12:00pm</b> $200NL
</a></div></div></td>
<td class="day wday-6 past current-month has-events"> 28 <div class="date-aggregate live">4<div class="calendar-date popover-content past" style="display: none"><h2>Saturday Nov 28, 2026</h2><div class="tournaments-in-date"><a class="tournament-link live" href="/poker-tournament/2026-2026-wpt-world-championship-event-1-600-nl-holdem-600-nlh-1c-400k-gtd-wynn?topid=300256"><b>11:00am</b> $600NL
</a></div></div></div></td>
<td class="day wday-0 today start-date current-month has-events"> 29 <div class="calendar-date" style=""><h2 style="display: none;">Sunday Nov 29, 2026</h2><div class="tournaments-in-date"><a class="tournament-link live" href="/poker-tournament/2026-2026-wpt-world-championship-event-1-600-nl-holdem-600-nlh-1e-400k-gtd-wynn?topid=300255"><b>11:00am</b> $600NL
</a><a class="tournament-link live" href="/poker-tournament/wynn-las-vegas-709pm-nl-holdem-test-poker-tournament?topid=313224-2026-11-29"><b>7:09pm</b> $0NL
</a></div></div></td>
<td class="day wday-1 future current-month has-events"> 30 <div class="date-aggregate live">4<div class="calendar-date popover-content" style="display: none"><h2>Monday Nov 30, 2026</h2><div class="tournaments-in-date"><a class="tournament-link live" href="/poker-tournament/2026-2026-wpt-world-championship-event-5-800-nl-holdem-800-nlh-1a-1m-gtd-wynn?topid=300264"><b>11:00am</b> $800NL
</a><a class="tournament-link live" href="/poker-tournament/2026-2026-wpt-world-championship-event-6-600-fl-m-600-limit-omaha-8-wynn?topid=300271"><b>12:00pm</b> $600FL
</a><a class="tournament-link live" href="/poker-tournament/2026-2026-wpt-world-championship-event-1-600-nl-holdem-nlh-day-2-400k-gtd-wynn?topid=300262"><b>1:00pm</b> $600NL
</a></div></div></div></td>
</tr></tbody></table></div></section>
<section class="pnm-next-month-calendar" hidden="" data-source="/poker-room/wynn-las-vegas/tournaments_calendar?start_date=2026-12-06"><div class="simple-calendar"><div class="calendar-heading"><span class="calendar-title">December 2026</span></div><table class="table table-striped"><tbody><tr>
<td class="day wday-1 future prev-month"> 30
</td>
<td class="day wday-2 future current-month has-events"> 01 <div class="calendar-date" style="display: none"><h2>Tuesday Dec 01, 2026</h2><div class="tournaments-in-date"><a class="tournament-link live" href="/poker-tournament/2026-2026-wpt-world-championship-event-8-1100-pl-omaha-1-100-plo-wynn?topid=300274"><b>1:00pm</b> $1,100PL
</a></div></div></td>
<td class="day wday-1 future current-month has-events"> 07 <div class="calendar-date" style="display: none"><h2>Monday Dec 07, 2026</h2><div class="tournaments-in-date"><a class="tournament-link live" href="/poker-tournament/2026-2026-wpt-world-championship-event-15-1100-horse-1-100-horse-wynn?topid=300541"><b>11:00am</b> $1,100
</a></div></div></td>
<td class="day wday-6 future current-month has-events"> 12 <div class="calendar-date" style="display: none"><h2>Saturday Dec 12, 2026</h2><div class="tournaments-in-date"><a class="tournament-link live" href="/poker-tournament/2026-2026-wpt-world-championship-1100-nl-holdem-1-100-milestone-satellite-to-wpt-world-championship-1a-b-75-prizes-gtd-wynn?topid=301810"><b>2:00pm</b> $1,100NL
</a><a class="tournament-link live" href="/poker-tournament/2026-2026-wpt-world-championship-event-11-1100-nl-holdem-prime-championship-final-table-5m-gtd-wynn?topid=300452"><b>2:00pm</b> $1,100NL
</a></div></div></td>
<td class="day wday-2 future current-month has-events"> 22 <div class="calendar-date" style="display: none"><h2>Tuesday Dec 22, 2026</h2><div class="tournaments-in-date"><a class="tournament-link live" href="/poker-tournament/wynn-las-vegas-160-600pm-nl-holdem-10k-gtd-160-nightly-poker-tournament-3fcb5311-5d9c-4e6c-92b4-bd75347f6926?topid=303813-2026-12-22"><b>6:00pm</b> $160NL
</a></div></div></td>
</tr></tbody></table></div></section></body></html>'''

# Foxwoods: every weekly block carries "with an exception". One block here is
# made exception-free to prove its own calendar occurrences are not listed
# twice (only the dated calendar establishes an occurrence).
FOXWOODS_CALENDAR_PAGE = '''<html><head><title>Foxwoods Mashantucket, CT Poker Tournaments - PokerAtlas</title></head><body>
<h1><span class="current-name">Foxwoods Casino</span></h1>
<section class="tournament-schedule"><h2>Tournament Schedule</h2><ol>
<li class=""><a href="/poker-tournament/foxwoods-mashantucket-135-1010am-nl-holdem-nlh-w-re-entries-poker-tournament"><div class="tournament"><h2><span class="name"><span>NLH w/Re-Entries</span></span></h2><div class="details"><div class="time"><span class="hour">10:10am</span><div class="week-days"><div class="days"><ul><li class=""> M </li><li class="active"> T </li><li class=""> W </li><li class=""> T </li><li class=""> F </li><li class=""> S </li><li class=""> S </li><li class="exception" title="Some days excluded."> with an exception </li></ul></div></div></div><div class="game"><span class="buy-in">$135</span><span class="type">NL Holdem</span></div></div></div></a></li>
<li class=""><a href="/poker-tournament/foxwoods-mashantucket-195-510pm-nl-holdem-nlh-poker-tournament"><div class="tournament"><h2><span class="name"><span>NLH</span></span></h2><div class="details"><div class="time"><span class="hour">5:10pm</span><div class="week-days"><div class="days"><ul><li class=""> M </li><li class=""> T </li><li class=""> W </li><li class="active"> T </li><li class=""> F </li><li class=""> S </li><li class=""> S </li><li class="exception" title="Some days excluded."> with an exception </li></ul></div></div></div><div class="game"><span class="buy-in">$195</span><span class="type">NL Holdem</span></div></div></div></a></li>
<li class=""><a href="/poker-tournament/foxwoods-mashantucket-155-1110am-nl-holdem-nlh-monday-deepstack-poker-tournament"><div class="tournament"><h2><span class="name"><span>Monday Deepstack</span></span></h2><div class="details"><div class="time"><span class="hour">11:10am</span><div class="week-days"><div class="days"><ul><li class="active"> M </li><li class=""> T </li><li class=""> W </li><li class=""> T </li><li class=""> F </li><li class=""> S </li><li class=""> S </li></ul></div></div></div><div class="game"><span class="buy-in">$155</span><span class="type">NL Holdem</span></div></div></div></a></li>
</ol></section>
<section class="tournament-calendar"><h2>Tournament Calendar</h2><div class="simple-calendar"><table class="table table-striped"><tbody><tr>
<td class="day wday-1 future current-month has-events"> 30 <div class="calendar-date" style=""><h2 style="display: none;">Monday Nov 30, 2026</h2><div class="tournaments-in-date"><a class="tournament-link " href="/poker-tournament/foxwoods-mashantucket-155-1110am-nl-holdem-nlh-monday-deepstack-poker-tournament?topid=299523-2026-11-30"><b>11:10am</b> $155NL
</a><a class="tournament-link " href="/poker-tournament/2026-2026-holiday-stack-490-nl-holdem-holiday-stack-foxwoods?topid=309465-37674"><b>10:10am</b> $490NL
</a></div></div></td>
</tr></tbody></table></div></section>
<section class="pnm-next-month-calendar" hidden=""><div class="simple-calendar"><table class="table table-striped"><tbody><tr>
<td class="day wday-2 future current-month has-events"> 08 <div class="calendar-date" style="display: none"><h2>Tuesday Dec 08, 2026</h2><div class="tournaments-in-date"><a class="tournament-link " href="/poker-tournament/foxwoods-mashantucket-135-1010am-nl-holdem-nlh-w-re-entries-poker-tournament?topid=191155-2026-12-08"><b>10:10am</b> $135NL
</a></div></div></td>
<td class="day wday-4 future current-month has-events"> 10 <div class="calendar-date" style="display: none"><h2>Thursday Dec 10, 2026</h2><div class="tournaments-in-date"><a class="tournament-link " href="/poker-tournament/foxwoods-mashantucket-195-510pm-nl-holdem-nlh-poker-tournament?topid=280045-2026-12-10"><b>5:10pm</b> $195NL
</a></div></div></td>
</tr></tbody></table></div></section></body></html>'''

WYNN_URL = "https://www.pokeratlas.com/poker-room/wynn-las-vegas/tournaments"
FOXWOODS_URL = "https://www.pokeratlas.com/poker-room/foxwoods-mashantucket/tournaments"
CALENDAR_TODAY = DAEMON.date(2026, 11, 29)


class PokerAtlasCalendarTests(unittest.TestCase):
    def _rows(self, page, url, name, state):
        return DAEMON.parse_pa_calendar(
            page, name, 42, "00000000-0000-4000-8000-000000000000", url, state,
            today=CALENDAR_TODAY,
        )

    def test_series_room_with_no_weekly_schedule_lists_its_dated_events(self):
        rows = self._rows(WYNN_CALENDAR_PAGE, WYNN_URL, "Wynn Las Vegas", "NV")
        by_key = {(r["event_date"], r["start_time"], r["buy_in"]): r for r in rows}
        self.assertEqual(len(rows), 8)
        first = by_key[("2026-11-29", "11:00AM", 600)]
        self.assertEqual(
            first["tournament_name"],
            "WPT World Championship Event #1: $600 NLH 1E $400K GTD",
        )
        self.assertEqual(first["guaranteed"], 400000)
        self.assertEqual(first["game_type"], "NLH")
        self.assertEqual(first["day_of_week"], "Sunday")
        self.assertEqual(first["data_quality"], "scraped_verified")
        self.assertFalse(first["is_recurring"])
        self.assertTrue(first["is_special_event"])
        self.assertEqual(first["series_name"], "WPT World Championship")
        self.assertEqual(first["series_event_number"], "1")
        self.assertIn("pa_calendar", first["flags"])
        self.assertEqual(first["source_url"], WYNN_URL)
        self.assertEqual(by_key[("2026-11-30", "11:00AM", 800)]["guaranteed"], 1000000)
        self.assertEqual(
            by_key[("2026-11-30", "1:00PM", 600)]["tournament_name"],
            "WPT World Championship Event #1: NLH Day 2 $400K GTD",
        )

    def test_past_days_and_pokeratlas_test_entries_are_never_rows(self):
        rows = self._rows(WYNN_CALENDAR_PAGE, WYNN_URL, "Wynn Las Vegas", "NV")
        dates = {r["event_date"] for r in rows}
        self.assertNotIn("2026-11-07", dates)
        self.assertNotIn("2026-11-28", dates)
        self.assertFalse(any(r["buy_in"] in (0, 10400) for r in rows))
        self.assertFalse(any("Test" in (r["tournament_name"] or "") for r in rows))

    def test_next_month_section_and_game_mapping(self):
        rows = self._rows(WYNN_CALENDAR_PAGE, WYNN_URL, "Wynn Las Vegas", "NV")
        by_key = {(r["event_date"], r["start_time"], r["buy_in"]): r for r in rows}
        plo = by_key[("2026-12-01", "1:00PM", 1100)]
        self.assertEqual(plo["game_type"], "PLO")
        self.assertEqual(plo["tournament_name"], "WPT World Championship Event #8: $1,100 PLO")
        self.assertEqual(by_key[("2026-12-07", "11:00AM", 1100)]["game_type"], "Mixed")
        self.assertEqual(by_key[("2026-11-30", "12:00PM", 600)]["game_type"], "Mixed")
        nightly = by_key[("2026-12-22", "6:00PM", 160)]
        self.assertEqual(nightly["tournament_name"], "$10K GTD $160 Nightly")
        self.assertEqual(nightly["guaranteed"], 10000)
        self.assertFalse(nightly["is_special_event"])

    def test_a_ten_dollar_calendar_event_is_kept(self):
        # House of Kings, El Paso lists only $10 events and served none while
        # the $20 text-parser floor applied to PokerAtlas' own price field.
        page = (WYNN_CALENDAR_PAGE
                .replace("wynn-las-vegas-160-600pm", "wynn-las-vegas-10-600pm")
                .replace("<b>6:00pm</b> $160NL", "<b>6:00pm</b> $10NL"))
        rows = self._rows(page, WYNN_URL, "Wynn Las Vegas", "NV")
        self.assertIn(("2026-12-22", "6:00PM", 10),
                      {(r["event_date"], r["start_time"], r["buy_in"]) for r in rows})

    def test_the_text_floor_still_applies_to_unlabelled_prices(self):
        def block(price, labelled):
            buy = (f'<span class="buy-in">${price}</span>' if labelled
                   else f'<span class="note">Bring ${price}</span>')
            days = ''.join(f'<li class="{"active" if i == 2 else ""}">{d}</li>'
                           for i, d in enumerate("MTWTFSS"))
            return (f'<div class="tournament"><h2><span class="name"><span>NLH Bounty</span></span></h2>'
                    f'<span class="hour">7:00pm</span><div class="days"><ul>{days}</ul></div>'
                    f'{buy}<span class="type">NL Holdem</span></div>')
        url = "https://www.pokeratlas.com/poker-room/house-of-kings-card-club-el-paso/tournaments"
        labelled = DAEMON.parse_pa_html('<section class="tournament-schedule">' + block(10, True) + '</section>',
                                        "House of Kings Card Club", 2019, "t", url, "TX")
        unlabelled = DAEMON.parse_pa_html('<section class="tournament-schedule">' + block(10, False) + '</section>',
                                          "House of Kings Card Club", 2019, "t", url, "TX")
        self.assertEqual([10], [r["buy_in"] for r in labelled])
        self.assertEqual([], unlabelled)

    def test_shared_slot_keeps_the_event_over_its_satellite(self):
        rows = self._rows(WYNN_CALENDAR_PAGE, WYNN_URL, "Wynn Las Vegas", "NV")
        slot = [r for r in rows if r["event_date"] == "2026-12-12"]
        self.assertEqual(len(slot), 1)
        self.assertEqual(
            slot[0]["tournament_name"],
            "WPT World Championship Event #11: Prime Championship Final Table $5M GTD",
        )
        self.assertEqual(slot[0]["guaranteed"], 5000000)
        keys = [DAEMON.upsert_key(r) for r in rows]
        self.assertEqual(len(keys), len(set(keys)))

    def test_exception_blocks_become_their_listed_dates_only(self):
        weekly = DAEMON.parse_pa_html(
            FOXWOODS_CALENDAR_PAGE, "Foxwoods Resort Casino", 1835, "batch",
            FOXWOODS_URL, "CT",
        )
        self.assertEqual([(r["day_of_week"], r["buy_in"]) for r in weekly], [("Monday", 155)])
        rows = DAEMON.parse_pa_calendar(
            FOXWOODS_CALENDAR_PAGE, "Foxwoods Resort Casino", 1835,
            "00000000-0000-4000-8000-000000000000", FOXWOODS_URL, "CT",
            recurring=weekly, today=CALENDAR_TODAY,
        )
        by_date = {r["event_date"]: r for r in rows}
        self.assertEqual(sorted(by_date), ["2026-11-30", "2026-12-08", "2026-12-10"])
        self.assertEqual(by_date["2026-11-30"]["buy_in"], 490)
        self.assertEqual(by_date["2026-11-30"]["tournament_name"], "Holiday Stack")
        self.assertEqual(by_date["2026-12-08"]["tournament_name"], "NLH w/Re-Entries")
        self.assertEqual(by_date["2026-12-08"]["start_time"], "10:10AM")
        self.assertEqual(
            by_date["2026-12-10"]["tournament_name"], "No Limit Hold'em 5:10PM $195 Buy In",
        )
        self.assertEqual(len(rows), 4)
        regular = [r for r in rows if r["buy_in"] == 155]
        self.assertEqual([r["event_date"] for r in regular], ["2026-11-30"])
        self.assertEqual(regular[0]["tournament_name"], "Monday Deepstack")
        self.assertTrue(all("pa_calendar" in r["flags"] for r in rows))

    def test_horizon_bounds_the_rows(self):
        rows = DAEMON.parse_pa_calendar(
            WYNN_CALENDAR_PAGE, "Wynn Las Vegas", 42, "batch", WYNN_URL, "NV",
            today=DAEMON.date(2026, 12, 2),
        )
        self.assertEqual(
            sorted({r["event_date"] for r in rows}), ["2026-12-07", "2026-12-12", "2026-12-22"],
        )
        far = DAEMON.parse_pa_calendar(
            WYNN_CALENDAR_PAGE, "Wynn Las Vegas", 42, "batch", WYNN_URL, "NV",
            today=DAEMON.date(2026, 8, 1),
        )
        self.assertEqual(far, [])

    def test_page_without_calendar_is_unchanged(self):
        page = WYNN_CALENDAR_PAGE.split('<section class="tournament-calendar">')[0] + "</body></html>"
        self.assertEqual(self._rows(page, WYNN_URL, "Wynn Las Vegas", "NV"), [])

    def test_scrape_venue_reads_the_calendar_and_asks_for_next_month(self):
        seen_kwargs = []

        class Session:
            source_errors = 0
            last_fetch_status = 200
            last_fetch_final_url = ""

            def note_source_error(self):
                self.source_errors += 1

            def fetch_page(self, url, **kwargs):
                if url == WYNN_URL:
                    seen_kwargs.append(kwargs)
                    self.last_fetch_final_url = url
                    return WYNN_CALENDAR_PAGE
                self.last_fetch_final_url = url
                return ""

        venue = {"id": 3361, "name": "Wynn Las Vegas", "city": "Las Vegas", "state": "NV",
                 "pokeratlas_url": WYNN_URL, "scrape_url": WYNN_URL}
        with mock.patch.object(DAEMON.time, "sleep"), mock.patch.object(
            DAEMON, "save_evidence", return_value="offline.json",
        ), mock.patch.object(DAEMON, "local_today", return_value=CALENDAR_TODAY):
            result = DAEMON.scrape_venue(venue, Session(), "00000000-0000-4000-8000-000000000000", {}, {})
        self.assertTrue(result["found"])
        self.assertEqual(result["source"], "pokeratlas")
        self.assertEqual(len(result["records"]), 8)
        self.assertIs(seen_kwargs[0].get("page_action"), DAEMON.pa_calendar_page_action)

    def test_event_details_from_slug_shapes(self):
        details = DAEMON.pa_calendar_event_details(
            "/poker-tournament/2026-2026-wpt-world-championship-event-27-10400-nl-holdem-10-400-wpt-1a-wynn?topid=300455",
            "wynn-las-vegas", 10400,
        )
        self.assertEqual(details["name"], "WPT World Championship Event #27: $10,400 WPT 1A")
        self.assertEqual(details["event_number"], "27")
        mixed = DAEMON.pa_calendar_event_details(
            "/poker-tournament/2026-2026-wpt-world-championship-event-4-600-fl-m-600-mixed-triple-draw-a-5-2-7-badugi-wynn?topid=300261",
            "wynn-las-vegas", 600,
        )
        self.assertEqual(
            mixed["name"], "WPT World Championship Event #4: $600 Mixed Triple Draw A-5 2-7 Badugi",
        )
        six_max = DAEMON.pa_calendar_event_details(
            "/poker-tournament/2026-2026-wpt-world-championship-event-48-10100-nl-holdem-10-500-nlh-6-max-wynn?topid=301584",
            "wynn-las-vegas", 10100,
        )
        self.assertEqual(six_max["name"], "WPT World Championship Event #48: $10,500 NLH 6-Max")
        seats = DAEMON.pa_calendar_event_details(
            "/poker-tournament/2026-2026-wpt-world-championship-200-nl-holdem-200-milestone-satellite-to-prime-championship-50-seats-gtd-wynn?topid=301795",
            "wynn-las-vegas", 200,
        )
        self.assertIsNone(seats["guaranteed"])
        self.assertEqual(
            seats["name"],
            "WPT World Championship: $200 Milestone Satellite To Prime Championship 50 Seats GTD",
        )

    def test_page_action_returns_the_page_and_swallows_failures(self):
        import asyncio

        class Page:
            def __init__(self, fail):
                self.fail = fail
                self.scripts = []

            async def evaluate(self, script):
                self.scripts.append(script)
                if self.fail:
                    raise RuntimeError("navigation lost")
                return "appended"

        for fail in (False, True):
            page = Page(fail)
            self.assertIs(asyncio.run(DAEMON.pa_calendar_page_action(page)), page)
            self.assertEqual(page.scripts, [DAEMON.PA_NEXT_MONTH_CALENDAR_JS])
        self.assertIn("tournaments_calendar", DAEMON.PA_NEXT_MONTH_CALENDAR_JS)
        self.assertIn(DAEMON.PA_NEXT_MONTH_SECTION_CLASS, DAEMON.PA_NEXT_MONTH_CALENDAR_JS)


class RetiredGlobalSourcesTests(unittest.TestCase):
    def test_cycle_no_longer_fetches_hendonmob_or_cardplayer(self):
        source = Path(DAEMON.__file__).read_text()
        cycle = source[source.index("def main("):]
        self.assertNotIn("fetch_hendonmob(session_mgr)", cycle)
        self.assertNotIn("fetch_cardplayer(session_mgr)", cycle)
        self.assertIn("hm_map: dict = {}", cycle)


class NonSchedulePdfTests(unittest.TestCase):
    def test_rules_menus_payouts_and_forms_are_not_schedules(self):
        page = """
        <a href="/uploads/2016/04/poker-payout-structure-2016.pdf">Payouts</a>
        <a href="/uploads/2019/04/poker-rules-04-2019.pdf">Rules</a>
        <a href="https://x.com/wp-content/uploads/2019/01/Domestic-International-Wiring-Instructions.pdf">Wire</a>
        <a href="https://x.com/wp-content/uploads/2019/07/19-SHRH-5755_Poker-forms_of_ID_scroll-1080x1920.pdf">ID</a>
        <a href="https://x.com/wp-content/uploads/2025/05/Poker-Cafe-Bol-Menu-5-7-25.pdf">Menu</a>
        <a href="https://x.com/wp-content/uploads/2021/07/21-SHRH-04277-Tournament-Poker-Rules_8.5x11.pdf">Rules</a>
        <a href="https://x.com/wp-content/uploads/2026/10/wsop-points-race-2.pdf">Race</a>
        <a href="https://x.com/wp-content/uploads/2026/09/2026-RRPO-Event34-3500-MSPT-Championship-Event-2M-GTD.pdf">Event 34</a>
        <a href="https://x.com/wp-content/uploads/2026/11/dec-poker-promos.pdf">December</a>
        <a href="https://x.com/schedules/weekly-tournament-schedule.pdf">Weekly Tournament Schedule</a>
        """
        found = DAEMON.find_pdfs(page, "https://x.com/poker/")
        self.assertEqual([
            "https://x.com/wp-content/uploads/2026/09/2026-RRPO-Event34-3500-MSPT-Championship-Event-2M-GTD.pdf",
            "https://x.com/wp-content/uploads/2026/11/dec-poker-promos.pdf",
            "https://x.com/schedules/weekly-tournament-schedule.pdf",
        ], found)
        self.assertFalse(DAEMON.pdf_is_not_a_schedule("https://x.com/tournaments.pdf"))


class AntiHallucinationGuardTests(unittest.TestCase):
    """2026-11-29: Wynn's 157 PokerAtlas calendar dates were dropped whole
    because 95.5% of its real buy-ins are round hundreds."""

    @staticmethod
    def _rows(buyins, quality):
        return [{"buy_in": b, "data_quality": quality, "day_of_week": "Monday",
                 "event_date": f"2026-12-{(i % 28) + 1:02d}", "start_time": f"{10 + i % 10}:00",
                 "tournament_name": f"NLH Event {i}"} for i, b in enumerate(buyins)]

    def test_round_prices_from_a_structured_source_are_kept(self):
        wynn = [1100] * 37 + [1600] * 25 + [600] * 20 + [800] * 15 + [400] * 14 + [250] * 2
        self.assertTrue(DAEMON.anti_hallucination_ok(self._rows(wynn, "scraped_verified")))

    def test_round_prices_a_text_parser_guessed_are_still_refused(self):
        self.assertFalse(DAEMON.anti_hallucination_ok(
            self._rows([100, 200, 300, 400, 500, 600], "scraped_inferred")))

    def test_guessed_rows_are_judged_even_beside_structured_ones(self):
        rows = (self._rows([140, 235, 160], "scraped_verified")
                + self._rows([100, 200, 300, 400, 500], "scraped_inferred"))
        self.assertFalse(DAEMON.anti_hallucination_ok(rows))


class _FixedDatetime(DAEMON.datetime):
    """datetime whose now() is pinned, for date-boundary tests."""

    FIXED = DAEMON.datetime(2026, 11, 30, 2, 0, tzinfo=DAEMON.timezone.utc)

    @classmethod
    def now(cls, tz=None):
        return cls.FIXED.astimezone(tz) if tz else cls.FIXED.replace(tzinfo=None)


class CollectorRootCauseTests(unittest.TestCase):
    """Regressions for the 2026-11-29 collector audit (PR pnm/collector-root-causes)."""

    # ── 1. stalest first, and a restart keeps what was read ─────────────────
    def test_cycle_order_is_stalest_first_with_never_read_venues_leading(self):
        rows = [
            {"id": 1, "name": "Graton", "schedule_last_scraped_at": "2026-11-29T20:00:00+00:00"},
            {"id": 3367, "name": "Bay 101", "schedule_last_scraped_at": "2026-09-06T12:00:00+00:00"},
            {"id": 3348, "name": "The Venetian", "schedule_last_scraped_at": None},
            {"id": 2, "name": "Late", "schedule_last_scraped_at": "2026-11-28T08:00:00Z"},
        ]
        ordered = [row["id"] for row in DAEMON.order_stalest_first(rows)]
        self.assertEqual(ordered, [3348, 3367, 2, 1])

    def test_daemon_cohort_is_read_stalest_first_but_batches_keep_id_order(self):
        cohort = [
            {"id": 10, "name": "A", "schedule_last_scraped_at": "2026-11-29T00:00:00Z"},
            {"id": 20, "name": "B", "schedule_last_scraped_at": "2026-09-06T00:00:00Z"},
        ]
        with mock.patch.object(DAEMON, "sb_get_checked", side_effect=[list(cohort), []]) as get:
            self.assertEqual([v["id"] for v in DAEMON.load_venues()], [20, 10])
        self.assertIn("order=schedule_last_scraped_at.asc.nullsfirst,id.asc", get.call_args_list[0].args[1])
        with mock.patch.object(DAEMON, "sb_get_checked", side_effect=[list(cohort), []]):
            self.assertEqual([v["id"] for v in DAEMON.load_venues(1)], [10, 20])

    def test_partial_chunk_is_saved_once_its_oldest_venue_has_waited(self):
        self.assertFalse(DAEMON.chunk_flush_due(0, None, 1000.0))
        self.assertFalse(DAEMON.chunk_flush_due(3, 1000.0, 1000.0 + DAEMON.CHUNK_MAX_AGE_S - 1))
        self.assertTrue(DAEMON.chunk_flush_due(3, 1000.0, 1000.0 + DAEMON.CHUNK_MAX_AGE_S))
        self.assertTrue(DAEMON.chunk_flush_due(DAEMON.CHUNK_SIZE, 1000.0, 1000.0))

    def test_shutdown_guard_waits_for_a_save_in_progress(self):
        guard = DAEMON.ShutdownGuard()
        with self.assertRaises(DAEMON.ShutdownRequested):
            guard.handler(15)
        guard = DAEMON.ShutdownGuard()
        saved = []
        with self.assertRaises(DAEMON.ShutdownRequested):
            with guard.deferred():
                guard.handler(15)          # arrives mid-save: recorded, not raised
                saved.append("flushed")
        self.assertEqual(saved, ["flushed"])

    class _Session:
        source_errors = 0
        failure_causes: dict = {}
        probe_outcomes: dict = {}

        def connect(self):
            return True

        def disconnect(self):
            pass

        def ensure_connected(self):
            return True

    def _run_cycle(self, scrape_side_effect, venues, *, argv=("daemon",), sleep_until=None, retire=None, run_status=None):
        flushed = []
        self.recorded = []

        def flush(chunk, _batch):
            flushed.append([vr["vid"] for vr in chunk])
            return {"attempted": 0, "persisted": 0, "rejected": 0}

        patches = [
            mock.patch.object(DAEMON, "network_ok", return_value=True),
            mock.patch.object(DAEMON, "DaemonSessionManager", self._Session),
            mock.patch.object(DAEMON, "load_venues", return_value=venues),
            mock.patch.object(DAEMON, "load_missing_venues", return_value=venues),
            mock.patch.object(DAEMON, "scrape_venue", side_effect=scrape_side_effect),
            mock.patch.object(DAEMON, "flush_chunk", side_effect=flush),
            mock.patch.object(DAEMON, "write_heartbeat"),
            mock.patch.object(DAEMON, "persist_scraper_metric", side_effect=lambda _s, o, *_a: (dict(o, run_status=run_status or o["run_status"]), False)),
            mock.patch.object(DAEMON, "sb_audit", return_value=True),
            mock.patch.object(DAEMON, "record_cycle_failure", side_effect=lambda *a: self.recorded.append(("failed", *a)) or 7),
            mock.patch.object(DAEMON, "resolve_cycle_failures", side_effect=lambda *a: self.recorded.append(("clean", *a)) or 8),
            mock.patch.object(DAEMON, "deactivate_past_events", return_value=True),
            mock.patch.object(DAEMON, "deactivate_stale_recurring_projections", side_effect=retire, return_value=True),
            mock.patch.object(DAEMON, "run_enrichment_pass", return_value=None),
            mock.patch.object(DAEMON, "run_website_check", return_value={}),
            mock.patch.object(DAEMON, "log"),
            mock.patch.object(DAEMON.time, "sleep"),
            mock.patch.object(DAEMON.ShutdownGuard, "install"),
            mock.patch.object(DAEMON.sys, "argv", ["tournament-schedule-daemon.py", *argv[1:]]),
        ]
        if sleep_until is not None:
            patches.append(mock.patch.object(DAEMON, "sleep_until", side_effect=sleep_until))
        for patcher in patches:
            patcher.start()
        try:
            with self.assertRaises(SystemExit) as stopped:
                DAEMON.main()
        finally:
            for patcher in reversed(patches):
                patcher.stop()
        return stopped.exception.code, flushed

    # A failed cycle is an alert the fleet can read, and a clean one ends it.
    def _one_full_cycle(self, **kwargs):
        def scrape(venue, *_args, **_kwargs):
            return {"vid": venue["id"], "name": "R", "found": True,
                    "records": [{"venue_id": venue["id"]}], "valid_empty": False}

        def stop(*_args, **_kwargs):
            raise DAEMON.ShutdownRequested(15)

        self._run_cycle(scrape, [{"id": 1, "name": "R"}], sleep_until=stop, **kwargs)
        return self.recorded

    def test_failed_cycle_is_recorded_and_a_clean_cycle_ends_it(self):
        failed = self._one_full_cycle(run_status=DAEMON.RUN_PARTIAL)
        self.assertEqual([r[0] for r in failed], ["failed"])
        self.assertIn("FAILED", failed[0][1])
        self.assertTrue(failed[0][2], "the alert names its batch")
        # No failure is remembered here, as after a restart: it still resolves.
        DAEMON._ALERT_STREAK = 0
        clean = self._one_full_cycle(run_status="success")
        self.assertEqual([r[0] for r in clean], ["clean"])

    def test_a_clean_pass_over_chosen_venues_ends_no_alert(self):
        recorded = self._one_full_cycle(run_status="success", argv=("daemon", "--venue-ids", "1"))
        self.assertEqual(recorded, [])

    def test_cycle_alerts_reach_the_operational_store_and_never_raise(self):
        import operational_alerts
        sent = []
        with mock.patch.object(operational_alerts, "deliver",
                               side_effect=lambda url, key, event, opener=None: sent.append(event) or 41):
            self.assertEqual(DAEMON.record_cycle_failure("cycle 3 FAILED", "batch-1"), 41)
        self.assertEqual(sent[0]["p_source"], "tournament-schedule-daemon")
        self.assertEqual(sent[0]["p_status"], "firing")
        self.assertEqual(sent[0]["p_payload"]["batch_id"], "batch-1")
        with mock.patch.object(operational_alerts, "record_alert", side_effect=OSError("down")), \
             mock.patch.object(operational_alerts, "resolve_scraper_alerts", side_effect=OSError("down")), \
             mock.patch.object(DAEMON, "log") as log:
            self.assertIsNone(DAEMON.record_cycle_failure("x", "b"))
            self.assertIsNone(DAEMON.resolve_cycle_failures("x", "b"))
        self.assertEqual(log.call_count, 2)
        self.assertNotIn("ntfy.sh", Path(DAEMON.__file__).read_text(encoding="utf-8"))

    def test_interrupted_pass_retires_generated_dates_before_first_fetch(self):
        calls = []
        def interrupt(*args, **kwargs):
            calls.append("fetch")
            raise DAEMON.ShutdownRequested(15)
        def retire(**kwargs):
            calls.append(kwargs)
            return True
        code, _ = self._run_cycle(interrupt, [{"id": 1, "name": "Lincoln"}], retire=retire)
        self.assertEqual(code, 0)
        self.assertEqual(calls, [{"generated_only": True}, "fetch"])

    def test_startup_sweep_pages_by_id_and_never_retires_weekly_or_verified_rows(self):
        rows = [{"id": str(n)} for n in range(500)]
        with mock.patch.object(DAEMON, "sb_get_checked", side_effect=[rows, [{"id":"500"}]]) as read, \
             mock.patch.object(DAEMON, "sb_patch_rows", return_value=True) as update:
            self.assertTrue(DAEMON.deactivate_stale_recurring_projections(generated_only=True))
        self.assertIn("id=gt.499", read.call_args_list[1].args[1])
        self.assertEqual(update.call_count, 11)
        for call in update.call_args_list:
            self.assertIn("human_verified=not.is.true", call.args[1])
            self.assertIn("pnm_recurring_projection", call.args[1])
            self.assertNotIn("is_recurring=", call.args[1])

    def test_stop_signal_mid_cycle_saves_every_finished_venue(self):
        venues = [{"id": n, "name": f"Room {n}"} for n in (101, 102, 103)]

        def scrape(venue, *_args, **_kwargs):
            if venue["id"] == 103:
                raise DAEMON.ShutdownRequested(15)   # SIGTERM while reading venue 3
            return {"vid": venue["id"], "name": venue["name"], "found": True,
                    "records": [{"venue_id": venue["id"]}], "valid_empty": False}

        code, flushed = self._run_cycle(scrape, venues)
        self.assertEqual(code, 0)
        self.assertEqual(flushed, [[101, 102]])

    # ── 2. a cycle starts every 24 h from the previous START ────────────────
    def test_next_cycle_is_scheduled_from_the_previous_cycle_start(self):
        start = 1_000_000.0
        self.assertEqual(DAEMON.seconds_until_next_cycle(start, start + 6 * 3600), 18 * 3600)
        self.assertEqual(DAEMON.seconds_until_next_cycle(start, start + 30 * 3600), 0.0)

    def test_daemon_sleeps_until_start_plus_24h_not_24h_after_the_end(self):
        clock = {"now": 5_000_000.0}
        deadlines = []

        def fake_time():
            return clock["now"]

        def scrape(venue, *_args, **_kwargs):
            clock["now"] += 5 * 3600          # the cycle takes five hours
            return {"vid": venue["id"], "name": "R", "found": True,
                    "records": [{"venue_id": venue["id"]}], "valid_empty": False}

        def stop_in_sleep(deadline, **_kwargs):
            deadlines.append(deadline)
            raise DAEMON.ShutdownRequested(15)

        with mock.patch.object(DAEMON.time, "time", side_effect=fake_time):
            code, _flushed = self._run_cycle(
                scrape, [{"id": 1, "name": "R"}], sleep_until=stop_in_sleep,
            )
        self.assertEqual(code, 0)
        self.assertEqual(deadlines, [5_000_000.0 + DAEMON.CYCLE_SLEEP])

    def test_sleep_until_does_not_drift_on_slow_ticks(self):
        clock = {"now": 0.0}

        def slow_sleep(seconds):
            clock["now"] += seconds * 1.02 + 0.01   # every tick overshoots

        DAEMON.sleep_until(21600.0, clock=lambda: clock["now"], sleeper=slow_sleep)
        self.assertGreaterEqual(clock["now"], 21600.0)
        self.assertLess(clock["now"], 21600.0 + 61.3)

    # ── 3. only our faults fail a cycle ─────────────────────────────────────
    NOV_28_WORLD = {
        "dns_dead_host": 87, "network_error": 57, "access_challenge": 49,
        "http_403_blocked": 34, "pdf_image_only_no_text": 25, "timeout": 16,
        "tls_error": 16, "pa_configured_url_final_room_path_mismatch": 10,
        "http_400": 8, "anti_hallucination_drop": 1, "http_5xx": 1, "fetch_exception": 1,
    }

    def _classify(self, **overrides):
        args = dict(attempted=3106, persisted=3106, rejected=0, write_failures=0,
                    venue_exceptions=0, failure_causes=dict(self.NOV_28_WORLD),
                    venues_processed=446, venues_failed=76)
        args.update(overrides)
        return DAEMON.classify_tournament_cycle(**args)

    def test_third_party_site_errors_are_reported_not_failed(self):
        outcome = self._classify()
        self.assertEqual(outcome["run_status"], "success" if hasattr(DAEMON, "RUN_SUCCESS") else "success")
        self.assertEqual(outcome["errors"], 0)
        self.assertIn("third_party_source_errors=305", outcome["status_reason"])
        self.assertIn("dns_dead_host:87", outcome["status_reason"])

    def test_our_faults_still_fail_the_cycle(self):
        self.assertEqual(self._classify(write_failures=1)["run_status"], "partial")
        self.assertEqual(self._classify(venue_exceptions=2)["run_status"], "partial")
        crash = dict(self.NOV_28_WORLD, pa_page_exception=1)
        outcome = self._classify(failure_causes=crash)
        self.assertEqual(outcome["run_status"], "partial")
        self.assertIn("own_causes=pa_page_exception:1", outcome["status_reason"])
        self.assertEqual(self._classify(persisted=0, attempted=0)["run_status"], "failed")
        self.assertEqual(self._classify(no_venues_loaded=True)["run_status"], "partial")

    def test_most_venues_failing_is_a_failed_cycle_even_if_every_error_is_third_party(self):
        outcome = self._classify(venues_failed=300)
        self.assertEqual(outcome["run_status"], "partial")
        self.assertIn("venues_failed=300/446", outcome["status_reason"])

    def test_all_confirmed_empty_targeted_run_is_valid_empty(self):
        outcome = self._classify(attempted=0, persisted=0, failure_causes={},
                                 venues_processed=2, venues_failed=0, valid_empty_venues=2)
        self.assertEqual(outcome["run_status"], "valid_empty")

    # ── 4. sleep/wake detection ─────────────────────────────────────────────
    def test_normal_slow_venues_never_look_like_a_sleep(self):
        clock = {"wall": 0.0, "mono": 0.0}
        detector = DAEMON.SleepWakeDetector(wall=lambda: clock["wall"], mono=lambda: clock["mono"])
        fired = 0
        for _venue in range(400):                  # 400 venues at 45 s each
            clock["wall"] += 45.0
            clock["mono"] += 45.0
            fired += bool(detector.slept())
        self.assertEqual(fired, 0)
        clock["wall"] += 1800.0                    # the Mac sleeps 30 minutes
        clock["mono"] += 3.0
        self.assertGreater(detector.slept(), 1700)
        clock["wall"] += 45.0
        clock["mono"] += 45.0
        self.assertEqual(detector.slept(), 0.0)

    # ── 5. silent zero-row PokerAtlas pages are logged; banner is current ───
    def test_identity_checked_pokeratlas_page_with_no_rows_is_logged(self):
        page = LODGE_EMPTY_PAGE.replace(
            "Bad beat! We are told that Lodge Austin does not currently run any poker tournaments.",
            "",
        ).replace('<p class="no-tournaments">', "<p>")
        venue = {"id": 1828, "name": "Lodge Poker Club", "city": "Austin", "state": "TX",
                 "scrape_url": LODGE_URL}
        session = PokerAtlasProbeAccountingTests.Session({LODGE_URL: page})
        with mock.patch.object(DAEMON.time, "sleep"), \
                mock.patch.object(DAEMON, "save_evidence", return_value="x.json"), \
                mock.patch.object(DAEMON, "save_html_snapshot", return_value=None), \
                mock.patch.object(DAEMON, "log") as log:
            result = DAEMON.scrape_venue(venue, session, "b", {}, {})
        self.assertFalse(result["found"])
        lines = [str(call.args[0]) for call in log.call_args_list]
        zero = [line for line in lines if "PA ZERO ROWS" in line]
        self.assertEqual(len(zero), 1, lines)
        self.assertIn("venue 1828", zero[0])
        self.assertIn("empty_section_empty_marker_missing", zero[0])

    def test_startup_banner_names_only_the_live_sources(self):
        self.assertNotIn("5-Source", DAEMON.STARTUP_BANNER)
        self.assertIn("HendonMob and CardPlayer retired", DAEMON.STARTUP_BANNER)

    # ── 6. failed reads are recorded; confirmed-empty retires its rows ──────
    def test_failed_read_records_error_state_and_time_without_success_stamps(self):
        failed = {"vid": 3367, "name": "Bay 101", "found": False, "records": [],
                  "valid_empty": False, "source_unresolvable": False,
                  "scrape_status": "complete", "last_success_at": "2026-09-06T12:00:00+00:00",
                  "read_causes": {"pa_configured_url_not_found": 1}}
        with mock.patch.object(DAEMON, "sb_patch_venue", return_value=True) as patch_venue, \
                mock.patch.object(DAEMON, "sb_insert_audit_rows", return_value=True) as audit, \
                mock.patch.object(DAEMON, "deactivate_stale_rows") as retire:
            DAEMON.flush_chunk([failed], "batch-9")
        patch_venue.assert_called_once_with(3367, {"scrape_status": "error"})
        retire.assert_not_called()
        (row,), = audit.call_args.args
        self.assertEqual(row["record_id"], "poker_venues:3367")
        self.assertEqual(row["old_data"], {"scrape_status": "complete"})
        self.assertEqual(row["new_data"]["scrape_status"], "error")
        self.assertTrue(row["new_data"]["schedule_read_failed_at"])
        self.assertEqual(row["new_data"]["causes"], {"pa_configured_url_not_found": 1})
        self.assertEqual(row["new_data"]["schedule_last_scraped_at"], "2026-09-06T12:00:00+00:00")

    def test_failed_read_after_a_confirmed_empty_read_keeps_that_statement(self):
        failed = {"vid": 1828, "name": "Lodge", "found": False, "records": [],
                  "valid_empty": False, "scrape_status": "no_tournaments"}
        with mock.patch.object(DAEMON, "sb_patch_venue", return_value=True) as patch_venue, \
                mock.patch.object(DAEMON, "sb_insert_audit_rows", return_value=True) as audit:
            DAEMON.persist_failed_reads([failed], "batch-9")
        patch_venue.assert_not_called()
        (row,), = audit.call_args.args
        self.assertTrue(row["new_data"]["schedule_read_failed_at"])

    def test_source_less_venue_is_not_marked_as_a_failed_read(self):
        nothing = {"vid": 3485, "found": False, "records": [], "valid_empty": False,
                   "source_unresolvable": True, "scrape_status": "no_url"}
        self.assertFalse(DAEMON.venue_read_failed(nothing))

    def test_pokeratlas_confirmed_empty_page_is_a_complete_read(self):
        venue = {"id": 1969, "name": "Lodge Poker Club", "city": "Austin", "state": "TX",
                 "scrape_url": LODGE_URL}
        session = PokerAtlasProbeAccountingTests.Session({LODGE_URL: LODGE_EMPTY_PAGE})
        with mock.patch.object(DAEMON.time, "sleep"), \
                mock.patch.object(DAEMON, "save_evidence", return_value="x.json"), \
                mock.patch.object(DAEMON, "save_html_snapshot", return_value=None):
            result = DAEMON.scrape_venue(venue, session, "b", {}, {})
        self.assertTrue(result["valid_empty"])
        self.assertEqual(result["complete_sources"], ["pokeratlas"])

    def test_confirmed_empty_retires_that_sources_rows_now(self):
        empty = {"vid": 1969, "name": "Muskegon Poker Room", "found": False, "records": [],
                 "valid_empty": True, "primary_url": LODGE_URL, "source": "pokeratlas",
                 "complete_sources": ["pokeratlas"]}
        with mock.patch.object(DAEMON, "sb_patch_venue", return_value=True), \
                mock.patch.object(DAEMON, "deactivate_stale_rows", return_value=True) as retire:
            DAEMON.persist_confirmed_empty_schedules([empty], "batch-2")
        retire.assert_called_once_with(1969, "batch-2", superseded_sources=["pokeratlas"])

    # ── (b) a complete read retires its own source's unconfirmed rows ──────
    def test_complete_read_retires_same_source_rows_at_any_age(self):
        young = DAEMON.datetime.now(DAEMON.timezone.utc).isoformat()
        rows = [
            {"id": "a1", "scrape_batch_id": "old", "last_scraped": young, "scrape_source": "pokeratlas"},
            {"id": "a2", "scrape_batch_id": "now", "last_scraped": young, "scrape_source": "pokeratlas"},
            {"id": "a3", "scrape_batch_id": "old", "last_scraped": young, "scrape_source": "website"},
        ]
        with mock.patch.object(DAEMON, "sb_get_checked", return_value=rows), \
                mock.patch.object(DAEMON, "sb_patch_rows", return_value=True) as patch_rows:
            self.assertTrue(DAEMON.deactivate_stale_rows(
                1969, "now", superseded_sources=["pokeratlas"]))
        patch_rows.assert_called_once_with(
            "venue_daily_tournaments", "?id=in.(a1)&is_active=eq.true", {"is_active": False})

    def test_a_page_without_both_calendar_months_is_a_partial_read(self):
        page = ('<section class="tournament-schedule"><div class="tournament"></div></section>'
                '<section class="tournament-calendar"><table></table></section>')
        full = page + f'<section class="{DAEMON.PA_NEXT_MONTH_SECTION_CLASS}"></section>'
        kwargs = dict(schedule_rows=5, calendar_rows=3, fallback_rows=0, confirmed_empty=False)
        self.assertTrue(DAEMON.pokeratlas_read_is_complete(full, **kwargs))
        self.assertFalse(DAEMON.pokeratlas_read_is_complete(page, **kwargs))
        self.assertFalse(DAEMON.pokeratlas_read_is_complete(
            full, schedule_rows=0, calendar_rows=0, fallback_rows=4, confirmed_empty=False))
        # Parser silence, or weekly blocks the parser did not read, is never complete.
        self.assertFalse(DAEMON.pokeratlas_read_is_complete(
            full, schedule_rows=0, calendar_rows=0, fallback_rows=0, confirmed_empty=False))
        self.assertFalse(DAEMON.pokeratlas_read_is_complete(
            full, schedule_rows=0, calendar_rows=3, fallback_rows=0, confirmed_empty=False))

    # ── (a) one venue is one schedule whatever it is called ────────────────
    def test_renamed_venue_rows_collapse_on_venue_id(self):
        base = {"venue_id": 2967, "event_date": "2026-12-05", "day_of_week": "Saturday",
                "start_time": "12:00 PM", "buy_in": 120, "game_type": "NLH"}
        rows = [dict(base, venue_name="Island Casino"),
                dict(base, venue_name="Island Resort & Casino")]
        self.assertEqual(len(DAEMON.collapse_occurrence_duplicates(rows)), 1)

    # ── 7. today's one-offs survive an evening read ─────────────────────────
    def test_tonights_dated_event_is_kept_after_7pm_eastern(self):
        # 2026-11-30 02:00 UTC is 9 pm Eastern and 6 pm Pacific on Nov 29.
        with mock.patch.object(DAEMON, "datetime", _FixedDatetime):
            self.assertTrue(DAEMON.generic_event_date_is_current_or_future(
                "2026-11-29", "America/Los_Angeles"))
            self.assertTrue(DAEMON.generic_event_date_is_current_or_future("2026-11-29"))
            self.assertFalse(DAEMON.generic_event_date_is_current_or_future(
                "2026-11-28", "America/Los_Angeles"))

    # ── (c) the past-event sweep is hourly and uses each row's own date ────
    def test_past_event_sweep_uses_each_rows_local_date(self):
        # 2026-11-30 05:30 UTC: 00:30 Nov 30 Eastern, 21:30 Nov 29 Pacific.
        fixed = DAEMON.datetime(2026, 11, 30, 5, 30, tzinfo=DAEMON.timezone.utc)

        class Fixed(_FixedDatetime):
            FIXED = fixed

        rows = [
            {"id": "p1", "event_date": "2026-11-29", "timezone": "America/Los_Angeles"},
            {"id": "e1", "event_date": "2026-11-29", "timezone": "America/New_York"},
            {"id": "n1", "event_date": "2026-11-29", "timezone": None},
            {"id": "p0", "event_date": "2026-11-28", "timezone": "America/Los_Angeles"},
        ]
        with mock.patch.object(DAEMON, "datetime", Fixed), \
                mock.patch.object(DAEMON, "sb_get_checked", side_effect=[rows]) as get, \
                mock.patch.object(DAEMON, "sb_patch_rows", return_value=True) as patch_rows:
            self.assertTrue(DAEMON.deactivate_past_events())
        self.assertIn("event_date=lt.2026-11-30", get.call_args.args[1])
        patch_rows.assert_called_once_with(
            "venue_daily_tournaments", "?id=in.(e1,n1,p0)&is_active=eq.true", {"is_active": False})

    def test_past_event_sweep_runs_at_most_hourly(self):
        clock = {"now": 0.0}
        sweeps = []
        sweep = DAEMON.PastEventSweepClock(clock=lambda: clock["now"], sweep=lambda: sweeps.append(clock["now"]))
        for minute in range(0, 181, 5):
            clock["now"] = minute * 60.0
            sweep.run_if_due()
        self.assertEqual(sweeps, [0.0, 3600.0, 7200.0, 10800.0])

    def test_inter_cycle_sleep_keeps_sweeping(self):
        clock = {"now": 0.0}
        sweeps = []
        sweep = DAEMON.PastEventSweepClock(clock=lambda: clock["now"], sweep=lambda: sweeps.append(clock["now"]))

        def sleeper(seconds):
            clock["now"] += seconds

        DAEMON.sleep_until(5 * 3600.0, clock=lambda: clock["now"], sleeper=sleeper,
                           between=sweep.run_if_due)
        self.assertEqual(len(sweeps), 5)



class TestNamespaceHoldsOnlyTestsTests(unittest.TestCase):
    """L6, 2026-11-29: scripts/test_venue.py and scripts/test_pa_parser.py were
    live-scrape probes named like tests, so a plain ``pytest scripts/`` started
    a stealth browser against PokerAtlas. A probe now lives under probe_*."""

    def test_every_scripts_test_file_defines_tests(self):
        scripts = Path(__file__).resolve().parent
        offenders = []
        for path in sorted(scripts.glob("test_*.py")):
            text = path.read_text(encoding="utf-8", errors="ignore")
            if "def test_" not in text and "TestCase" not in text:
                offenders.append(path.name)
        self.assertEqual(offenders, [])
        for probe in ("probe_pokeratlas_venue_status.py", "probe_pokeratlas_schedule_parser.py"):
            text = (scripts / probe).read_text(encoding="utf-8")
            self.assertIn('if __name__ == "__main__":', text)


class Wave3CollectorHardeningTests(unittest.TestCase):
    def test_normalize_time_handles_short_and_dotted_meridiems(self):
        self.assertEqual(DAEMON.normalize_time("7:15p"), "7:15PM")
        self.assertEqual(DAEMON.normalize_time("11:15p"), "11:15PM")
        self.assertEqual(DAEMON.normalize_time("12:00 p.m."), "12:00 PM")
        self.assertEqual(DAEMON.normalize_time("7p"), "7PM")
        self.assertEqual(DAEMON.normalize_time("11:00 a.m."), "11:00 AM")

    def test_name_tokens_unescapes_html_apostrophes(self):
        self.assertIn("harrahs", DAEMON._name_tokens("Harrah&#39;s Cherokee"))
        self.assertIn("binions", DAEMON._name_tokens("Binion&#39;s Gambling Hall"))
        self.assertIn("ballys", DAEMON._name_tokens("Bally&apos;s Atlantic City"))
        self.assertNotIn("39", DAEMON._name_tokens("Harrah&#39;s Cherokee"))

    def test_parse_date_accepts_tonight_during_us_evening_after_utc_midnight(self):
        real_datetime = DAEMON.datetime

        class EveningUtcDatetime(real_datetime):
            @classmethod
            def now(cls, tz=None):
                # 2026-12-02 02:00 UTC = 2026-12-01 9:00 PM ET / 6:00 PM PT
                return cls(2026, 12, 2, 2, 0, tzinfo=DAEMON.timezone.utc)

        with mock.patch.object(DAEMON, "datetime", EveningUtcDatetime):
            self.assertEqual(DAEMON.parse_date("Dec 1, 2026"), "2026-12-01")
            self.assertEqual(DAEMON.parse_date("12/01/2026"), "2026-12-01")
            self.assertIsNone(DAEMON.parse_date("Nov 30, 2026"))

    def test_exception_only_pokeratlas_page_counts_as_complete_when_calendar_loaded(self):
        html = (
            '<section class="tournament-schedule">'
            '<div class="tournament exception">Holiday Exception</div>'
            '</section>'
            '<section class="tournament-calendar"><div class="day"></div></section>'
            f'<section class="{DAEMON.PA_NEXT_MONTH_SECTION_CLASS}"></section>'
        )
        self.assertTrue(
            DAEMON.pokeratlas_read_is_complete(
                html, schedule_rows=0, calendar_rows=12, fallback_rows=0, confirmed_empty=False
            )
        )

    def test_known_corrupt_amounts_cover_next_year_rollover(self):
        self.assertIn(2027, DAEMON.KNOWN_CORRUPT_AMOUNTS)
        self.assertIn("home_game", DAEMON.SKIP_TYPES)

    def test_browser_heal_force_bypasses_stale_cache_probe(self):
        import browser_heal
        with mock.patch.object(browser_heal, "browser_present", return_value=True), \
             mock.patch.object(browser_heal.subprocess, "run") as mock_run:
            mock_run.return_value = mock.MagicMock(returncode=0, stderr="")
            self.assertTrue(browser_heal.ensure_browser(log=lambda _: None, force=True))
            self.assertTrue(mock_run.called, "force=True must invoke playwright install even if stale chromium dir exists")

    def test_parse_pa_html_parses_dollar_k_gtd_without_capturing_buyin(self):
        html = (
            '<section class="tournament-schedule">'
            '<div class="tournament">'
            '<span class="hour">8:30 AM</span>'
            '<div class="name"><span>$1K Gtd. NLH</span></div>'
            '<span class="buy-in">$60</span>'
            '<span class="type">NLH</span>'
            '<div class="details">Starting Chips: 20,000 | 20 min levels | Late Reg: Until 10:30 AM '
            '<a href="/structures/daily-60.pdf">Structure</a></div>'
            '<ul class="days"><li class="active">Wed</li></ul>'
            '</div>'
            '</section>'
        )
        rows = DAEMON.parse_pa_html(
            html, "Fortune Poker Room", 3011, "11111111-1111-4111-8111-111111111111",
            "https://www.pokeratlas.com/poker-room/fortune-poker-room-renton/tournaments",
            state="WA",
        )
        self.assertEqual(len(rows), 1)
        row = rows[0]
        self.assertEqual(row["buy_in"], 60)
        self.assertEqual(row["guaranteed"], 1000)
        self.assertEqual(row["starting_stack"], 20000)
        self.assertEqual(row["level_duration_minutes"], 20)
        self.assertEqual(row["late_registration"], "Until 10:30 AM")
        self.assertEqual(row["structure_sheet_url"], "https://www.pokeratlas.com/structures/daily-60.pdf")

    def test_extract_guaranteed_amount_supports_high_roller_and_rejects_buyin_echo(self):
        self.assertEqual(DAEMON.extract_guaranteed_amount("$250K GTD Main Event", buy_in=1500), 250000)
        self.assertEqual(DAEMON.extract_guaranteed_amount("$1.5M Guaranteed Championship", buy_in=3500), 1500000)
        self.assertEqual(DAEMON.extract_guaranteed_amount("Guaranteed: $10,000", buy_in=200), 10000)
        self.assertIsNone(DAEMON.extract_guaranteed_amount("<span>Gtd.</span><span class='buy-in'>$60</span>", buy_in=60))
        rec = DAEMON.make_rec(
            "Test Room", 9999, "11111111-1111-4111-8111-111111111111", "Wednesday", "2026-12-02", "11:00 AM", 60, "NLH",
            None, 60, "$1K Gtd. NLH", "https://www.pokeratlas.com/poker-room/test/tournaments",
            "pokeratlas", "a" * 64, state="NV", quality="scraped_verified", buyin_labelled=True,
        )
        self.assertIsNotNone(rec)
        self.assertEqual(rec["guaranteed"], 1000)

    def test_merge_pa_next_data_rich_fields_enriches_without_dropping_rows(self):
        html_recs = [
            {
                "venue_id": 1828,
                "day_of_week": "Monday",
                "start_time": "7:00PM",
                "buy_in": 120,
                "guaranteed": None,
                "starting_stack": None,
                "level_duration_minutes": None,
                "late_registration": None,
                "structure_sheet_url": None,
            },
            {
                "venue_id": 1828,
                "day_of_week": "Tuesday",
                "start_time": "12:00PM",
                "buy_in": 80,
                "guaranteed": 2000,
                "starting_stack": None,
                "level_duration_minutes": None,
                "late_registration": None,
                "structure_sheet_url": None,
            },
        ]
        next_data_recs = [
            {
                "venue_id": 1828,
                "day_of_week": "Monday",
                "start_time": "7:00 PM",
                "buy_in": 120,
                "guaranteed": 5000,
                "starting_stack": 20000,
                "level_duration_minutes": 20,
                "late_registration": "Level 6",
                "structure_sheet_url": "https://www.pokeratlas.com/structures/mon.pdf",
            },
        ]
        enriched_count = DAEMON.merge_pa_next_data_rich_fields(html_recs, next_data_recs)
        self.assertGreaterEqual(enriched_count, 1)
        self.assertEqual(len(html_recs), 2)
        self.assertEqual(html_recs[0]["starting_stack"], 20000)
        self.assertEqual(html_recs[0]["level_duration_minutes"], 20)
        self.assertEqual(html_recs[0]["late_registration"], "Level 6")
        self.assertEqual(html_recs[0]["guaranteed"], 5000)
        self.assertEqual(html_recs[0]["structure_sheet_url"], "https://www.pokeratlas.com/structures/mon.pdf")
        self.assertEqual(html_recs[1]["buy_in"], 80)


class PokerRoomHoursTests(unittest.TestCase):
    # The linked popup shape observed in PA's Lodge San Antonio and Eugene
    # snapshots. A single open-now label is intentionally insufficient.
    @staticmethod
    def page(values):
        rows = "".join(
            f'<dt class="">{day}</dt> <dd class="today"> {value} </dd>\n'
            for day, value in zip(DAEMON.PA_HOUR_DAYS, values))
        return (LODGE_EMPTY_PAGE + '<dl class="tables-hours-age"><dt class="tables">Poker Tables:</dt>'
                '<dd>30 Tables</dd><dt class="hours">Hours:</dt><dd>'
                '<a href="#" id="venue-open-hours-11388">Open Now (All Day)</a></dd></dl>'
                '<dl class="venue-open-hours-popper-11388 venue-hours">' + rows + '</dl>')

    def test_uses_full_week_for_midnight_spans_and_closed_days(self):
        values = ["Closed"] + ["10:00am - 1:45am"] * 4 + ["All Day"] * 2
        proof = DAEMON.pokeratlas_room_hours(self.page(values))
        self.assertEqual(proof["hours"], "Sun Closed, Mon-Thu 10am-1:45am, Fri-Sat 24 hours")
        self.assertEqual(DAEMON.pokeratlas_room_hours(self.page(["All Day"] * 7))["hours"], "24/7")

    def test_explicit_opening_times_do_not_imply_closing_or_replace_complete_schedules(self):
        values = ["Closed"] * 2 + ["5:30pm - TBD"] * 5
        proof = DAEMON.pokeratlas_room_hours(self.page(values))
        self.assertEqual(proof["hours"], "Sun-Mon Closed, Tue-Sat opens 5:30pm (call for closing)")
        self.assertEqual(len(proof["days"]), 7)
        self.assertTrue(proof["opening_only"])
        for invalid in ["TBD - TBD", "1:75pm - TBD", "All Day", "5:30pm - 1:00am"]:
            self.assertNotIn("hours", DAEMON.pokeratlas_room_hours(self.page([invalid] + values[1:])))
        proof.update(slug="club", html_hash="hash", source_url="url")
        old = {"hours":"24/7"}
        receipt = dict(agent_id="DAILY VENUE TOURNAMENT SCRAPER", new_data=old,
                       scrape_proof={**proof, **old, "opening_only":False})
        with mock.patch.object(DAEMON, "_hours_publishers", {"poker_venues:42":receipt}):
            self.assertFalse(DAEMON.same_hours_publisher(42, old, proof))

    def test_partial_unknown_unlinked_and_malformed_hours_stay_unpublished(self):
        for value in ["TBD - TBD", "10:00am - TBD", "12:00pm - 12:30pm", "2:62am - 9:00pm", "9pm"]:
            partial = DAEMON.pokeratlas_room_hours(self.page([value] + ["All Day"] * 6))
            self.assertEqual(len(partial["days"]), 6)
            self.assertNotIn("hours", partial)
        page = self.page(["All Day"] * 7)
        for broken in [page + page, page.replace("Poker Tables:", "Casino:"),
                       page.replace("11388", "0000", 1), page.replace("Monday", "Sunday"),
                       self.page(["All Day"] * 6), self.page(["Closed"] * 7)]:
            self.assertNotIn("hours", DAEMON.pokeratlas_room_hours(broken))

    def closed_page(self):
        page = self.page(["4:00pm - 2:00am"] * 7)
        page = DAEMON.re.sub(r'(<a href="#" id="venue-open-hours-\d+">)[^<]*', r'\1 Temporarily Closed (All Day) ', page)
        return page  # the saved Lodge page already carries the closed header

    def test_a_closure_notice_is_read_only_when_the_room_page_states_it_twice(self):
        self.assertTrue(DAEMON.pokeratlas_marks_room_closed(self.closed_page()))
        self.assertEqual(DAEMON.pokeratlas_room_hours(self.closed_page())["hours"], DAEMON.CLOSED_ROOM_HOURS)
        for page in (self.page(["4:00pm - 2:00am"] * 7),
                     self.closed_page().replace("venue-header temporarily-closed", "venue-header")):
            self.assertFalse(DAEMON.pokeratlas_marks_room_closed(page))

    def _save_hours(self, proof, old):
        proof = dict(proof, slug="example", source_url="https://www.pokeratlas.com/poker-room/example/tournaments",
                     html_hash="a" * 64)
        sent = []

        def answer(request, timeout=0):
            sent.append(json.loads(request.data))
            reply = mock.MagicMock()
            reply.__enter__.return_value.status = 200
            reply.__enter__.return_value.read.return_value = json.dumps([{"id": 42, **sent[-1]}]).encode()
            return reply
        with mock.patch.object(DAEMON.urllib.request, "urlopen", side_effect=answer), \
                mock.patch.object(DAEMON, "sb_insert_audit_rows", return_value=True), \
                mock.patch.object(DAEMON, "same_hours_publisher", return_value=False), \
                mock.patch.object(DAEMON, "log"):
            DAEMON.persist_verified_room_hours([{"vid": 42, "room_hours": proof, "original_room_hours": old}], "batch")
        return sent

    def test_a_closure_replaces_anyones_opening_hours_and_a_reopening_undoes_it(self):
        blank = {"hours_weekday": None, "hours_weekend": None}
        closed = DAEMON.pokeratlas_room_hours(self.closed_page())
        label = DAEMON.CLOSED_ROOM_HOURS
        for hours in ("24/7", "Wed-Fri 2pm-2am, Sat-Tue Closed"):
            self.assertEqual(self._save_hours(closed, {"hours": hours, **blank}), [{"hours": label}])
        for note in (label, "Reported closed since November 12, 2026 (call before you go)",
                     "Temporarily closed while it relocates (call before you go)"):
            self.assertEqual(self._save_hours(closed, {"hours": note, **blank}), [], note)
        opened = DAEMON.pokeratlas_room_hours(self.page(["4:00pm - 2:00am"] * 7))
        self.assertEqual(self._save_hours(opened, {"hours": label, **blank}), [{"hours": "Daily 4pm-2am"}])
        self.assertEqual(self._save_hours({"days": {}, "room_key": "9"}, {"hours": label, **blank}), [{"hours": None}])
        self.assertEqual(self._save_hours(opened, {"hours": "Daily 1pm-3am", **blank}), [],
                         "ordinary hours still belong to whoever wrote them")

    def test_only_identity_checked_configured_room_gets_proof_and_existing_data_wins(self):
        venue = {"id":1969, "name":"Lodge Poker Club", "city":"Austin", "state":"TX",
                 "venue_type":"poker_club", "scrape_url":LODGE_URL,
                 "pokeratlas_slug":DAEMON.pokeratlas_room_slug(LODGE_URL)}
        page = self.page(["4:00pm - 2:00am"] * 7)
        with mock.patch.object(DAEMON.time, "sleep"), \
                mock.patch.object(DAEMON, "save_evidence"), \
                mock.patch.object(DAEMON, "save_html_snapshot"), \
                mock.patch.object(DAEMON.urllib.request, "urlopen") as write:
            for change in [{}, {"hours_weekend":"Club schedule"}, {"is_claimed":True},
                           {"pokeratlas_slug":"other-room"}, {"venue_type":"tour"}]:
                session = PokerAtlasProbeAccountingTests.Session({LODGE_URL:page})
                result = DAEMON.scrape_venue(dict(venue, **change), session, "batch", {}, {})
                self.assertEqual(result.get("room_slug"), ("other-room", venue["pokeratlas_slug"])
                                 if "pokeratlas_slug" in change else None)
                if change:
                    self.assertNotIn("room_hours", result)
                else:
                    self.assertEqual(result["room_hours"]["hours"], "Daily 4pm-2am")
                    self.assertEqual(result["room_hours"]["html_hash"], DAEMON.sha256h(page.encode()))
                    self.assertEqual(result["room_hours"]["source_url"], LODGE_URL)
            write.assert_not_called()

    def test_a_stale_room_name_is_corrected_and_a_failure_is_counted(self):
        # Momo's kept a guessed name, so its closure was read nightly and dropped.
        row = {"vid": 1981, "room_slug": ("momos-poker-room-taylor", "momos-taylor")}
        with mock.patch.object(DAEMON, "WRITE_FAILURES", 0), \
                mock.patch.object(DAEMON.urllib.request, "urlopen") as request:
            read = request.return_value.__enter__.return_value.read
            read.return_value = b'[{"id": 1981}]'
            self.assertEqual(DAEMON.persist_room_slugs([row, {"vid": 5}]), 1)
            patch, record = (call.args[0] for call in request.call_args_list)
            self.assertIn("id=eq.1981&pokeratlas_slug=eq.momos-poker-room-taylor", patch.full_url)
            self.assertEqual(json.loads(patch.data), {"pokeratlas_slug": "momos-taylor"})
            self.assertEqual(json.loads(record.data)["before_record"], {"pokeratlas_slug": "momos-poker-room-taylor"})
            DAEMON.persist_room_slugs([{"vid": 7, "room_slug": (None, "x")}])
            self.assertIn("pokeratlas_slug=is.null", request.call_args_list[2].args[0].full_url)
            read.return_value = b"[]"
            request.reset_mock()
            self.assertEqual(DAEMON.persist_room_slugs([row]), 0)
            self.assertEqual(request.call_count, 1, "a lost correction writes no history")
            self.assertEqual(DAEMON.WRITE_FAILURES, 1)

    def test_recheck_requires_own_last_write_same_room_and_unchanged_fields(self):
        proof = DAEMON.pokeratlas_room_hours(self.page(["4:00pm - 2:00am"] * 7))
        proof.update(slug="example", source_url="https://www.pokeratlas.com/poker-room/example/tournaments",
                     html_hash="a"*64)
        old = {"hours":"24/7","hours_weekday":None,"hours_weekend":None}
        row = {"vid":42,"room_hours":proof,"original_room_hours":old}
        prior = {"record_id":"poker_venues:42","created_at":"2026-12-29T12:15:00Z",
                 "new_data":{"hours":"24/7"},"agent_id":"DAILY VENUE TOURNAMENT SCRAPER",
                 "scrape_proof":dict(proof, hours="24/7",html_hash="b"*64)}
        for receipts in (None, [], [dict(prior,agent_id="VENUE")], [prior,prior.copy()],
                         [dict(prior,new_data={"hours":"Closed"})],
                         [dict(prior,scrape_proof=dict(proof,room_key="123",hours="24/7"))],
                         [dict(prior,scrape_proof=dict(proof,slug="other",hours="24/7"))]):
            with mock.patch.object(DAEMON,"_hours_publishers",None), mock.patch.object(
                    DAEMON,"_sb_get_all_checked",return_value=receipts):
                self.assertFalse(DAEMON.same_hours_publisher(42,old,proof))
        with (mock.patch.object(DAEMON,"_hours_publishers",None),
              mock.patch.object(DAEMON,"_sb_get_all_checked",return_value=[prior]) as history,
              mock.patch.object(DAEMON.urllib.request,"urlopen") as request,
              mock.patch.object(DAEMON,"sb_insert_audit_rows",return_value=True) as audit):
            response = request.return_value.__enter__.return_value
            response.status=200
            response.read.return_value=b"[]"
            DAEMON.persist_verified_room_hours([row],"batch")
            audit.assert_not_called()
            self.assertIn("hours=eq.24%2F7",request.call_args.args[0].full_url)
            response.read.return_value=json.dumps([{"id":42,"hours":proof["hours"]}]).encode()
            DAEMON.persist_verified_room_hours([row],"batch")
            history.assert_called_once()
            self.assertEqual(audit.call_args.args[0][0]["old_data"],old)
            self.assertEqual(audit.call_args.args[0][0]["new_data"],{"hours":proof["hours"]})

    def test_only_exact_bulk_pairs_are_replaced_with_prior_proof_and_atomic_guards(self):
        for weekday, weekend in [("24/7", None), ("10:00am - 2:00am", "10:00am - 4:00am")]:
            old = {"hours":None, "hours_weekday":weekday, "hours_weekend":weekend}
            proof = DAEMON.pokeratlas_room_hours(self.page(["4:00pm - 2:00am"]*7))
            proof["slug"] = "full-house-poker-eugene"
            row = {"vid":42, "room_hours":proof, "original_room_hours":old}
            patch = {"hours":"Daily 4pm-2am", "hours_weekday":None, "hours_weekend":None}
            with mock.patch.object(DAEMON.urllib.request,"urlopen") as request, \
                    mock.patch.object(DAEMON,"sb_insert_audit_rows",return_value=True) as audit:
                response = request.return_value.__enter__.return_value
                response.status = 200
                response.read.return_value = json.dumps([{"id":42, **patch}]).encode()
                DAEMON.persist_verified_room_hours([row],"batch")
                req = request.call_args.args[0]
                query = DAEMON.urllib.parse.parse_qs(DAEMON.urllib.parse.urlsplit(req.full_url).query)
                self.assertEqual(query["hours"],["is.null"])
                self.assertEqual(query["hours_weekday"],["eq." + weekday])
                self.assertEqual(query["hours_weekend"],["eq."+weekend if weekend else "is.null"])
                self.assertEqual(json.loads(req.data),patch)
                self.assertEqual([call.args[0][0]["action"] for call in audit.call_args_list],
                                 ["OBSERVE","UPDATE"])
                self.assertEqual(audit.call_args.args[0][0]["old_data"],old)
                request.reset_mock()
                audit.reset_mock()
                for edit in [{"hours":"Daily"}, {"hours_weekend":"Open"}, {"hours_weekday":weekday+" "}]:
                    DAEMON.persist_verified_room_hours([{**row,"original_room_hours":{**old,**edit}}],"batch")
                DAEMON.persist_verified_room_hours([{**row,"room_hours":{**proof,"days":{}}}],"batch")
                audit.assert_not_called()
                request.assert_not_called()
                with mock.patch.object(DAEMON,"WRITE_FAILURES",0),mock.patch.object(DAEMON,"log"):
                    audit.return_value = False
                    DAEMON.persist_verified_room_hours([row],"batch")
                    self.assertEqual(DAEMON.WRITE_FAILURES,1)
                    request.assert_not_called()

    def test_flush_preserves_claims_and_records_only_confirmed_hour_writes(self):
        proof = DAEMON.pokeratlas_room_hours(self.page(["4:00pm - 2:00am"]*7))
        proof["slug"] = "full-house-poker-eugene"
        rows = [{"vid":42, "room_hours":proof, "records":[], "found":True}]
        with mock.patch.object(DAEMON.urllib.request, "urlopen") as request, \
                mock.patch.object(DAEMON, "sb_insert_audit_rows", return_value=True) as audit, \
                mock.patch.object(DAEMON, "log"):
            response = request.return_value.__enter__.return_value
            response.status = 200
            response.read.return_value = b'[]'
            DAEMON.persist_verified_room_hours(rows, "batch")
            audit.assert_not_called()
            response.read.return_value = b'[{"id":42,"hours":"Daily 4pm-2am"}]'
            DAEMON.flush_chunk(rows, "batch")
            req = request.call_args.args[0]
            for guard in ("id=eq.42", "pokeratlas_slug=eq.full-house-poker-eugene", "hours=is.null",
                          "hours_weekday=is.null", "hours_weekend=is.null", "commander_enabled=eq.false",
                          "is_claimed=eq.false", "canonical_venue_id=is.null", "is_active=eq.true",
                          "is_sandbox=eq.false", "is_suppressed=eq.false", "retired_at=is.null"):
                self.assertIn(guard, req.full_url)
            self.assertEqual(json.loads(req.data), {"hours":"Daily 4pm-2am"})
            self.assertEqual(audit.call_args.args[0][0]["scrape_proof"], proof)


class AlternateTournamentSourceTests(unittest.TestCase):
    def setUp(self):
        self.today = DAEMON.date(2026,12,29)
        self.batch = "00000000-0000-4000-8000-000000000001"
        self.rcg = dict(id=3480,name="Chicagoland Charity Poker",state="IL",city="Schaumburg",
                        address="700 National Pkwy",pokeratlas_slug="chicagoland-poker-schaumburg",
                        website="http://www.rcgpoker.com/")
        self.ccg = dict(id=3479,name="CCG Poker",state="IL",city="Willowbrook",
                        address="7800 Kingery Hwy",pokeratlas_slug="ccg-poker-willowbrook",
                        website="https://www.chicagocharitablegames.com/")
        self.windy = dict(id=2803,name="Windy City Poker Championship",state="IL",city="Crete",
                          address="395 E Richton Rd",pokeratlas_slug="windy-city-poker-crete",
                          website="https://windycity.poker")
        self.home = ('<a href="https://www.pokeratlas.com/poker-room/chicagoland-poker-schaumburg">PA</a>'
                     '<iframe src="https://calendar.google.com/calendar/b/4/embed?mode=AGENDA&amp;src='
                     + DAEMON.RCG_CALENDAR + '&amp;ctz=America%2FChicago"></iframe>'
                     'Upcoming NLH Tournaments $60 buy in offered at 1:00pm daily, late entry 3:50pm '
                     '$125 buy-in MTT offered every Monday & Wednesday and Saturday at 5:00pm')
        self.event = (
            "BEGIN:VEVENT\nDTSTART;VALUE=DATE:20270111\nDTEND;VALUE=DATE:20270112\n"
            "LOCATION:Fairfield Inn\\, 700 National Pkwy\\, Schaumburg\\, IL 60173\nSTATUS:CONFIRMED\n"
            "SUMMARY:Fairfield Inn 700 National Parkway Schaumburg IL 60172\n"
            "DESCRIPTION:CASH GAMES $1-2 at 12:30pm Tournaments $60 buy-in at 1:00pm late entry 3:15pm "
            "offered daily RCGpoker.com/sixty-2 $125 buy-in at 5:00pm every Mon\\, Wed and Saturday "
            "----- Tournament rewards January 12 700 National Parkway Schaumburg IL\nEND:VEVENT\n")
        self.cal = "BEGIN:VCALENDAR\nX-WR-TIMEZONE:America/Chicago\n" + self.event + "END:VCALENDAR\n"

    def scrape(self, venue, pages):
        session = PokerAtlasProbeAccountingTests.Session(pages)
        with (mock.patch.object(DAEMON,"local_today",return_value=self.today),
              mock.patch.object(DAEMON,"log"),mock.patch.object(DAEMON.time,"sleep"),
              mock.patch.object(DAEMON,"save_evidence")):
            return DAEMON.scrape_venue(venue,session,self.batch,{},{})

    def test_fixed_charity_schedule_sources_require_the_exact_room(self):
        for vid, (name,city,address,site) in DAEMON.OHIO_ROOMS.items():
            venue = dict(id=vid,name=name,state="OH",city=city,address=address,
                         website=site,venue_type="charity",phone="(614) 459-2678")
            self.assertTrue(DAEMON._admitted_schedule_venue_type(venue))
            for changed in (dict(city="Other"), dict(address=None), dict(is_claimed=True),
                            dict(website="https://other.example/"), dict(is_suppressed=True)):
                self.assertFalse(DAEMON._admitted_schedule_venue_type({**venue, **changed}))
            if vid == 2809:
                page = ("River Room Players Club 2303 Manchester Rd, Akron OH Upcoming Tournaments ♦ "
                        "No Game Friday Holiday Date Friday, January 1st REGISTER NOW "
                        "Saturday SUPER STACK superstack Date Saturday, January 2nd Start Time 5:30 PM "
                        "Buy-In $50 Starting Chips 60,000 $15 Club Fee REGISTER NOW View All Tournaments")
                pages = {site: page}
                wrong = ["2303", "January 2nd", "Start Time", "Buy-In"]
                url = site
                expected = ("2027-01-02","5:30PM",50)
            else:
                url = DAEMON.SHARK_CALENDAR
                page = ('Shark Tank Poker Club 1508 Bethel Rd., Columbus, OH 43220 (614) 459-2678 '
                        '<div class="ll-day-group ">Today, Dec 29<ul></ul></div>'
                        '<div class="ll-day-group collapse tournament-collapse">Friday, Jan 1<ul>'
                        '<li class="ll-schedule-card collapse tournament-collapse"><span class="ll-live-tag--upcoming">Not started</span>'
                        '<span class="ll-schedule-card__time">6:30 PM</span>'
                        '<div class="ll-schedule-card__name">Friday Primetime</div>'
                        '<span><strong>$80</strong> Buy-in</span></li></ul></div>')
                pages = {site:name+" "+url,url:page}
                wrong = ["Today, Dec 29", "1508", "Friday, Jan 1", "Buy-in", "ll-live-tag--upcoming"]
                expected = ("2027-01-01","6:30PM",80)
            result = self.scrape(venue,pages)
            self.assertFalse(result["valid_empty"])
            self.assertFalse(result["complete_sources"])
            self.assertEqual([(r["event_date"],r["start_time"],r["buy_in"]) for r in result["records"]],[expected])
            for token in wrong:
                failed = self.scrape(venue,{**pages,url:page.replace(token,"cancelled")})
                self.assertFalse(failed["records"],token)
                self.assertFalse(failed["valid_empty"])


    def test_petes_requires_agreement_on_price_time_address_and_date(self):
        venue = dict(id=2883, name="Pete's 881 Club", state="CA", city="San Rafael",
                     address="721 Lincoln Avenue", website="https://petes881club.com/")
        path = "/tournaments/00000000-0000-4000-8000-000000000001/100-nl"
        detail = "https://dirtystackpoker.com" + path
        operator = "(415) 453-5888 Monday Hours: 6pm – 2am Tournament: 6pm No Limit Hold’em Entry: $100"
        address = "Pete's 881 Club 721 Lincoln Ave, San Rafael, CA"
        card = f'{address}<a href="{path}">4 Jan $100 NL NL Hold&#39;em · $100 buy-in 6:00 PM</a>'
        page = ("$100 NL Monday, January 4, 2027 at 6:00 PM Pete's 881 Club · San Rafael, CA "
                "Overview Buy-in $100 buy-in Room " + address)
        pages = {DAEMON.PETES_OPERATOR:operator, DAEMON.PETES_ROOM:card, detail:page}
        result = self.scrape(venue, pages)
        self.assertEqual(result["complete_sources"], [])
        self.assertEqual([(r["event_date"], r["buy_in"], r["start_time"], r["source_url"])
                          for r in result["records"]], [("2027-01-04",100,"6:00PM",detail)])
        self.assertEqual(result["source"], "dirtystack")
        for key, wrong in [
            (detail,page+" Cancelled"), (detail,page.replace("2027","2026")),
            (detail,page.replace("Monday","Tuesday")), (detail,page.replace("721","722")),
            (detail,page.replace("6:00","6:30")), (detail,page.replace("$100 buy-in","$120 buy-in")),
            (DAEMON.PETES_ROOM,card.replace("4 Jan","5 Jan")),
            (DAEMON.PETES_OPERATOR,operator.replace("Tournament: 6pm","Tournament: 6:30pm")),
            (DAEMON.PETES_OPERATOR,operator.replace("$100","$105")),
            (DAEMON.PETES_OPERATOR,""), (detail,""),
        ]:
            with self.subTest(key=key, wrong=wrong):
                self.assertFalse(self.scrape(venue,{**pages,key:wrong})["records"])
        self.assertFalse(self.scrape({**venue,"address":"Other address"},pages)["records"])


    def test_public_rcg_calendar_is_bound_to_both_addresses_and_exact_offers(self):
        with mock.patch.object(DAEMON.urllib.request,"urlopen") as request:
            response = request.return_value.__enter__.return_value
            response.status = 200
            response.geturl.return_value = DAEMON.RCG_ICS
            response.read.return_value = self.cal.replace("Schaumburg","Schau\n mburg").encode()
            result = self.scrape(self.rcg,{DAEMON.RCG_SITE:self.home})
            request.assert_called_once_with(DAEMON.RCG_ICS,timeout=15)
            self.assertEqual([(r["event_date"],r["start_time"],r["buy_in"]) for r in result["records"]],
                             [("2027-01-11","1:00PM",60),("2027-01-11","5:00PM",125)])
            self.assertEqual(result["complete_sources"],[])
            response.geturl.return_value="https://example.org"
            self.assertFalse(self.scrape(self.rcg,{DAEMON.RCG_SITE:self.home})["records"])
            self.assertFalse(DAEMON.rcg_public_calendar(self.home.replace("iframe","div")))

    def test_lions_qualifiers_only_at_the_current_fairgrounds(self):
        venue = dict(id=2826,name="Westfield Lions Club Poker",city="Noblesville",state="IN",
                     address="2000 Pleasant St.",website="https://lionspoker.org",venue_type="charity")
        page = ("Westfield Lions DATES AND LOCATION Will be held April 23 & 24th, 2027. "
                "Hamilton County Fairgrounds 2000 Pleasant St., Noblesville, IN "
                '<a href="https://www.google.com/maps/place/example!3d40.0381801!4d-85.9994159!">Map</a> '
                "Qualifying Session 1 — Fri Apr 23, 2027 at 10:00 AM - 4 PM "
                "Qualifying Session 2 — Fri Apr 23, 2027 at 6 PM - 12 AM "
                "Qualifying Session 3 — Sat Apr, 24, 2027 at 10:00 AM - 4 PM "
                "Championship Round — Sat Apr 24, 2027 at 5:30 PM - 11 PM "
                "If you walk-in, it is $135 at the door. Reserve early for $100. "
                "Those without a seat reservation may walk-in and play by paying $135 at the door.")
        self.assertTrue(DAEMON._admitted_schedule_venue_type(venue))
        self.assertFalse(DAEMON._admitted_schedule_venue_type(dict(venue,city="Westfield")))
        def read(body):
            return self.scrape(venue,{DAEMON.LIONS_PAGE:body})["records"]
        self.assertEqual([(r["event_date"],r["start_time"],r["buy_in"]) for r in read(page)],
                         [("2027-04-23","10:00AM",135),("2027-04-23","6:00PM",135),("2027-04-24","10:00AM",135)])
        for token in ["Pleasant","!3d40.0381801","Fri Apr","Qualifying Session 3","it is $135","2027"]:
            self.assertFalse(read(page.replace(token,"other")))
        self.assertFalse(read(page+" Postponed"))
        self.today = DAEMON.date(2027,4,25)
        self.assertFalse(read(page))

    def test_rcg_host_dates_are_not_tournament_offers_or_complete_reads(self):
        cal = "\n".join(line for line in self.cal.splitlines() if not line.startswith("DESCRIPTION"))
        result = {"vid":3480}
        self.assertEqual(DAEMON.rcg_calendar_rows(self.rcg,self.batch,self.home,cal,self.today,result),[])
        self.assertEqual(result["scope_check"]["host_dates"],["2027-01-11"])
        for broken in [cal.replace("END:VCALENDAR",""),cal.replace("CONFIRMED","CANCELLED"),
                       cal.replace("National Pkwy","Oak Road"),cal.replace("Fairfield","Closed")]:
            outcome = {}
            self.assertFalse(DAEMON.rcg_calendar_rows(self.rcg,self.batch,self.home,broken,self.today,outcome))
            self.assertFalse(outcome)


    def test_rcg_rejects_rotated_cancelled_conflicting_stale_and_unknown_days(self):
        changed = self.event.replace("700 National Pkwy","700 S Barrington Rd",1)
        for invalid in [self.cal.replace("CONFIRMED","CANCELLED"),self.cal.replace(self.event,changed),
                        self.cal.replace(self.event,self.event+changed),self.cal.replace("2027","2022"),
                        self.cal.replace("DTEND","END"),self.cal.replace("LOCATION","NOT_LOCATION"),
                        self.cal.replace("National Parkway","National Drive"),self.cal.replace("IL 60173","IN 60173")]:
            self.assertEqual(DAEMON.rcg_calendar_rows(self.rcg,self.batch,self.home,invalid,self.today),[])
        self.assertFalse(DAEMON.rcg_calendar_rows(self.rcg,self.batch,"",self.cal,self.today))
        tuesday = self.cal.replace("20270112","20270113").replace("20270111","20270112")
        self.assertEqual([r["buy_in"] for r in DAEMON.rcg_calendar_rows(self.rcg,self.batch,self.home,tuesday,self.today)],[60])

    def test_ccg_requires_the_event_address_date_and_tournament_section(self):
        link = DAEMON.CCG_EVENTS+"delta-marriott-hotel-willowbrook-17/"
        address = "7800 Kingery Hwy Willowbrook, IL"
        listing = f'<a href="{link}">{address}</a>'
        event = {"@type":"Event","eventStatus":"https://schema.org/EventScheduled","url":link,
                 "startDate":"2027-01-9T14:00-06:00","location":[{"address":{"streetAddress":address}}]}
        body = ('<script type="application/ld+json">'+json.dumps(event)+'</script>'
                '<div class="eventon_desc_in"><p>Event Location: '+address+'</p>'
                '<strong>MULTI-TABLE TOURNAMENT SCHEDULE:</strong>All tournaments are No-Limit Holdem unless otherwise noted'
                '<p><strong>2:00PM: $20 EARLY BIRD</strong><br />$5 add on'
                '<p><strong>3:00PM $150 PLO DEEPSTACK<br />($125+$25)</strong></div>')
        result = self.scrape(self.ccg,{DAEMON.CCG_EVENTS:listing,link:body})
        self.assertEqual([(r["game_type"],r["buy_in"]) for r in result["records"]],[("NLH",20),("PLO",150)])
        for wrong in [body.replace("7800","17800",1),body.replace("2027","2024"),
                      body.replace("EventScheduled","EventCancelled"),body.replace("TOURNAMENT","CASH")]:
            self.assertFalse(DAEMON.ccg_event_rows(self.ccg,self.batch,wrong,link,self.today))

    def test_ccg_other_hosts_requires_complete_current_unfiltered_calendar(self):
        cfg = dict(calendar_type="list",event_count=0,show_limit="no",event_location="all",
                   event_type="all",event_organizer="all",event_status="all",search="",x_ids="",
                   only_ft="no",fixed_year="2026",fixed_month="12",fixed_day="29",
                   focus_start_date_range="1796104800",focus_end_date_range="1809147599")
        target=DAEMON.CCG_EVENTS+"vfw-oak-lawn-64/"
        street="9514 S 52nd Ave, Oak Lawn, IL 60453"
        event={"@type":"Event","name":"VFW Oak Lawn","startDate":"2027-1-8T14:00-06:00",
               "description":"Event Location: "+street+" Event Time: 2pm",
               "location":[{"address":{"streetAddress":street}}],
               "url":target,"eventStatus":"https://schema.org/EventScheduled"}
        def listing(settings=cfg, item=event):
            return ("<div class='evo_cal_data' data-sc='"+json.dumps(settings)+"'></div>"
                    '<script type="application/ld+json">'+json.dumps(item)+'</script>'
                    f'<a class="evcal_list_a" href="{target}">{street}</a>')
        result=self.scrape(self.ccg,{DAEMON.CCG_EVENTS:listing()})
        self.assertEqual(result["scope_check"]["end"],"2027-01-08")
        self.assertFalse(result["valid_empty"] or result["found"] or result["records"])
        # Production sees the post-initialization DOM with data-sc cleared.
        rendered = listing().replace(json.dumps(cfg), "")
        with mock.patch.object(DAEMON.urllib.request,"urlopen") as get:
            response = get.return_value.__enter__.return_value
            response.status = 200
            response.url = DAEMON.CCG_EVENTS
            response.read.return_value = listing().encode()
            current = self.scrape(self.ccg,{DAEMON.CCG_EVENTS:rendered})
            self.assertEqual(current["scope_check"]["html_hash"],DAEMON.sha256h(listing().encode()))
            self.assertFalse(current["valid_empty"])
            response.read.return_value = listing(dict(cfg,show_limit="yes")).encode()
            self.assertNotIn("scope_check",self.scrape(self.ccg,{DAEMON.CCG_EVENTS:rendered}))
            response.read.return_value = listing().encode()
            response.url += "?filter=partial"
            self.assertNotIn("scope_check",self.scrape(self.ccg,{DAEMON.CCG_EVENTS:rendered}))
            get.side_effect = TimeoutError()
            self.assertNotIn("scope_check",self.scrape(self.ccg,{DAEMON.CCG_EVENTS:rendered}))
        for page in [listing(dict(cfg,show_limit="yes")),listing(dict(cfg,fixed_day="28")),
                     listing(item=dict(event,location=[])),listing(item=dict(event,description="unknown")),
                     listing().replace(street,"7800 Kingery Highway, Willowbrook, IL 60527"),
                     listing().replace("evcal_list_a","missing"),listing()+listing()]:
            self.assertNotIn("scope_check",self.scrape(self.ccg,{DAEMON.CCG_EVENTS:page}))

    def test_windy_empty_requires_the_unfiltered_tournament_reply_and_rendered_window(self):
        import asyncio
        query={"option":"com_dpcalendar","view":"events","format":"raw","limit":"0",
               "filter[calendars][]":"g-28","filter[search]":"","filter[location]":"","filter[created_by]":"",
               "list[start-date]":"2026-12-29T00:00:00","list[end-date]":"2027-01-28T00:00:00"}
        url="https://windycity.poker/index.php?"+DAEMON.urllib.parse.urlencode(query)
        empty={"success":True,"data":{"events":[],"location":""}}
        html='Windy City Poker - Tournaments <div class="fc-list-empty-cushion">No event found.</div>'
        def check(feed=url,reply=empty,markup=html,status=200):
            response=mock.Mock(url=feed,status=status,json=mock.AsyncMock(return_value=reply))
            request=mock.Mock(url=feed,response=mock.AsyncMock(return_value=response))
            page=mock.Mock(wait_for_selector=mock.AsyncMock(side_effect=TimeoutError()),
                           requests=mock.AsyncMock(return_value=[request]))
            def fetch(session,target,**kw):
                if target!=DAEMON.WINDY_CALENDAR:
                    return ""
                asyncio.run(kw["page_action"](page))
                return markup
            with mock.patch.object(DAEMON,"exact_event_page",side_effect=fetch):
                return self.scrape(self.windy,{})
        result=check()
        self.assertEqual(result["scope_check"]["end"],"2027-01-27")
        self.assertFalse(result["found"] or result["valid_empty"] or result["records"])
        for invalid in [check(url.replace("g-28","g-29")),check(url.replace("2027","2028")),
                        check(url+"&filter[search]=cash"),check(reply=dict(empty,success=False)),
                        check(reply={"success":True,"data":{"events":[{"name":"Event"}]}}),
                        check(markup="No event found."),check(status=403)]:
            self.assertNotIn("scope_check",invalid)

    def test_windy_calendar_waits_once_then_examines_available_links(self):
        import asyncio
        for failure in (None, TimeoutError()):
            page = mock.Mock(wait_for_selector=mock.AsyncMock(side_effect=failure))
            self.assertIs(asyncio.run(DAEMON.windy_calendar_page_action(page)), page)
            page.wait_for_selector.assert_awaited_once_with(
                'a[href*="/calendar/g-28-"]', state="attached", timeout=3500)
        with mock.patch.object(DAEMON, "exact_event_page", return_value="<div></div>") as fetch:
            result = self.scrape(self.windy, {})
            browser = object()
            with mock.patch.object(DAEMON, "windy_calendar_page_action", new_callable=mock.AsyncMock) as action:
                asyncio.run(fetch.call_args_list[0].kwargs["page_action"](browser))
                action.assert_awaited_once_with(browser,{})
            self.assertEqual(result["read_causes"]["windy_official_no_links"], 1)
            self.assertFalse(result["valid_empty"])

    def test_windy_rejections_are_bounded_and_do_not_record_external_content(self):
        links = [DAEMON.WINDY_CALENDAR + f"/g-28-{n}_202611291800" for n in range(20)]
        pages = {DAEMON.WINDY_CALENDAR: "".join(f'<a href="{link}">Game</a>' for link in links)}
        pages.update({link: "Unknown markup never part of the diagnostic" for link in links})
        result = self.scrape(self.windy, pages)
        self.assertEqual(result["read_causes"]["windy_official_missing_fields"], 12)
        self.assertNotIn("Unknown markup", str(result["read_causes"]))
        self.assertTrue(DAEMON.venue_read_failed(result))

    def test_windy_city_calendar_uses_explicit_buyin_and_exact_venue(self):
        link = DAEMON.WINDY_CALENDAR+"/g-28-29b3nasdp03rs03osv0kd60cnr_202611291800"
        page = ("Pot Limit Omaha Bounty Windy City Poker Championship Date 11.29.2026 12:00 pm - 6:00 pm "
                "Location 395 E Richton Rd, Crete, IL 60417, USA Description "
                "Pot Limit Omaha Buy-in: $115 Re-Buy: $65 Bounty: $25")
        self.today=DAEMON.date(2026,11,20)
        result=self.scrape(self.windy,{DAEMON.WINDY_CALENDAR:f'<a href="{link}">Omaha</a>',link:page})
        self.assertEqual([(r["game_type"],r["buy_in"]) for r in result["records"]],[("PLO",115)])
        self.assertIsNone(DAEMON.windy_event_row(self.windy,self.batch,page,link.replace("1800","1700"),self.today))
        evening=page.replace("12:00 pm","7:00 pm").replace("6:00 pm","10:00 pm")
        self.assertIsNotNone(DAEMON.windy_event_row(self.windy,self.batch,evening,
                                                   link.replace("291800","300100"),self.today))
        for wrong in [page.replace("395","4201"),page.replace("Crete","Country Club Hills"),page.replace("Buy-in","Addon")]:
            self.assertIsNone(DAEMON.windy_event_row(self.windy,self.batch,wrong,link,self.today))

    def test_pa_rotating_link_rechecks_day_price_time_and_full_street(self):
        url = "https://www.pokeratlas.com/poker-room/windy-city-poker-crete/tournaments"
        href = "/poker-tournament/windy-city-poker-country-club-hills-85-600pm-nl-holdem-uber-stack-poker-tournament?topid=242334-2026-12-19"
        detail = "https://www.pokeratlas.com"+href
        page = ('<script type="application/ld+json">{"@type":"Casino","name":"Windy City Poker Championship",'
                '"address":{"addressRegion":"IL","addressLocality":"Crete"}}</script>'
                '<section class="tournament-calendar"><td><h2>Saturday Dec 19, 2026</h2>'
                f'<a class="tournament-link live" href="{href}"><b>6:00pm</b> $85NL</a></td></section>')
        body = ("Saturday, December 19th 2026 6:00pm Late Reg: 8:40pm $85 No Limit Holdem "
                "Windy City Poker Championship 395 E. Richton Rd. Crete, IL 60417")
        self.today=DAEMON.date(2026,12,15)
        result=self.scrape(self.windy,{url:page,detail:body})
        self.assertEqual([r["source_url"] for r in result["records"]],[detail])
        for wrong, reason in [
            (body.replace("19th","18th"), "slot_mismatch"),
            (body.replace("395 E. Richton Rd. Crete","4201 W. 167th Street Country Club Hills"), "address_mismatch"),
            (body.replace("6:00pm","7:00pm"), "slot_mismatch"),
            (body.replace("$85","$100"), "slot_mismatch"),
            (body.replace("No Limit Holdem","Pot Limit Omaha"), "game_mismatch"),
            (body + " Cancelled", "cancelled"),
        ]:
            rejected = self.scrape(self.windy,{url:page,detail:wrong})
            self.assertFalse(rejected["records"])
            self.assertEqual(rejected["read_causes"]["windy_pa_" + reason], 1)
            self.assertTrue(DAEMON.venue_read_failed(rejected))

    def test_cash_directories_only_cover_today_and_never_replace_primary_or_retire(self):
        for vid, (name, city, street, address, statement) in DAEMON.CASH_ROOM_LISTINGS.items():
            venue = dict(id=vid, name=name, city=city, address=street, state="TX", venue_type="poker_club")
            reason, url = DAEMON.WINDOW_SOURCES[vid]
            suffix = " Poker Room" if vid == 2928 else ": San Antonio"
            page = f"<h1>{name}{suffix}</h1>{address} {statement}"
            if vid == 2939:
                page += " There's no tournament schedule"
            games = "23535 I-10 West Suite 3002, San Antonio"

            def scrape(body, change=None, operator=games):
                with mock.patch.object(DAEMON, "room_index_page", return_value=body) as lookup:
                    result = self.scrape({**venue, **(change or {})}, {url:body, DAEMON.OFFICE_GAMES:operator})
                    self.assertLessEqual(lookup.call_count, 1)
                    self.assertFalse(result["valid_empty"])
                    return result

            for bad in (page.replace(address, "other address"), page.replace(name, "Other Room"),
                        page + " Saturday tournament", page.replace(statement, "Cash tables"),
                        page.replace(statement, f"<script>{statement}</script>"), page + " permanently closed"):
                self.assertNotIn("scope_check", scrape(bad))
            for change in ({"is_claimed":True}, {"address":"Moved"}, {"state":"AZ"}):
                self.assertNotIn("scope_check", scrape(page, change))
            if vid == 2939:
                for bad in ("", games+" Tuesday tournament"):
                    self.assertNotIn("scope_check", scrape(page, operator=bad))
            result = scrape(page)
            check = result["scope_check"]
            self.assertEqual((check["url"], check["reason"]), (url, reason))
            self.assertEqual(check["start"], self.today.isoformat())
            self.assertEqual(check["start"], check["end"])
            with (mock.patch.object(DAEMON, "sb_patch_venue", return_value=True) as write,
                  mock.patch.object(DAEMON, "local_today", return_value=self.today),
                  mock.patch.object(DAEMON, "sb_insert_audit_rows", return_value=True),
                  mock.patch.object(DAEMON, "deactivate_stale_rows") as retire):
                self.assertEqual(DAEMON.persist_confirmed_empty_schedules([result], self.batch), 0)
                DAEMON.persist_schedule_windows([result], self.batch)
                write.assert_called_once()
                self.assertEqual(set(write.call_args.args[1]), {"scrape_status","schedule_last_scraped_at"})
                self.assertEqual(write.call_args.args[1]["scrape_status"], "window_checked")
                retire.assert_not_called()

    def test_rustlers_week_message_never_retires_later_tournaments(self):
        url = "https://rustlersclub.cardopz.com/"
        venue = {"id":2930,"name":"Rustlers Poker Club","state":"TX","city":"San Antonio","website":url}
        page = "Rustlers Club San Antonio, TX 6436 NW Loop 410, San Antonio, TX No tournaments scheduled this week."
        result = self.scrape(venue,{url:page})
        self.assertEqual(result["official_site"]["observation"],"no_tournaments_this_week")
        self.assertFalse(result["valid_empty"])
        self.assertEqual(result["complete_sources"],[])
        with mock.patch.object(DAEMON,"deactivate_stale_rows") as retire:
            self.assertEqual(DAEMON.persist_confirmed_empty_schedules([result],self.batch),0)
            retire.assert_not_called()



    def test_follow_official_game_schedule_only_on_same_origin(self):
        root = "https://thespeakeasycardroom.com/"
        html = ('<a href="/schedule/">Game Schedule</a>'
                '<a href="https://other.test/schedule">Game Schedule</a>')
        self.assertEqual(DAEMON.official_schedule_links(html, root), [root + "schedule/"])


class ScheduleWindowTests(unittest.TestCase):
    def setUp(self):
        self.today = DAEMON.date(2026,12,29)
        clock = mock.patch.object(DAEMON,"local_today",return_value=self.today)
        clock.start()
        self.addCleanup(clock.stop)

    def test_room_evidence_matches_exact_name_street_city_and_profile(self):
        for vid,(name,city,street,_) in DAEMON.TX_ROOMS.items():
            venue = dict(id=vid,name=name,city=city,address=street,state="TX",venue_type="poker_club")
            _,alias,identity,profile = DAEMON.ROOM_DIRECTORIES[vid]
            directory = f"{alias} Image Needed {identity} Type: Card Room (214) 123-1234 Status : Open"
            self.assertEqual(DAEMON.directory_status(vid,directory),"open")
            self.assertEqual(DAEMON.directory_status(vid,directory.replace("Open","Closed")),"closed")
            self.assertEqual(DAEMON.directory_status(vid,directory.replace(city,"Wrong")),"unverified")
            self.assertEqual(DAEMON.directory_status(vid,directory.replace(alias,"Another Club")),"unverified")
            self.assertEqual(DAEMON.directory_status(vid,"Status : Open"),"unverified")
            docs = DAEMON.room_documents(vid)
            pages = {docs["directory"]:directory,docs["profile"]:name+" "+profile}
            result = {"vid":vid}
            with mock.patch.object(DAEMON,"room_document",side_effect=lambda url:pages.get(url,"")):
                self.assertFalse(DAEMON.check_room_sources(venue,"batch",result))
                self.assertEqual(result["room_check"]["directory_status"],"open")
                self.assertTrue(result["room_check"]["profile_match"])
                self.assertEqual(result["room_check"]["tournament_evidence"],"unverified")
                blocked = {}
                DAEMON.check_room_sources(dict(venue,is_claimed=True),"batch",blocked)
                self.assertFalse(blocked)
            with mock.patch.object(DAEMON,"sb_insert_audit_rows") as audit, mock.patch.object(DAEMON,"sb_patch_venue") as patch:
                DAEMON.persist_room_checks([result],"batch")
                self.assertEqual(audit.call_args.args[0][0]["action"],"OBSERVE")
                self.assertEqual(set(audit.call_args.args[0][0]["new_data"]),{"room_check"})
                patch.assert_not_called()
            self.assertFalse(DAEMON.verified_window(result))

    def test_calendar_cannot_issue_tournaments_from_prices_or_recurrences(self):
        venue = dict(id=2934,name="Texas Double Deuce Social Club",address="309 W Hidden Creek Pkwy",city="Burleson")
        url = DAEMON.ROOM_CHANNELS[2934]["calendar"]
        location = {"name":"Texas Double Deuce","address":{"streetAddress":venue["address"],
                    "addressLocality":"Burleson","addressRegion":"TX"}}
        event = {"@type":"Event","name":"NLH Poker Tournament","description":"Buy-in $100",
                 "location":location,"startDate":"2026-12-30T19:00:00-06:00",
                 "eventStatus":"https://schema.org/EventScheduled"}
        def rows(item):
            page = '<script type="application/ld+json">'+json.dumps(item)+'</script>'
            return DAEMON.organizer_events(venue,"batch",page,url,self.today)
        result = rows(event)
        self.assertEqual(len(result),1)
        self.assertEqual(result[0]["event_date"],"2026-12-30")
        self.assertEqual(result[0]["start_time"],"7:00PM")
        for wrong in (dict(event,startDate="Mondays 7PM"),dict(event,startDate="2026-12-20T19:00:00-06:00"),
                      dict(event,startDate="2026-12-30T19:00:00-05:00"),dict(event,description="Tickets $100"),
                      dict(event,description="Buy-in $100+20"),dict(event,description="Buy-in $100 cancelled"),
                      dict(event,location=dict(location,name="Another Club")),
                      dict(event,location=dict(location,address=dict(location["address"],streetAddress="3509 SW Wilshire"))),
                      dict(event,eventStatus="https://schema.org/EventCancelled")):
            self.assertFalse(rows(wrong))

    def test_offline_room_document_is_not_operating_or_schedule_proof(self):
        venue = dict(id=2948,name="The White Rabbit",address="20626 Stone Oak Pkwy",city="San Antonio",
                     state="TX",venue_type="poker_club")
        result = {}
        with mock.patch.object(DAEMON,"room_document",side_effect=TimeoutError()):
            self.assertFalse(DAEMON.check_room_sources(venue,"batch",result))
        self.assertFalse(result["room_check"]["profile_match"])
        self.assertEqual(result["room_check"]["directory_status"],"unverified")
        self.assertNotIn("scope_check",result)

    def test_freeroll_post_is_historical_evidence_only(self):
        name,city,address,_ = DAEMON.TX_ROOMS[2934]
        venue = dict(id=2934,name=name,city=city,address=address,state="TX",venue_type="poker_club")
        _,alias,identity,profile = DAEMON.ROOM_DIRECTORIES[2934]
        docs = DAEMON.room_documents(2934)
        pages = {docs["directory"]:f"{alias} {identity} Type: Card Room 817-717-2222 Status : Open Omaha tournaments and cash games",
                 docs["profile"]:name+" "+profile, docs["operator"]:"309 W Hidden Creek Pkwy Burleson TX 76028",
                 docs["announcements"]:"Texas Double Deuce 817-717-2222 11/30/2026 POKER NIGHT TOMORROW FREE ROLL 12/31/2026 POKER NIGHT FREE ROLL",
                 docs["calendar"]:"Texas Double Deuce 309 W. Hidden Creek Pkwy 3rd Floor Burleson TX 76028 There are no upcoming events in this category"}
        result = {}
        with mock.patch.object(DAEMON,"room_document",side_effect=pages.get):
            self.assertFalse(DAEMON.check_room_sources(venue,"batch",result))
        self.assertEqual(result["room_check"]["last_freeroll_post"],"2026-11-30")
        self.assertEqual(result["room_check"]["calendar"],"no_upcoming_in_category")
        self.assertFalse(result.get("valid_empty"))
        self.assertFalse(result.get("records"))

    def test_texas_exact_day_pagination_and_other_room_in_same_city(self):
        item = ('<li class="tournament-item"><a class="venue" href="/poker-tournament/poker-house-burleson">'
                '<h2 class="venue-name">Poker House Fort Worth</h2></a></li>')
        def section(number, day, items):
            label = "today" if day==29 else "upcoming"
            return (f'<section id="upcoming-tournaments-list-{number}" class="{label}">'
                    f'<h2 id="header-2026-12-{day}">Date</h2>{items}</section>')
        page = (f'<link rel="canonical" href="{DAEMON.TX_DAY}">Texas Upcoming Tournaments'
                + section(0,29,item*25) + section(1,29,item) + section(1,30,item))
        aliases = DAEMON.TX_ROOMS[2934][-1]
        self.assertEqual(DAEMON.texas_day_count(page,self.today,aliases),26)
        for invalid in (page.replace(item,"",1),page.replace("Fort Worth","Double Deuce",1),
                        page.replace("venue-name","bad",1),page.replace("12-30","12-31"),
                        page.replace("list-1","list-2"),page.split(section(1,30,item))[0]):
            self.assertFalse(DAEMON.texas_day_count(invalid,self.today,aliases))

    def test_window_cannot_retire_or_promote_regional_observation(self):
        for vid in DAEMON.WINDOW_SOURCES:
            reason,url = DAEMON.WINDOW_SOURCES[vid]
            result = dict(vid=vid,scope_check=dict(reason=reason,url=url,html_hash="a"*64,
                          start="2026-12-29",end="2026-12-30"))
            if vid == 3480:
                self.assertTrue(DAEMON.venue_read_failed(result))
                result["scope_check"]["host_dates"] = ["2026-12-30"]
            self.assertFalse(DAEMON.venue_read_failed(result))
            with mock.patch.object(DAEMON,"sb_insert_audit_rows") as audit, mock.patch.object(DAEMON,"sb_patch_venue") as patch:
                DAEMON.persist_schedule_windows([result],"batch")
                audit.assert_called_once()
                patch.assert_called_once()
                fields = patch.call_args.args[1]
                self.assertEqual("schedule_last_scraped_at" in fields,vid not in DAEMON.TX_ROOMS and vid != 3480)
                self.assertNotIn("has_tournaments",fields)
                self.assertNotIn("schedule_scrape_url",fields)
            self.assertTrue(DAEMON.flush_after_read(result,1,100,101))
            self.assertFalse(DAEMON.flush_after_read(dict(result, records=[{}]),1,100,101))
            self.assertTrue(DAEMON.flush_after_read({},1,100,401))
            self.assertFalse(DAEMON.verified_window(dict(result,records=[{}])))
            for field,value in (("end","2026-12-28"),("url","https://wrong.test"),("html_hash","")):
                self.assertTrue(DAEMON.venue_read_failed(dict(result,scope_check=dict(result["scope_check"],**{field:value}))))

    def test_closed_commander_test_room_never_enters_public_schedule(self):
        self.assertNotIn(1996, DAEMON.WINDOW_SOURCES)
        self.assertFalse(DAEMON._admitted_schedule_venue_type(dict(id=1996,venue_type="poker_club")))
        self.assertFalse(DAEMON.verified_window(dict(vid=1996,scope_check={"reason":"commander_window"})))
        self.assertFalse(DAEMON._admitted_schedule_venue_type(dict(id=11,is_sandbox=True)))

    def test_current_speakeasy_month_requires_explicit_empty_calendar(self):
        page = ('76500 I-20, Gordon, TX<p id="evcal_cur"> December 2026</p>'
                '<div class="eventon_list_event no_events"><p class="no_events">No Events</p></div>')
        for html in (page,page.replace("December","November"),page.replace("No Events","Loading"),page+page):
            result = {}
            with mock.patch.object(DAEMON,"exact_event_page",return_value=html):
                DAEMON.schedule_window({"id":2945,"state":"TX"},None,"batch",result)
            self.assertEqual(bool(result),html == page)
            if result:
                self.assertEqual(result["scope_check"]["end"],"2026-12-31")

    def test_cash_only_requires_explicit_copy(self):
        for vid, (name, city, street, address, statement) in DAEMON.CASH_ROOM_LISTINGS.items():
            venue = dict(id=vid, state="TX", name=name, city=city, address=street, venue_type="poker_club")
            title = name + (" Poker Room" if vid == 2928 else ": San Antonio")
            body = f"<h1>{title}</h1> {address} {statement}"
            if vid == 2939:
                body += " There's no tournament schedule"
            for page in (body, body[:30]):
                result = {}
                with mock.patch.object(DAEMON,"room_index_page",return_value=page), mock.patch.object(
                        DAEMON,"exact_event_page",side_effect=[page,"23535 I-10 West Suite 3002, San Antonio"]):
                    DAEMON.schedule_window(venue,None,"batch",result)
                self.assertEqual(bool(result),page==body)


if __name__ == "__main__":
    unittest.main()
