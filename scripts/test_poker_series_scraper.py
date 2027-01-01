#!/usr/bin/env python3
"""Offline contract tests for live series discovery and source quarantine."""
import os as _os, sys as _sys  # every scripts/test_*.py stays off the network
_sys.path.insert(0, _os.path.dirname(_os.path.abspath(__file__)))
import offline_test_network  # noqa: E402
offline_test_network.install()

import io
import json
import os
import re
import sys
import unittest
from datetime import date, datetime, timezone
from pathlib import Path
from unittest import mock

SCRIPT_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(SCRIPT_DIR))
# Always the placeholder, never a key the shell happens to hold: with the real
# service key in the environment these tests would write fixture rows into
# production. And never the production URL: until December 10, 2026 the
# daemon and reconciliation tests sent scraper_metrics POSTs and poker_events
# reads to production, where each answered 401. Port 9 on loopback refuses at
# once, so those calls fail as a refused call does, on this machine only.
os.environ["SUPABASE_SERVICE_ROLE_KEY"] = "offline-test-key"
OFFLINE_SUPABASE_URL = "http://127.0.0.1:9"

import poker_series_scraper as scraper  # noqa: E402
scraper.SUPABASE_URL = OFFLINE_SUPABASE_URL
from poker_series_scraper import (  # noqa: E402
    build_series_parent_record,
    build_series_parent_refresh_patch,
    extract_pa_series_listing,
    extract_pokeratlas_html_events,
    fetch_with_retry,
    merge_series_catalog,
    pa_series_page_matches,
    select_physical_series_venue,
    series_events_fit_parent_window,
    source_series_identity_matches,
    venue_page_confirms_series,
)


class PokerSeriesDiscoveryTests(unittest.TestCase):
    def test_credential_loader_does_not_read_checkout_environment_files(self):
        with mock.patch.dict(os.environ, {}, clear=True), mock.patch.object(Path, 'read_text') as read:
            self.assertIsNone(scraper._load_supabase_key())
            read.assert_not_called()

    def tearDown(self):
        scraper.CURRENT_SESSION = None
        scraper.STOP_REQUESTED = False

    def test_listing_extracts_unique_canonical_series(self):
        page = """
        <a href="/poker-tournament-series/2026-daytona-beach-summer-classic-daytona-beach-2026">
          2026 Daytona Beach Summer Classic
        </a>
        <a href="https://www.pokeratlas.com/poker-tournament-series/rgps-golden-expedition-dc-mgm-national-harbor-2026?ref=list">
          RGPS: Golden Expedition D.C.
        </a>
        <a href="/poker-tournament-series/2026-daytona-beach-summer-classic-daytona-beach-2026">duplicate</a>
        <a href="/poker-tournament-series/search">Search</a>
        """
        rows = extract_pa_series_listing(page)
        self.assertEqual(2, len(rows))
        self.assertEqual(
            "pa_2026-daytona-beach-summer-classic-daytona-beach-2026",
            rows[0]["id"],
        )
        self.assertEqual("pokeratlas_live_listing", rows[1]["scrape_source"])

    def test_series_event_name_sanitizer_rejects_markup_and_decodes_entities(self):
        self.assertIsNone(scraper.sanitize_series_event_name("><head><meta charSet="))
        self.assertIsNone(scraper.sanitize_series_event_name("&gt;&lt;head&gt;"))
        self.assertIsNone(scraper.sanitize_series_event_name("script"))
        self.assertIsNone(scraper.sanitize_series_event_name("id="))
        self.assertEqual(
            "NLH w/Rebuys & Add-On",
            scraper.sanitize_series_event_name("NLH w/Rebuys &amp; Add-On"),
        )
        self.assertEqual(
            "High Roller - Final",
            scraper.sanitize_series_event_name("High Roller &mdash; Final"),
        )

    def test_event_dates_must_fit_the_exact_parent_series_window(self):
        series = {"start_date": "2099-09-10", "end_date": "2099-09-20"}
        self.assertEqual(
            series_events_fit_parent_window(
                series,
                [{"start_date": "2099-09-12", "end_date": "2099-09-13"}],
            ),
            (True, "matched"),
        )
        self.assertEqual(
            series_events_fit_parent_window(
                series, [{"start_date": "2099-08-01"}],
            ),
            (False, "event_start_date_outside_parent_window"),
        )

    def test_the_window_guard_allows_the_same_day_of_slack_as_the_year_pickers(self):
        # 2026-11-29: Rock 'n' Roll Poker Open, header Nov 18 - Dec 2, first
        # row a Nov 17 satellite. The picker kept it; the guard then dropped
        # all 106 events.
        series = {"start_date": "2026-11-18", "end_date": "2026-12-02"}
        self.assertEqual(
            "2026-11-17",
            scraper.series_event_date("Nov", "17", 2026, ("2026-11-18", "2026-12-02")),
        )
        self.assertEqual(
            (True, "matched"),
            series_events_fit_parent_window(
                series, [{"start_date": "2026-11-17"}, {"start_date": "2026-12-03"}],
            ),
        )
        self.assertEqual(
            (False, "event_start_date_outside_parent_window"),
            series_events_fit_parent_window(series, [{"start_date": "2026-11-16"}]),
        )

    def test_missing_parent_window_does_not_invent_date_bounds(self):
        self.assertEqual(
            series_events_fit_parent_window(
                {"start_date": None, "end_date": None},
                [{"start_date": "2099-08-01"}],
            ),
            (True, "parent_window_unavailable"),
        )

    def test_missing_scrapling_fails_closed_without_urllib_source_fetch(self):
        real_import = __import__

        def import_without_scrapling(name, *args, **kwargs):
            if name == "scrapling.fetchers":
                raise ImportError("scrapling unavailable")
            return real_import(name, *args, **kwargs)

        before = scraper.RUN_ERRORS["series_errors"]
        with mock.patch("builtins.__import__", side_effect=import_without_scrapling), mock.patch.object(
            scraper.urllib.request, "urlopen",
        ) as urlopen:
            result = scraper.scrapling_fetch("https://example.test/schedule")

        self.assertEqual(("", 0, b"", ""), result)
        self.assertEqual(before + 1, scraper.RUN_ERRORS["series_errors"])
        urlopen.assert_not_called()

    @staticmethod
    def _next_data_html(payload):
        return (
            '<script id="__NEXT_DATA__" type="application/json">'
            + json.dumps(payload)
            + "</script>"
        )

    def test_next_data_requires_an_explicit_event_collection(self):
        partial_html = (
            '<script id="__NEXT_DATA__" type="application/json">'
            + json.dumps({
                "props": {"pageProps": {"event": {
                    "name": "Partial Event", "buyIn": 300,
                    "startDate": "2026-10-01",
                }}},
            })
            + "</script>"
        )
        partial = scraper.pa_next_data_reconciliation_evidence(
            partial_html, [{"event_uid": "partial"}],
        )
        self.assertFalse(partial["complete"])
        self.assertEqual(partial["reason"], "no_explicit_event_collection")

    def test_next_data_without_declared_total_is_additive_only(self):
        events = [
            {"name": "Event One", "buyIn": 300, "startDate": "2026-10-01"},
            {"name": "Event Two", "buyIn": 400, "startDate": "2026-10-02"},
        ]
        evidence = scraper.pa_next_data_reconciliation_evidence(
            self._next_data_html({
                "props": {"pageProps": {
                    "hasNextPage": False,
                    "events": events,
                }},
            }),
            [{"event_uid": "one"}, {"event_uid": "two"}],
        )
        self.assertFalse(evidence["complete"])
        self.assertEqual(evidence["reason"], "declared_event_count_missing")

    def test_next_data_nonterminal_page_is_additive_only(self):
        events = [
            {"name": "Event One", "buyIn": 300, "startDate": "2026-10-01"},
            {"name": "Event Two", "buyIn": 400, "startDate": "2026-10-02"},
        ]
        evidence = scraper.pa_next_data_reconciliation_evidence(
            self._next_data_html({
                "props": {"pageProps": {
                    "totalEvents": 2,
                    "hasNextPage": True,
                    "events": events,
                }},
            }),
            [{"event_uid": "one"}, {"event_uid": "two"}],
        )
        self.assertFalse(evidence["complete"])
        self.assertEqual(evidence["reason"], "pagination_not_terminal")

    def test_next_data_ancestor_total_binds_to_nested_collection(self):
        events = [
            {"name": "Event One", "buyIn": 300, "startDate": "2026-10-01"},
            {"name": "Event Two", "buyIn": 400, "startDate": "2026-10-02"},
        ]
        evidence = scraper.pa_next_data_reconciliation_evidence(
            self._next_data_html({
                "props": {"pageProps": {
                    "totalEvents": 99,
                    "hasNextPage": False,
                    "wrapper": {"events": events},
                }},
            }),
            [{"event_uid": "one"}, {"event_uid": "two"}],
        )
        self.assertFalse(evidence["complete"])
        self.assertEqual(evidence["reason"], "declared_event_count_mismatch")

    def test_next_data_matching_total_and_terminal_page_can_reconcile(self):
        events = [
            {"name": "Event One", "buyIn": 300, "startDate": "2026-10-01"},
            {"name": "Event Two", "buyIn": 400, "startDate": "2026-10-02"},
        ]
        complete_html = self._next_data_html({
            "props": {"pageProps": {
                "totalEvents": 2,
                "pageInfo": {"hasNextPage": False},
                "events": events,
            }},
        })
        complete = scraper.pa_next_data_reconciliation_evidence(
            complete_html, [{"event_uid": "one"}, {"event_uid": "two"}],
        )
        self.assertTrue(complete["complete"])
        self.assertEqual(complete["expected_event_count"], 2)

        mismatched_html = complete_html.replace('"totalEvents": 2', '"totalEvents": 3')
        mismatch = scraper.pa_next_data_reconciliation_evidence(
            mismatched_html, [{"event_uid": "one"}, {"event_uid": "two"}],
        )
        self.assertFalse(mismatch["complete"])
        self.assertEqual(mismatch["reason"], "declared_event_count_mismatch")

    def test_live_catalog_precedes_and_updates_master(self):
        master = [
            {"id": "pa_old", "name": "Old"},
            {"id": "pa_current", "name": "Stale Name", "curated": True},
        ]
        live = [
            {
                "id": "pa_current",
                "name": "Current Name",
                "source_url": "https://example.test/current",
            }
        ]
        rows = merge_series_catalog(master, live)
        self.assertEqual(["pa_current", "pa_old"], [row["id"] for row in rows])
        self.assertEqual("Current Name", rows[0]["name"])
        self.assertTrue(rows[0]["curated"])

    def test_exact_canonical_slug_is_authoritative(self):
        series = {
            "id": "pa_2026-daytona-beach-summer-classic-daytona-beach-2026",
            "name": "2026 Daytona Beach Summer Classic",
        }
        page = """
        <html><head>
        <link rel="canonical" href="https://www.pokeratlas.com/poker-tournament-series/2026-daytona-beach-summer-classic-daytona-beach-2026">
        <title>Daytona Beach Summer Classic | PokerAtlas</title>
        </head></html>
        """
        self.assertTrue(pa_series_page_matches(series, page, "unused"))

    def test_mismatched_canonical_series_is_quarantined(self):
        series = {"id": "2644", "name": "Rivers Casino Poker Series"}
        page = """
        <html><head>
        <link rel="canonical" href="https://www.pokeratlas.com/poker-tournament-series/electric-city-mini-event-2026">
        <title>Electric City Mini Event | PokerAtlas</title>
        </head><body><h1>Electric City Mini Event</h1></body></html>
        """
        self.assertFalse(pa_series_page_matches(series, page, "unused"))

    def test_room_canonical_cannot_authorize_choctaw_series(self):
        series = {"id": "pa_choctaw-classic", "name": "Choctaw Classic"}
        page = """
        <html><head>
        <link rel="canonical" href="https://www.pokeratlas.com/poker-room/choctaw">
        <title>Choctaw Poker Tournaments | PokerAtlas</title>
        </head><body><h1>Choctaw Poker Tournaments</h1></body></html>
        """
        self.assertFalse(pa_series_page_matches(
            series, page,
            "https://www.pokeratlas.com/poker-tournament-series/choctaw-classic",
        ))

    def test_room_canonical_cannot_authorize_wynn_series(self):
        series = {
            "id": "pa_wynn-signature-series",
            "name": "Wynn Signature Series",
        }
        page = """
        <html><head>
        <link rel="canonical" href="https://www.pokeratlas.com/poker-room/wynn">
        <title>Wynn Poker Tournaments | PokerAtlas</title>
        </head><body><h1>Wynn Poker Tournaments</h1></body></html>
        """
        self.assertFalse(pa_series_page_matches(
            series, page,
            "https://www.pokeratlas.com/poker-tournament-series/wynn-signature-series",
        ))

    def test_single_generic_token_is_not_series_identity(self):
        series = {"id": "pa_classic", "name": "Classic"}
        page = """
        <html><head><title>Classic Poker Tournament | PokerAtlas</title></head>
        <body><h1>Classic Poker Tournament</h1></body></html>
        """
        self.assertFalse(pa_series_page_matches(
            series, page,
            "https://www.pokeratlas.com/poker-tournament-series/classic",
        ))

    def test_aggregator_identity_ignores_generic_casino_series_words(self):
        self.assertFalse(source_series_identity_matches(
            "Isle Casino Poker Series",
            "2026 Gladiator Series Casino Lisboa",
        ))
        self.assertTrue(source_series_identity_matches(
            "Foxwoods Poker Classic",
            "2026 Foxwoods Poker Classic",
        ))

    def test_cardplayer_identity_cannot_cross_near_named_series(self):
        self.assertFalse(source_series_identity_matches(
            "Cherokee Poker Classic", "Cherokee Nation Poker Series",
        ))
        self.assertFalse(source_series_identity_matches(
            "Cherokee Nation Poker Series", "Cherokee Poker Classic",
        ))
        self.assertFalse(source_series_identity_matches(
            "Gulf Coast Poker Championship", "Northwest Poker Championship",
        ))
        self.assertFalse(source_series_identity_matches(
            "Northwest Poker Championship", "Gulf Coast Poker Championship",
        ))

    def test_venue_fallback_uses_physical_rows_and_requires_series_copy(self):
        venues = [
            {"id": 2642, "name": "Foxwoods Poker Classic", "venue_type": "series", "state": "CT"},
            {"id": 1835, "name": "Foxwoods Resort Casino", "venue_type": "casino", "state": "CT"},
        ]
        selected = select_physical_series_venue("Foxwoods Poker Classic", "CT", venues)
        self.assertEqual(selected["id"], 1835)
        self.assertFalse(venue_page_confirms_series(
            "Foxwoods Poker Classic", "Foxwoods Resort Casino",
            "<h1>Foxwoods Poker Room Daily Tournaments</h1>",
        ))
        self.assertTrue(venue_page_confirms_series(
            "Foxwoods Poker Classic", "Foxwoods Resort Casino",
            "<h1>Foxwoods Poker Classic Schedule</h1>",
        ))

    def test_venue_fallback_infers_series_state_before_name_matching(self):
        venues = [
            {"id": 2665, "name": "Fort McDowell Poker Series", "venue_type": "series", "state": "AZ"},
            {"id": 2276, "name": "Fort Worth Poker Club", "venue_type": "poker_club", "state": "TX"},
        ]
        self.assertIsNone(select_physical_series_venue(
            "Fort McDowell Poker Series", "", venues,
        ))

    def test_generic_listing_redirect_is_quarantined(self):
        series = {"id": "pa_missing-summer-classic-2026", "name": "Missing Summer Classic"}
        page = """
        <html><head>
        <link rel="canonical" href="https://www.pokeratlas.com/poker-tournament-series">
        <title>Poker Tournament Series | PokerAtlas</title>
        </head><body><h1>Poker Tournament Series</h1></body></html>
        """
        self.assertFalse(pa_series_page_matches(series, page, "unused"))

    def test_structured_html_containers_do_not_treat_guarantees_as_buyins(self):
        page = """
        <ol>
          <li class="panel panel-stripe tournament-item one-time">
            <span class="month">Sep</span><span class="day">2</span>
            <span class="hour">12:10pm</span>
            <span class="detail event-number">Series Event</span>
            <span class="detail starting-time-name">Day 1A</span>
            <span class="detail name">NLH Summer Classic</span>
            <div class="buy-in">$300</div><div class="type">NL Holdem</div>
            <li class="detail">30,000 chips</li><li class="detail">30 min levels</li>
            <li class="detail"><abbr title="$100,000 Guaranteed">$100K Gtd</abbr></li>
          </li>
          <li class="panel panel-stripe tournament-item one-time series-event">
            <span class="month">Sep</span><span class="day">3</span>
            <span class="hour">5:10pm</span>
            <span class="detail starting-time-name">- Day 1B</span>
            <span class="detail name">NLH Summer Classic</span>
            <div class="buy-in">$300</div><div class="type">NL Holdem</div>
            <li class="detail"><abbr title="$100,000 Guaranteed">$100K Gtd</abbr></li>
          </li>
        </ol>
        """
        rows = extract_pokeratlas_html_events(
            page,
            "pa_2026-daytona-beach-summer-classic-daytona-beach-2026",
            "2026 Daytona Beach Summer Classic",
            "00000000-0000-0000-0000-000000000001",
            "https://example.test/series",
            "a" * 64,
        )
        self.assertIsNotNone(rows)
        self.assertEqual(2, len(rows))
        self.assertEqual([300, 300], [row["buy_in"] for row in rows])
        self.assertEqual([100000, 100000], [row["guarantee"] for row in rows])
        self.assertEqual("Day 1A NLH Summer Classic", rows[0]["event_name"])
        self.assertEqual("Day 1B NLH Summer Classic", rows[1]["event_name"])
        self.assertEqual("pokeratlas_html", rows[0]["source"])
        self.assertEqual("scraped_inferred", rows[0]["data_quality"])

        parent = build_series_parent_record(
            {
                "series_uid": "pa_2026-daytona-beach-summer-classic-daytona-beach-2026",
                "series_name": "Verbose listing label",
                "canonical_series_name": "2026 Daytona Beach Summer Classic",
                "resolved_url": "https://example.test/series",
                "source": "pokeratlas_html",
                "found": True,
                "events": rows,
            },
            "00000000-0000-0000-0000-000000000001",
        )
        self.assertIsNotNone(parent)
        self.assertEqual("2026 Daytona Beach Summer Classic", parent["series_name"])
        self.assertEqual("scraped_inferred", parent["data_quality"])
        self.assertEqual(2, parent["events_count"])

    def test_structured_html_empty_stack_placeholder_does_not_abort_page(self):
        page = """
        <ol>
          <li class="panel panel-stripe tournament-item one-time">
            <span class="month">Mar</span><span class="day">25</span>
            <span class="hour">12:10pm</span>
            <span class="detail starting-time-name">Day 1A</span>
            <span class="detail name">NLH Road to Riches</span>
            <div class="buy-in">$300</div><div class="type">NL Holdem</div>
            <li class="detail">, chips</li><li class="detail">30 min levels</li>
          </li>
        </ol>
        """
        rows = extract_pokeratlas_html_events(
            page,
            "pa_100k-road-to-riches-march-26-live-casino-philadelphia-2026",
            "$100K Road to Riches - March '26",
            "00000000-0000-0000-0000-000000000001",
            "https://example.test/series",
            "a" * 64,
        )

        self.assertIsNotNone(rows)
        self.assertEqual(1, len(rows))
        self.assertIsNone(rows[0]["starting_stack"])
        self.assertEqual("Day 1A NLH Road to Riches", rows[0]["event_name"])

    def test_replacement_session_is_reused_by_later_series_sources(self):
        class Response:
            status = 200
            body = b"verified tournament schedule"

        class DeadSession:
            def __init__(self):
                self.closed = False

            def fetch(self, *_args, **_kwargs):
                raise RuntimeError("Target page, context or browser has been closed")

            def close(self):
                self.closed = True

        class ReplacementSession:
            def __init__(self):
                self.fetches = 0

            def fetch(self, *_args, **_kwargs):
                self.fetches += 1
                return Response()

        dead = DeadSession()
        replacement = ReplacementSession()
        with mock.patch.object(scraper, "create_session", return_value=replacement) as create:
            first = fetch_with_retry(dead, "https://example.test/one", retries=2)
            second = fetch_with_retry(dead, "https://example.test/two", retries=1)

        self.assertTrue(dead.closed)
        self.assertEqual(1, create.call_count)
        self.assertIs(scraper.CURRENT_SESSION, replacement)
        self.assertEqual(2, replacement.fetches)
        self.assertEqual(200, first[1])
        self.assertEqual(200, second[1])

    def test_main_cycle_contains_a_graceful_daemon_stop_gate(self):
        source = Path(scraper.__file__).read_text()
        self.assertIn("if STOP_REQUESTED:", source)
        self.assertIn("flushing confirmed work before exit", source)
        self.assertIn("suppressed series pending manual source repair", source)
        self.assertIn("sys.exit(1)", source)

    def test_daemon_integrity_errors_use_bounded_backoff_without_exit(self):
        errors = {key: 0 for key in scraper.RUN_ERRORS}
        errors["series_errors"] = 1
        streak = 0
        observed_delays = []

        for _ in range(7):
            control = scraper.daemon_cycle_control(0, errors, streak)
            self.assertTrue(control["degraded"])
            self.assertFalse(control["refresh_liveness"])
            streak = control["error_streak"]
            observed_delays.append(control["sleep_seconds"])

        self.assertEqual([300, 900, 1800, 3600, 21600, 21600, 21600], observed_delays)
        source = Path(scraper.__file__).read_text()
        self.assertNotIn(
            "exiting so launchd can restart instead of reporting healthy",
            source,
        )
        self.assertIn("keeping daemon alive for bounded producer retry", source)

    def test_degraded_series_cycle_with_confirmed_rows_refreshes_only_liveness(self):
        errors = {key: 0 for key in scraper.RUN_ERRORS}
        errors["patch_failed"] = 1

        control = scraper.daemon_cycle_control(14, errors, 2)

        self.assertTrue(control["degraded"])
        self.assertTrue(control["refresh_liveness"])
        self.assertEqual(3, control["error_streak"])
        self.assertEqual(1800, control["sleep_seconds"])

    def test_clean_series_cycle_resets_error_backoff(self):
        control = scraper.daemon_cycle_control(
            0,
            {key: 0 for key in scraper.RUN_ERRORS},
            4,
        )

        self.assertFalse(control["degraded"])
        self.assertFalse(control["refresh_liveness"])
        self.assertEqual(0, control["error_streak"])
        self.assertEqual(6 * 60 * 60, control["sleep_seconds"])

    def test_healthy_empty_cycles_survive_twelve_hours_without_restart(self):
        elapsed = [0]
        cycles = []
        def cycle():
            cycles.append(elapsed[0])
            if len(cycles) == 3:
                scraper.STOP_REQUESTED = True
            return 0
        def sleep(seconds):
            elapsed[0] += seconds
        with (mock.patch.object(scraper, "main", side_effect=cycle),
              mock.patch.object(scraper.time, "sleep", side_effect=sleep),
              mock.patch.object(scraper.time, "time", side_effect=lambda: elapsed[0]),
              mock.patch.object(scraper, "log"),
              mock.patch("signal.signal"),
              mock.patch.dict(scraper.RUN_ERRORS, {k: 0 for k in scraper.RUN_ERRORS}, clear=True)):
            scraper.run_daemon()
        self.assertEqual([0, 21600, 43200], cycles)

    def test_daemon_programming_failure_remains_a_failure(self):
        with (mock.patch.object(scraper, "main", side_effect=TypeError("broken cycle")),
              mock.patch.object(scraper, "log"), mock.patch("signal.signal"),
              mock.patch("traceback.print_exc")):
            with self.assertRaises(SystemExit) as stopped:
                scraper.run_daemon()
        self.assertEqual(1, stopped.exception.code)

    def test_numeric_official_source_is_fetched_once_and_identity_checked(self):
        wrong_page = """
        <html><head><title>Casino Lisboa Poker Tournaments</title></head>
        <body><h1>2026 Gladiator Series Casino Lisboa</h1></body></html>
        """
        with (
            mock.patch.object(
                scraper,
                "fetch_with_retry",
                return_value=(wrong_page, 200, wrong_page.encode(), "b" * 64),
            ) as fetch,
            mock.patch.object(scraper, "_try_cardplayer", return_value=[]),
            mock.patch.object(scraper, "_try_bravo_venue", return_value=[]),
            mock.patch.object(scraper, "save_evidence", return_value="evidence.json"),
        ):
            result = scraper.scrape_series(
                {
                    "id": "2687",
                    "name": "Isle Casino Poker Series",
                    "source_url": "https://www.cardplayer.com/poker-tournaments/123",
                },
                object(),
                "00000000-0000-0000-0000-000000000001",
            )

        self.assertEqual(fetch.call_count, 1)
        self.assertFalse(result["found"])
        self.assertIn("source_identity_mismatch", result["flags"])

    def test_official_venue_page_rejects_wynn_signature_token_collision(self):
        page = """
          <html><head><title>Wynn Las Vegas Poker Room</title></head>
          <body><h1>Wynn Poker</h1><p>Enjoy our signature cocktails.</p>
          <div class="event">Daily poker tournaments September 20, 2099</div>
          </body></html>
        """
        self.assertFalse(venue_page_confirms_series(
            "Wynn Signature Series", "Wynn Las Vegas", page,
        ))

    def test_official_venue_page_rejects_choctaw_daily_classic_token_collision(self):
        page = """
          <html><head><title>Choctaw Casino Poker Tournaments</title></head>
          <body><h1>Choctaw Poker Room</h1>
          <p>Daily tournaments are available.</p>
          <p>Visit our classic steakhouse before September 20, 2099.</p>
          </body></html>
        """
        self.assertFalse(venue_page_confirms_series(
            "Choctaw Daily Classic", "Choctaw Casino Resort", page,
        ))

    def test_official_venue_page_accepts_source_owned_series_heading(self):
        page = """
          <title>Wynn Signature Series Schedule</title>
          <h1>Wynn Signature Series</h1>
          <div class="event">September 20, 2099 - $600 Buy-In</div>
        """
        self.assertTrue(venue_page_confirms_series(
            "Wynn Signature Series", "Wynn Las Vegas", page,
        ))

    def test_fetched_but_unresolved_series_marks_run_failed(self):
        for counter in scraper.RUN_ERRORS:
            scraper.RUN_ERRORS[counter] = 0
        self.assertTrue(scraper.record_unresolved_series_attempt({
            "found": False, "skipped": False, "events": [],
        }))
        self.assertEqual(scraper.RUN_ERRORS["series_errors"], 1)

    def test_paged_read_discards_partial_rows_on_later_page_failure(self):
        class Response:
            def __enter__(self):
                return self

            def __exit__(self, *_args):
                return False

            def read(self):
                return b'[{"series_uid":"first"}]'

        for counter in scraper.RUN_ERRORS:
            scraper.RUN_ERRORS[counter] = 0
        with mock.patch.object(
            scraper.urllib.request, "urlopen",
            side_effect=[Response(), OSError("page two failed")],
        ):
            self.assertIsNone(scraper.sb_get_paged(
                "poker_series", "?select=series_uid", limit=1,
            ))
        self.assertEqual(scraper.RUN_ERRORS["series_errors"], 1)

    def test_explicit_target_cannot_bypass_database_suppression(self):
        with (
            mock.patch.object(
                scraper.json,
                "load",
                return_value={"master_list": [{"id": "2751", "name": "Kings Poker Room Series"}]},
            ),
            mock.patch.object(
                scraper,
                "sb_get_paged",
                return_value=[{
                    "series_uid": "2751",
                    "state": "",
                    "events_scraped": False,
                    "events_count": 0,
                    "scrape_url": None,
                    "source_url": None,
                    "last_scraped": None,
                    "start_date": None,
                    "end_date": None,
                    "is_suppressed": True,
                }],
            ),
        ):
            rows = scraper.load_missing_series(filter_slug="2751")
        self.assertEqual(rows, [])

    def test_existing_suppressed_parent_refuses_child_writes(self):
        class Response:
            def __enter__(self):
                return self

            def __exit__(self, *_args):
                return False

            def read(self):
                return io.BytesIO(json.dumps([
                    {"series_uid": "2751", "is_suppressed": True}
                ]).encode()).read()

        result = {
            "series_uid": "2751",
            "series_name": "Kings Poker Room Series",
            "canonical_series_name": "Kings Poker Room Series",
            "resolved_url": "https://example.test/series",
            "source": "pokeratlas_html",
            "found": True,
            "events": [{
                "buy_in": 200,
                "start_date": "2026-09-20",
                "scrape_html_hash": "a" * 64,
                "scrape_timestamp": "2026-09-06T20:00:00+00:00",
                "source": "pokeratlas_html",
            }],
        }
        with mock.patch.object(scraper.urllib.request, "urlopen", return_value=Response()):
            self.assertFalse(scraper.sb_ensure_series_parent(
                result, "00000000-0000-0000-0000-000000000001"
            ))

    def test_existing_parent_refresh_has_complete_current_provenance(self):
        result = {
            "series_uid": "pa_current",
            "series_name": "Current Series",
            "canonical_series_name": "Current Series",
            "resolved_url": "https://www.pokeratlas.com/poker-tournament-series/current",
            "source": "pokeratlas_html",
            "found": True,
            "events": [{
                "event_uid": "event-one", "buy_in": 300,
                "start_date": "2099-09-20", "source": "pokeratlas_html",
                "scrape_html_hash": "a" * 64,
                "scrape_timestamp": "2099-09-01T12:00:00+00:00",
            }],
        }
        patch = build_series_parent_refresh_patch(result, "batch-current")
        self.assertEqual(patch["source"], "pokeratlas_html")
        self.assertEqual(patch["data_quality"], "scraped_inferred")
        self.assertEqual(patch["scrape_confidence"], "low")
        self.assertEqual(patch["scrape_html_hash"], "a" * 64)
        self.assertEqual(
            patch["source_url"],
            "https://www.pokeratlas.com/poker-tournament-series/current",
        )
        self.assertEqual(patch["scrape_batch_id"], "batch-current")

    def test_manual_parent_refresh_preserves_curated_provenance(self):
        result = {
            "series_uid": "manual-series", "series_name": "Manual Series",
            "resolved_url": "https://scraper.test/current", "source": "source_url",
            "found": True,
            "events": [{
                "buy_in": 500, "start_date": "2099-10-01",
                "scrape_html_hash": "b" * 64,
                "scrape_timestamp": "2099-09-01T12:00:00+00:00",
                "source": "source_url",
            }],
        }
        patch = build_series_parent_refresh_patch(
            result, "scraper-batch", preserve_manual=True,
        )
        for field in (
            "source", "source_url", "scrape_url", "data_quality",
            "scrape_confidence", "scrape_html_hash", "scrape_timestamp",
            "scrape_batch_id", "series_name",
        ):
            self.assertNotIn(field, patch)
        self.assertTrue(patch["events_scraped"])
        self.assertEqual(patch["events_count"], 1)


class SeriesVenueMatchingFollowsTheDirectory(unittest.TestCase):
    """2026-12-01: Source 4 matched series to rooms through a checked-in
    catalog that still held retired rooms and their dead websites."""

    def setUp(self):
        scraper._LISTED_ROOMS_CACHE = None

    def tearDown(self):
        scraper._LISTED_ROOMS_CACHE = None

    def test_listed_rooms_come_from_the_database_with_the_listed_room_rule(self):
        rows = [{"id": 1, "name": "Graton Resort & Casino", "state": "CA", "venue_type": "casino"}]
        with mock.patch.object(scraper, "sb_get_paged", return_value=rows) as get:
            self.assertEqual(scraper.listed_directory_rooms(), rows)
            self.assertEqual(scraper.listed_directory_rooms(), rows)
        get.assert_called_once()
        table, params = get.call_args.args
        self.assertEqual(table, "poker_venues")
        for rule in ("is_active=eq.true", "is_suppressed=eq.false", "canonical_venue_id=is.null",
                     "venue_type=not.in.(series,tour,home_game)",
                     "or=(source.is.null,source.neq.self_registration,data_quality.in.(scraped_verified,canonical))"):
            self.assertIn(rule, params)

    def test_a_failed_read_is_not_cached_and_source_4_skips(self):
        with mock.patch.object(scraper, "sb_get_paged", return_value=None):
            self.assertEqual(scraper.listed_directory_rooms(), [])
            self.assertIsNone(scraper._LISTED_ROOMS_CACHE)
            with mock.patch.object(scraper, "scrapling_fetch") as fetch:
                self.assertEqual(scraper._try_bravo_venue("pa_x", "Graton Poker Series", "b", None, "CA"), [])
                fetch.assert_not_called()

    def test_source_4_never_reads_the_checked_in_catalog(self):
        source = (SCRIPT_DIR / "poker_series_scraper.py").read_text()
        self.assertNotIn("PROJECT_ROOT / 'data' / 'all-venues.json'", source)


class LiveListingAndCardPlayerCoverage(unittest.TestCase):
    """2026-11-29: the series collector read only page 1 of the PokerAtlas
    listing, stored whole cards as series names, failed every run on series
    with no published schedule, and its CardPlayer reader used a disallowed
    search URL and looked for buy-ins on series rows."""

    PA_CARDS = """
    <a href="/poker-tournament-series/tampa-december-2026-mega-stack-hard-rock-tampa-2026">
      <div class="series"><div class="logo"><img alt="Tampa"></div></div>
      <div class="series-meta"><h2><span class="location"> Tampa, FL </span></h2>
      <div class="details"><div class="event"><span class="title"> Tampa December 2026 Mega Stack </span>
      <span class="venue"> Seminole Hard Rock Tampa </span></div>
      <div class="other"><span class="date">Dec 3 - 6, 2026</span></div></div></div>
    </a>
    <a href="/poker-tournament-series/deepstack-extravaganza-iv-2026-venetian-las-vegas-2026">
      <div class="series-meta"><h2><span class="location"> Las Vegas, NV </span></h2>
      <div class="details"><div class="event"><span class="title"> DeepStack Extravaganza IV 2026 </span>
      <span class="venue"> Venetian Las Vegas </span></div>
      <div class="other"><span class="date">Nov 16 - Dec 23, 2026</span><span class="count">64 Events</span></div></div></div>
    </a>
    <a href="/poker-tournament-series/kelowna-cup-chances-casino-kelowna-2026">
      <div class="series-meta"><h2><span class="location"> Kelowna, BC </span></h2>
      <div class="details"><div class="event"><span class="title"> Kelowna Cup </span>
      <span class="venue"> Chances Casino Kelowna </span></div>
      <div class="other"><span class="date">Oct 30 - Feb 26, 2027</span><span class="count">16 Events</span></div></div></div>
    </a>
    """

    CP_LISTING = """
    <table class="w-100 cp-poker-table"><thead><tr><th>Dates</th><th>Series</th><th>Casino</th></tr></thead><tbody>
    <tr data-seriesid="1776883"> <td>Nov 29, &#039;26 - Dec 20, &#039;26</td>
      <td> <a class="brown-color" data-series_id="1776883" href="https://www.cardplayer.com/poker-tournaments/1776883-2026-aria-poker-open"> 2026 Aria Poker Open </a> </td>
      <td> <a class="brown-color" href="https://www.cardplayer.com/poker-tournaments?search%5Bquery%5D=Aria">Aria Resort &#8211; Casino</a> <span class="d-block">Las Vegas</span> </td>
      <td></td><td></td><td></td></tr>
    <tr data-seriesid="1500001"> <td>Nov 30, &#039;25 - Dec 21, &#039;25</td>
      <td> <a href="https://www.cardplayer.com/poker-tournaments/1500001-2025-aria-poker-open"> 2025 Aria Poker Open </a> </td>
      <td> <a href="#">Aria Resort &#8211; Casino</a> <span class="d-block">Las Vegas</span> </td></tr>
    </tbody></table>
    """

    CP_SERIES_PAGE = """
    <html><head><title>2026 Aria Poker Open Schedule (Nov 29, '26 - Dec 20, '26) - Poker Tournaments</title></head>
    <body><h1>2026 Aria Poker Open</h1>
    <table class="w-100 cp-poker-table"><tr><th>Event</th><th>Starts</th><th>Days</th><th>Buy-In</th><th>POY</th><th>Coverage</th></tr>
    <tr><td> <a href="https://www.cardplayer.com/poker-tournaments/1776883-2026-aria-poker-open/1776995"> $600 Pot-Limit Omaha $30K GTD </a> </td><td> Nov 29 </td><td> 1 </td><td> $600 </td><td></td><td></td></tr>
    <tr><td> <a href="#"> $250 No-Limit Hold'em $10K GTD </a> </td><td> Nov 29 </td><td> 1 </td><td> $250 </td><td></td><td></td></tr>
    <tr><td> <a href="#"> $10,100 No-Limit Hold'em Main Event* </a> </td><td> Dec 18 </td><td> 3 </td><td> $10,100 </td><td></td><td></td></tr>
    <tr><td> <a href="#"> Outside The Window </a> </td><td> Mar 2 </td><td> 1 </td><td> $100 </td><td></td><td></td></tr>
    <tr><td colspan="6">* Indicates multiple starting days</td></tr>
    </table></body></html>
    """

    def test_listing_reads_title_venue_location_dates_and_count(self):
        rows = {row["id"]: row for row in extract_pa_series_listing(self.PA_CARDS)}
        tampa = rows["pa_tampa-december-2026-mega-stack-hard-rock-tampa-2026"]
        self.assertEqual("Tampa December 2026 Mega Stack", tampa["name"])
        self.assertEqual("Seminole Hard Rock Tampa", tampa["venue_name"])
        self.assertEqual(("Tampa", "FL"), (tampa["city"], tampa["state"]))
        self.assertEqual(("2026-12-03", "2026-12-06"), (tampa["start_date"], tampa["end_date"]))
        self.assertEqual("pending", tampa["schedule_status"])
        deepstack = rows["pa_deepstack-extravaganza-iv-2026-venetian-las-vegas-2026"]
        self.assertEqual(("2026-11-16", "2026-12-23"), (deepstack["start_date"], deepstack["end_date"]))
        self.assertEqual(64, deepstack["listed_event_count"])
        self.assertEqual("published", deepstack["schedule_status"])
        kelowna = rows["pa_kelowna-cup-chances-casino-kelowna-2026"]
        self.assertEqual(("2026-10-30", "2027-02-26"), (kelowna["start_date"], kelowna["end_date"]))

    def test_listing_dates_never_guess(self):
        self.assertEqual((None, None), scraper.parse_pa_listing_dates("Coming Soon"))
        self.assertEqual((None, None), scraper.parse_pa_listing_dates("Feb 30 - 31, 2026"))
        self.assertEqual(("2026-12-05", "2026-12-05"), scraper.parse_pa_listing_dates("Dec 5, 2026"))

    def test_listing_pages_after_the_first(self):
        self.assertEqual(scraper.PA_SERIES_LISTING_URL, scraper.pa_series_listing_page_url(1))
        self.assertTrue(scraper.pa_series_listing_page_url(2).endswith("?page=2"))
        main_src = Path(scraper.__file__).read_text()
        self.assertIn("pa_series_listing_page_url(listing_page)", main_src)

    def test_unpublished_series_check_cardplayer_only_then_wait(self):
        pending = next(row for row in extract_pa_series_listing(self.PA_CARDS)
                       if row["schedule_status"] == "pending")
        with (
            mock.patch.object(scraper, "fetch_with_retry") as fetch,
            mock.patch.object(scraper, "_try_cardplayer", return_value=[]) as cardplayer,
            mock.patch.object(scraper, "_try_bravo_venue") as bravo,
        ):
            result = scraper.scrape_series(pending, object(), "00000000-0000-0000-0000-000000000001")
        self.assertEqual(1, cardplayer.call_count)
        fetch.assert_not_called()
        bravo.assert_not_called()
        self.assertTrue(result["skipped"])
        self.assertFalse(result["found"])
        self.assertIn("schedule_not_published", result["flags"])
        self.assertFalse(scraper.record_unresolved_series_attempt(result))

    def test_unpublished_series_use_a_cardplayer_schedule_when_one_exists(self):
        pending = next(row for row in extract_pa_series_listing(self.PA_CARDS)
                       if row["schedule_status"] == "pending")
        events = scraper.extract_cardplayer_series_events(
            self.CP_SERIES_PAGE.replace("Nov 29, '26 - Dec 20, '26", "Dec 3, '26 - Dec 6, '26")
                               .replace("Nov 29", "Dec 3").replace("Dec 18", "Dec 5"),
            pending["id"], pending["name"], "b",
            "https://www.cardplayer.com/poker-tournaments/1-2026-tampa-december-mega-stack", "e" * 64, "FL",
        )
        self.assertTrue(events)
        with (
            mock.patch.object(scraper, "fetch_with_retry") as fetch,
            mock.patch.object(scraper, "_try_cardplayer", return_value=events),
            mock.patch.object(scraper, "save_evidence", return_value="evidence.json"),
        ):
            result = scraper.scrape_series(pending, object(), "00000000-0000-0000-0000-000000000001")
        fetch.assert_not_called()
        self.assertTrue(result["found"])
        self.assertEqual("cardplayer", result["source"])

    def test_status_note_for_a_series_without_a_catalog_row_is_not_a_failure(self):
        response = mock.MagicMock()
        response.status = 200
        response.read.return_value = b"[]"
        response.__enter__.return_value = response
        before = scraper.RUN_ERRORS["patch_failed"]
        with mock.patch.object(scraper.urllib.request, "urlopen", return_value=response):
            self.assertIsNone(scraper.sb_patch_series("pa_x", {"scrape_status": "failed"}, missing_ok=True))
            self.assertFalse(scraper.sb_patch_series("pa_x", {"scrape_status": "failed"}))
        self.assertEqual(before + 1, scraper.RUN_ERRORS["patch_failed"])
        scraper.RUN_ERRORS["patch_failed"] = before

    def test_cardplayer_listing_rows_are_series_with_dates_and_venue(self):
        rows = scraper.extract_cardplayer_listing(self.CP_LISTING)
        self.assertEqual(2, len(rows))
        self.assertEqual("2026 Aria Poker Open", rows[0]["name"])
        self.assertEqual(("2026-11-29", "2026-12-20"), (rows[0]["start_date"], rows[0]["end_date"]))
        self.assertEqual("Las Vegas", rows[0]["city"])
        self.assertIn("Aria Resort", rows[0]["venue"])

    def test_cardplayer_match_needs_identity_and_an_overlapping_window(self):
        rows = scraper.extract_cardplayer_listing(self.CP_LISTING)
        hit = scraper.match_cardplayer_series(
            "Aria Poker Open", rows, "2026-11-29", "2026-12-20", "Aria Resort & Casino")
        self.assertEqual("1776883", hit["series_id"])
        self.assertIsNone(scraper.match_cardplayer_series(
            "Aria Poker Open", rows, "2027-11-28", "2027-12-19"))
        self.assertIsNone(scraper.match_cardplayer_series(
            "Venetian DeepStack Extravaganza", rows, "2026-11-29", "2026-12-20"))

    def test_cardplayer_never_requests_its_disallowed_search(self):
        source = Path(scraper.__file__).read_text()
        start = source.index("def cardplayer_listing")
        end = source.index("def _try_cardplayer")
        self.assertNotIn("?search", source[start:end].replace("``*?search``", ""))
        try_cp = source[end:source.index("\n\ndef ", end + 10)]
        self.assertNotIn("?search", try_cp)

    def test_cardplayer_schedule_rows_become_dated_events(self):
        events = scraper.extract_cardplayer_series_events(
            self.CP_SERIES_PAGE, "pa_aria-poker-open-2026", "Aria Poker Open",
            "00000000-0000-0000-0000-000000000001",
            "https://www.cardplayer.com/poker-tournaments/1776883-2026-aria-poker-open",
            "c" * 64, "NV", venue_name="Aria Resort & Casino", city="Las Vegas",
        )
        by_name = {event["event_name"]: event for event in events}
        self.assertEqual(3, len(events))
        plo = by_name["$600 Pot-Limit Omaha $30K GTD"]
        self.assertEqual(("2026-11-29", 600, 30000, "PLO"),
                         (plo["start_date"], plo["buy_in"], plo["guarantee"], plo["game_type"]))
        nlh = by_name["$250 No-Limit Hold'em $10K GTD"]
        self.assertEqual("NL Holdem", nlh["game_type"])
        main = by_name["$10,100 No-Limit Hold'em Main Event"]
        self.assertEqual(("2026-12-18", 10100), (main["start_date"], main["buy_in"]))
        self.assertIsNone(main["start_time"])
        self.assertEqual("cardplayer", main["source"])
        self.assertNotIn("Outside The Window", by_name)

    def test_cardplayer_page_without_a_window_yields_nothing(self):
        page = self.CP_SERIES_PAGE.replace("(Nov 29, '26 - Dec 20, '26)", "")
        self.assertEqual([], scraper.extract_cardplayer_series_events(
            page, "x", "Aria Poker Open", "b", "u", "d" * 64))

    def test_hyphenated_no_limit_is_not_limit_holdem(self):
        self.assertEqual("NL Holdem", scraper.game_from_pa("No-Limit Hold'em"))
        self.assertEqual("Limit Holdem", scraper.game_from_pa("Limit Hold'em"))
        self.assertEqual("Omaha Hi-Lo", scraper.game_from_pa("Omaha Hi-Lo"))
        self.assertEqual("Mixed", scraper.game_from_pa("8-Game Mix"))
        self.assertEqual("Mixed", scraper.game_from("8-Game"))

    def test_hendonmob_is_no_longer_a_source(self):
        self.assertFalse(hasattr(scraper, "_try_hendonmob"))
        source = Path(scraper.__file__).read_text()
        self.assertNotIn("thehendonmob.com/event.php", source)


class PrivateDiscoveryTests(unittest.TestCase):
    def setUp(self):
        import tempfile
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.path = Path(self.temp.name) / "review"
        self.target = self.path / "candidates.sqlite3"
        self.today = scraper.datetime.now(scraper.timezone.utc).date()
        self.row = {"name":"2026 The Prairie Tour DFW", "venue_name":"New Poker Club",
                    "city":"Dallas", "state":"TX", "page_hash":"a"*64,
                    "source_url":scraper.PA_SERIES_LISTING_URL + "/2026-new-poker-club-dallas-2026",
                    "start_date":self.today.isoformat(),"end_date":self.today.isoformat()}
        self.rooms = [{"name":"Wynn", "state":"NV", "city":"Las Vegas", "pokeratlas_slug":"wynn-las-vegas"}]
        self.tours = [{"tour_code":"WPT","tour_name":"World Poker Tour"}]

    def read(self, query):
        import sqlite3
        from contextlib import closing
        with closing(sqlite3.connect(self.target)) as db, db:
            return db.execute(query).fetchall()

    def test_dedupes_guards_decisions_and_preserves_verified_room_evidence(self):
        with mock.patch.object(scraper, "sb_get_paged", side_effect=[self.rooms,self.tours]*2) as read:
            review = scraper.SeriesDiscoveryReview(False,self.path)
            review.record([self.row,self.row])
            review.record([{**self.row,"room_slug":"new-poker-club","page_hash":"b"*64}])
            self.assertEqual(read.call_count,2)
            self.assertEqual(self.target.stat().st_mode & 0o777,0o600)
            self.assertEqual(review.summary, {"state":"ok","pending_tours":1,"pending_venues":1})
            self.read("UPDATE candidates SET status='dismissed' WHERE kind='tour'")
            again = scraper.SeriesDiscoveryReview(False,self.path)
            again.record([self.row])
            self.assertEqual(again.summary["pending_tours"],0)
            self.assertEqual(self.read("SELECT room_url,page_hash FROM candidates WHERE kind='venue'"),
                             [("https://www.pokeratlas.com/poker-room/new-poker-club","b"*64)])
            again.record([{**self.row,"city":"Austin"}])
            self.assertEqual(again.summary["pending_venues"],2)

    def test_registered_venue_link_suffix_or_tour_stays_out_of_queue(self):
        with mock.patch.object(scraper, "sb_get_paged", side_effect=[self.rooms,self.tours]):
            review = scraper.SeriesDiscoveryReview(False,self.path)
            row = {**self.row,"name":"World Poker Tour Finale", "venue_name":"Wynn Las Vegas",
                   "state":"NV","city":"Las Vegas"}
            review.record([{**row,"room_slug":"wynn-las-vegas"},
                           {**row,"source_url":scraper.PA_SERIES_LISTING_URL+"/wynn-signature-wynn-las-vegas-2027"},
                           {**row,"venue_name":"Wynn"}])
            self.assertEqual(self.read("SELECT * FROM candidates"),[])

    def test_linked_room_resolves_a_pending_alias(self):
        with mock.patch.object(scraper, "sb_get_paged", side_effect=[self.rooms,self.tours]):
            review = scraper.SeriesDiscoveryReview(False,self.path)
            row = {**self.row,"state":"NV","name":"Local Knockout Tournament"}
            review.record([row])
            self.assertEqual(review.summary["pending_venues"],1)
            review.record([{**row,"room_slug":"wynn-las-vegas"}])
            self.assertEqual(self.read("SELECT status FROM candidates"),[("matched",)])

    def test_invalid_or_undated_listing_and_generic_tour_text_is_rejected(self):
        for change in [{"source_url":"https://example.com/poker-tournament-series/unknown"},
                       {"listing_url":"https://example.com"}, {"page_hash":"bad"}, {"city":""},
                       {"name":"<a href>tour"}, {"state":"XX"}, {"end_date":"bad"},
                       {"end_date":"2001-01-01"}, {"start_date":"2999-01-01"}]:
            self.assertEqual(scraper._review_candidates({**self.row,**change},self.today),[])
        for text in ["Poker Tour","Opening Tournament","A Tournament Circuitous","Tourney","TBD"]:
            self.assertFalse(scraper._tour_label(text))
        self.assertEqual(scraper._tour_label("2026 New Road Circuit at River"),"New Road Circuit")

    def test_dry_run_does_not_open_a_database_and_missing_catalog_fails_closed(self):
        with (mock.patch.object(scraper,"sb_get_paged",return_value=None) as get,
              mock.patch.dict(scraper.RUN_ERRORS), mock.patch.object(scraper,"log")):
            scraper.SeriesDiscoveryReview(True,self.path).record([self.row])
            scraper.SeriesDiscoveryReview(False,self.path,daemon=False).record([self.row])
            get.assert_not_called()
            review = scraper.SeriesDiscoveryReview(False,self.path)
            review.record([self.row])
            review.record([self.row])
            self.assertEqual(get.call_count,2)
            self.assertEqual(review.summary["state"],"failed")
            self.assertFalse(self.target.exists())

    @staticmethod
    def directory_fixture(code="TX", name="New Poker Club", slug="new-poker-club", city="Dallas"):
        url = scraper.PA_STATE_DIRECTORIES[code]
        state = next(label for label, value in scraper.US_STATE_NAME_TO_CODE.items() if value == code)
        return (f'<link rel="canonical" href="{url}">'
                f'<section class="live-venues-list"><h2>Live Poker Rooms in {state.title()}</h2>'
                f'<ul><li><a href="/poker-room/{slug}">{name}</a> ({city}, {code})</li></ul></section>')

    def test_rooms_outside_series_require_canonical_state_and_explicit_live_list(self):
        html = self.directory_fixture()
        rows = scraper.directory_rooms("TX",html)
        self.assertEqual(len(rows),1)
        self.assertNotIn("start_date",rows[0])
        self.assertEqual(rows[0]["source_url"],"https://www.pokeratlas.com/poker-room/new-poker-club")
        for bad in (html.replace("Dallas, TX","Dallas, CA"),html.replace("Texas","Alaska"),
                    html.replace("live-venues-list","related"),html.replace("regions/texas","regions/nevada"),
                    html.replace("new-poker-club","../a"),html+html,
                    self.directory_fixture(slug="patc-las-vegas"),self.directory_fixture(slug="club-montmartre-paris"),
                    self.directory_fixture(name="&lt;bad&gt;"),self.directory_fixture(name="See All")):
            self.assertEqual(scraper.directory_rooms("TX",bad),[],bad)

    @staticmethod
    def chip_fixture(code="TX", name="New Poker Club", city="Dallas", status="Open", closed="", kind="Card Room"):
        state = next(label for label, value in scraper.US_STATE_NAME_TO_CODE.items() if value == code)
        heading = f'<font size="+3"><b>{state.title()}, <a href="cg_region.php?id=US">United States</a></b></font>'
        headers = ["","Casinos and Non-Casinos","City","","Type","Opened","Closed","Status"]
        columns = "".join(f'<td class="casinolistheader">{text}</td>' for text in headers)
        cells = "".join(f'<td class="casinolist2">{text}</td>' for text in
                        [name,city,"",kind,"2025",closed,status,""])
        return heading + columns + f'<a href="cg_chip2.php?id={code}XZ12&amp;v=42"><table>{cells}</table></a></html>'

    def test_chipguide_rejects_non_rooms_closed_cross_state_and_changed_markup(self):
        page = self.chip_fixture(name="Rabbit, The")
        rows = scraper.chipguide_rooms("TX",page)
        self.assertEqual(rows[0]["source_url"],scraper.CHIPGUIDE_ROOM+"TXXZ12")
        self.assertEqual(rows[0]["venue_name"],"The Rabbit")
        for other in (self.chip_fixture(status="Closed"),self.chip_fixture(status="Unknown"),
                      self.chip_fixture(closed="2025"),self.chip_fixture(kind="Casino"),
                      self.chip_fixture(kind="Social Club"),self.chip_fixture(status="Open later")):
            self.assertEqual(scraper.chipguide_rooms("TX",other),[])
        for bad in (page.replace("Texas","Oregon"),page.replace("TXXZ12","AKXZ12"),page.replace("Status","Unclear"),
                    page.replace("cg_chip2.php","https://evil.test"),page[:-10]):
            self.assertIsNone(scraper.chipguide_rooms("TX",bad))
        self.assertEqual(scraper.chipguide_rooms("TX",self.chip_fixture(status="Closed").replace(
            "</html>",'<a href="cg_chip2.php?id=TXZ1">Open</a></html>')),[])

    def test_chipguide_keeps_second_url_and_supplements_missing_listing(self):
        session = mock.Mock()
        def fetch(url,**kwargs):
            if url.startswith(scraper.CHIPGUIDE_STATE):
                state = url[-2:]
                html = self.chip_fixture(code=state)
            else:
                html = self.directory_fixture() if url.endswith("/texas") else "missing"
            return mock.Mock(status=200,url=url,body=html.encode())
        session.fetch.side_effect = fetch
        with (mock.patch.object(scraper,"sb_get_paged",side_effect=[self.rooms,self.tours]),
              mock.patch.object(scraper,"log"),mock.patch.object(scraper,"DIRECTORY_BATCH",2),
              mock.patch.object(scraper.urllib.request,"urlopen") as write):
            review = scraper.SeriesDiscoveryReview(False,self.path)
            review.scan_directories(session)
            write.assert_not_called()
            self.assertEqual(self.read("SELECT count(*) FROM directory_links"),[(3,)])
            self.assertEqual(self.read("SELECT state FROM candidates ORDER BY state"),[("CA",),("TX",)])
            self.assertEqual(self.read("SELECT source_url FROM candidates WHERE state='CA'"),
                             [(scraper.CHIPGUIDE_ROOM+"CAXZ12",)])
            self.assertEqual(review.summary["directories"]["pokeratlas"]["read"],1)
            self.assertEqual(review.summary["directories"]["chipguide"]["read"],2)
            self.assertEqual(review.summary["directories"]["status"],"degraded")

    def test_chipguide_alias_requires_known_local_identity_and_matching_id(self):
        review = scraper.SeriesDiscoveryReview(False,self.path)
        review.catalog = ({("broadway social club","richmond","tx"),
                           ("texas double deuce social club","burleson","tx")},set(),set())
        def card(code,name,city):
            page = self.chip_fixture(name=name,city=city).replace("TXXZ12",code)
            return {**scraper.chipguide_rooms("TX",page)[0],"page_hash":"d"*64}
        records = [card("TXRIBR","Broadway Poker Club","Richmond"),
                   card("TXBUDD","Texas Double Deuce","Burleson")]
        review._store(records,directory=True)
        self.assertEqual(self.read("SELECT count(*) FROM directory_links"),[(2,)])
        self.assertEqual(review.summary["pending_venues"],0)
        review._store([card("TXRIBR","Broadway Poker Club","Dallas"),
                       card("TXBUXX","Texas Double Deuce","Burleson")],directory=True)
        self.assertEqual(review.summary["pending_venues"],2)
        review.catalog = (set(),set(),set())
        review._store(records,directory=True)
        self.assertEqual(review.summary["pending_venues"],3)

    def test_directory_rotation_survives_restart_and_never_projects_or_publishes(self):
        session = mock.Mock()
        urls = []
        def fetch(url,**kwargs):
            if url.startswith(scraper.CHIPGUIDE_STATE):
                return mock.Mock(status=200,url=url,body=self.chip_fixture(code=url[-2:],status="Closed").encode())
            urls.append(url)
            code = next(state for state,value in scraper.PA_STATE_DIRECTORIES.items() if value == url)
            if code == "CA":
                raise TimeoutError()
            if code == "NV":
                return mock.Mock(status=200,url=url,body=self.directory_fixture("NV","Wynn","wynn-las-vegas","Las Vegas").encode())
            if code == "IL":
                return mock.Mock(status=200,url=url+"?redirect",body=self.directory_fixture("IL").encode())
            return mock.Mock(status=200,url=url,body=self.directory_fixture(code).encode())
        session.fetch.side_effect = fetch
        with (mock.patch.object(scraper,"sb_get_paged",side_effect=[self.rooms,self.tours]*7),
              mock.patch.object(scraper.urllib.request,"urlopen") as write, mock.patch.object(scraper,"log")):
            scraper.SeriesDiscoveryReview(True,self.path).scan_directories(session)
            scraper.SeriesDiscoveryReview(False,self.path,daemon=False).scan_directories(session)
            self.assertFalse(urls)
            for cycle in range(7):
                review = scraper.SeriesDiscoveryReview(False,self.path)
                review.scan_directories(session)
                stats = review.summary["directories"]["pokeratlas"]
                self.assertEqual(stats["attempted"],8)
                if cycle == 0:
                    self.assertEqual(stats["unavailable"],["CA","IL"])
                    self.assertEqual(review.summary["pending_venues"],5)
                    self.assertEqual(review.summary["pending_tours"],0)
                    self.read("UPDATE candidates SET status='dismissed' WHERE state='TX'")
            self.assertEqual(len(set(urls[:51])),51)
            self.assertEqual(self.read("SELECT count(*) FROM directory_checks WHERE last_success IS NULL"),[(2,)])
            self.assertEqual(self.read("SELECT status FROM candidates WHERE state='TX'"),[("dismissed",)])
            self.assertFalse(self.read("SELECT name FROM candidates WHERE state IN ('NV','IL','CA')"))
            write.assert_not_called()

    def test_directory_does_not_replace_series_link_or_conflate_read_errors_with_empty(self):
        session = mock.Mock()
        url = scraper.PA_STATE_DIRECTORIES["TX"]
        session.fetch.return_value = mock.Mock(url=url,status=200,body=self.directory_fixture().encode())
        with (mock.patch.object(scraper,"sb_get_paged",side_effect=[self.rooms,self.tours]),
              mock.patch.object(scraper,"log"),mock.patch.object(scraper,"DIRECTORY_BATCH",1)):
            review = scraper.SeriesDiscoveryReview(False,self.path)
            review.record([self.row])
            review.scan_directories(session)
            stamp = self.read("SELECT last_success FROM directory_checks WHERE state='TX' AND source='pokeratlas'")
            self.assertTrue(stamp[0][0])
            self.assertEqual(self.read("SELECT source_url FROM candidates WHERE kind='venue'"),[(self.row["source_url"],)])
            self.read("UPDATE directory_checks SET last_attempt='1900' WHERE state='TX'")
            with mock.patch.object(scraper,"PA_STATE_DIRECTORIES",{"TX":url}):
                session.fetch.return_value = mock.Mock(url=url,status=404,body=b"missing")
                review.scan_directories(session)
            self.assertEqual(review.summary["directories"]["pokeratlas"]["unavailable"],["TX"])
            self.assertEqual(self.read("SELECT last_success FROM directory_checks WHERE state='TX' AND source='pokeratlas'"),stamp)

    def yeti_fixture(self):
        return ('<link rel="canonical" href="https://pokeryeti.com/rooms" />'
                '<h1>Poker Rooms Directory</h1><p>6 poker rooms listed.</p><ul>'
                '<li><a href="/rooms/wynn-room">Wynn Casino</a> — Las Vegas, NV (5 tables)</li>'
                '<li><a href="/rooms/new-room">New Poker Club</a> — Dallas, TX</li>'
                '<li><a href="/rooms/closed-room">Closed Room</a> — Irvine, CA (16 tables)</li>'
                '<li><a href="/rooms/bright-room">Bright &amp; Clear</a> — Reno, NV (10 tables)</li>'
                '<li><a href="/rooms/bright-alias">Bright &amp; Clear Poker Room</a> — Reno, NV</li>'
                '<li><a href="/rooms/other-state">Bright &amp; Clear</a> — Houston, TX</li></ul></html>')

    def test_national_directory_requires_complete_canonical_unique_rows_and_never_publishes_counts(self):
        page = self.yeti_fixture()
        rooms = scraper.pokeryeti_rooms(page)
        self.assertEqual(len(rooms),5)
        self.assertEqual(rooms[2]["venue_name"],"Bright & Clear")
        host = scraper.pokeryeti_rooms(page.replace("New Poker Club","Community Poker @ Hall"))
        self.assertEqual(host[1]["venue_name"],"Community Poker at Hall")
        self.assertEqual(len(scraper.pokeryeti_rooms(page.replace("New Poker Club","mail@example.org"))),4)
        self.assertEqual(set(rooms[2]),{"name","venue_name","city","state","listing_url","source_url"})
        for before,after in [("6 poker","7 poker"),("pokeryeti.com","pokeryeti.com.invalid"),
                             ('href="/rooms/wynn-room','href="https://invalid.example/rooms/wynn-room'),
                             ("wynn-room","new-room"),("</html>","")]:
            self.assertIsNone(scraper.pokeryeti_rooms(page.replace(before,after)))

    def test_a_parked_name_returns_when_another_directory_lists_it(self):
        import pnm_review_sources as sources
        link = scraper.CHIPGUIDE_ROOM + "TXDANC"
        rows = [{**r,"page_hash":"b"*64} for r in scraper.pokeryeti_rooms(self.yeti_fixture())]
        parked = (datetime.now(timezone.utc).date().isoformat(), rows[1]["venue_name"], rows[1]["city"], rows[1]["state"], link)
        first = {**rows[1],"source_url":link,"listing_url":scraper.CHIPGUIDE_STATE+"TX"}
        status = "SELECT status,source_url FROM candidates WHERE name='New Poker Club'"
        with (mock.patch.object(scraper,"sb_get_paged",side_effect=[self.rooms,self.tours,self.rooms,self.tours]),
              mock.patch.object(sources,"HELD_ROOMS",())):
            review = scraper.SeriesDiscoveryReview(False,self.path)
            review.catalog = scraper._review_catalog()
            review._store([first],directory=True)
            self.assertEqual(self.read(status),[("pending",link)])
            with mock.patch.object(sources,"HELD_ROOMS",(parked,)):
                review = scraper.SeriesDiscoveryReview(False,self.path)
                review.catalog = scraper._review_catalog()
                review._store([first],directory=True)
                self.assertEqual(self.read(status),[("matched",link)])
                review._store(rows,directory=True)
                self.assertEqual(self.read(status),[("pending",rows[1]["source_url"])])

    def test_secondary_directory_preserves_source_identity_and_retired_aliases(self):
        rooms = self.rooms + [{"name":"Players Casino","state":"NV","city":"Reno","is_active":False}]
        page = self.yeti_fixture().replace("Bright &amp; Clear Poker Room","Player's Casino")
        rows = [{**r,"page_hash":"b"*64} for r in scraper.pokeryeti_rooms(page)]
        review = scraper.SeriesDiscoveryReview(False,self.path)
        with mock.patch.object(scraper,"sb_get_paged",side_effect=[rooms,self.tours]):
            review.catalog = scraper._review_catalog()
        self.assertIn(scraper._review_key("PokerAtlas Tour"), review.catalog[2])
        link = scraper.CHIPGUIDE_ROOM + "TXDANC"
        review._store([{**rows[1],"source_url":link,"listing_url":scraper.CHIPGUIDE_STATE+"TX"}],directory=True)
        review._store(rows,directory=True)
        self.assertEqual(self.read("SELECT source_url FROM candidates WHERE name='New Poker Club'"),[(link,)])
        self.assertEqual(self.read("SELECT count(*) FROM candidates WHERE name LIKE 'Player%' OR name LIKE 'Wynn%'"),[(0,)])
        self.assertEqual(self.read("SELECT count(*) FROM directory_links"),[(6,)])
        self.assertEqual(self.read("SELECT count(*) FROM candidates WHERE room_url IS NOT NULL"),[(0,)])

    @mock.patch("http.client.HTTPSConnection")
    def test_secondary_directory_failure_retains_last_verified_read_and_unavailable_state(self, connect):
        session = mock.Mock()
        response = connect.return_value.getresponse.return_value.__enter__.return_value
        response.status = 200
        response.read.return_value = self.yeti_fixture().encode()
        def fetch(url,**kwargs):
            if url.startswith(scraper.CHIPGUIDE_STATE):
                return mock.Mock(url=url,status=403,body=b"forbidden")
            state = next(st for st,u in scraper.PA_STATE_DIRECTORIES.items() if u == url)
            return mock.Mock(url=url,status=200,body=self.directory_fixture(state).encode())
        session.fetch.side_effect = fetch
        with (mock.patch.object(scraper,"sb_get_paged",side_effect=[self.rooms,self.tours]),
              mock.patch.object(scraper,"log"),mock.patch.object(scraper,"DIRECTORY_BATCH",1)):
            review = scraper.SeriesDiscoveryReview(False,self.path)
            review.scan_directories(session)
            sql = "SELECT state,last_success,last_hash,rooms FROM directory_checks WHERE source='pokeryeti' ORDER BY state"
            previous = self.read(sql)
            self.assertEqual([r[0] for r in previous],["NV","TX"])
            response.read.return_value = b"<html>temporarily offline</html>"
            review.scan_directories(session)
            self.assertEqual(self.read(sql),previous)
            self.assertEqual(self.read("SELECT DISTINCT last_error FROM directory_checks WHERE source='pokeryeti'"),
                             [("unverified_page",)])
            self.assertEqual(review.summary["directories"]["pokeryeti"]["read"],0)

    @mock.patch("http.client.HTTPSConnection")
    def test_directory_login_pauses_only_blocked_host_and_resumes_skipped_states(self, connect):
        session = mock.Mock()
        response = connect.return_value.getresponse.return_value.__enter__.return_value
        response.status = 200
        response.read.return_value = self.yeti_fixture().encode()
        def fetch(url,**kwargs):
            if url.startswith(scraper.CHIPGUIDE_STATE):
                return mock.Mock(url="https://chipguide.themogh.org/cg_logon.php",status=200,body=b"login")
            state = next(st for st,u in scraper.PA_STATE_DIRECTORIES.items() if u == url)
            return mock.Mock(url=url,status=200,body=self.directory_fixture(state).encode())
        session.fetch.side_effect = fetch
        with (mock.patch.object(scraper,"sb_get_paged",side_effect=[self.rooms,self.tours]*2),
              mock.patch.object(scraper,"log"),mock.patch.object(scraper,"DIRECTORY_BATCH",2)):
            for state in ("TX","CA"):
                review = scraper.SeriesDiscoveryReview(False,self.path)
                review.record([self.row])
                review.scan_directories(session)
                stats = review.summary["directories"]
                self.assertEqual(stats["status"],"degraded")
                self.assertEqual(stats["chipguide"]["paused"],"login_required")
                self.assertEqual(stats["chipguide"]["attempted"],1)
                self.assertEqual(stats["chipguide"]["unavailable"],[state])
                self.assertEqual(stats["pokeratlas"]["read"],2)
                self.assertEqual(stats["pokeryeti"]["read"],1)
                self.assertEqual(stats["pokeryeti"]["states"],2)
                self.assertEqual(self.read("SELECT source_url FROM candidates WHERE name='New Poker Club' AND state='TX' AND city='Dallas'"),
                                 [(self.row["source_url"],)])
                self.assertEqual(self.read("SELECT count(*) FROM candidates WHERE source_url LIKE 'https://pokeryeti.com/%'"),
                                 [(2,)])
                self.assertEqual(self.read("SELECT count(*) FROM directory_links WHERE observed_url='https://pokeryeti.com/rooms'"),[(5,)])
                self.read("UPDATE candidates SET status='dismissed' WHERE source_url LIKE '%/bright-room'")
        self.assertEqual(self.read("SELECT status FROM candidates WHERE source_url LIKE '%/bright-room'"),[("dismissed",)])
        self.assertEqual(connect.call_args_list,[mock.call("pokeryeti.com",timeout=15)]*2)
        self.assertEqual(connect.return_value.close.call_count,2)
        self.assertEqual(connect.return_value.request.call_args.args,("GET","/rooms"))
        self.assertEqual(self.read("SELECT count(*) FROM directory_checks WHERE source='pokeratlas'"),[(4,)])
        self.assertEqual(self.read("SELECT last_error,last_success,retry_after FROM directory_checks WHERE source='chipguide'"),
                         [("login_required",None,None)]*2)

    def test_transient_retry_once_after_cooldown_retains_original_rotation(self):
        session = mock.Mock()
        tx = scraper.PA_STATE_DIRECTORIES["TX"]
        def fetch(url,**kwargs):
            if url.startswith(scraper.CHIPGUIDE_STATE):
                return mock.Mock(url=url,status=200,body=self.chip_fixture(code=url[-2:]).encode())
            if url == tx:
                raise TimeoutError()
            state = next(st for st,u in scraper.PA_STATE_DIRECTORIES.items() if u == url)
            return mock.Mock(url=url,status=200,body=self.directory_fixture(state).encode())
        session.fetch.side_effect = fetch
        self.path.mkdir()
        self.read("""CREATE TABLE directory_checks (state TEXT,source TEXT,source_url TEXT,last_attempt TEXT,
                  last_success TEXT,last_hash TEXT,rooms INTEGER,PRIMARY KEY(state,source))""")
        with (mock.patch.object(scraper,"sb_get_paged",side_effect=[self.rooms,self.tours]*4),
              mock.patch.object(scraper,"log"),mock.patch.object(scraper,"DIRECTORY_BATCH",1)):
            def cycle():
                review = scraper.SeriesDiscoveryReview(False,self.path)
                review.scan_directories(session)
                return review.summary["directories"]["pokeratlas"]
            self.assertEqual(cycle()["failures"],{"TX":"timeout"})
            initial = self.read("SELECT last_regular FROM directory_checks WHERE source='pokeratlas' AND state='TX'")
            self.assertNotIn("retried",cycle())
            self.read("UPDATE directory_checks SET retry_after='2000' WHERE retry_after IS NOT NULL")
            self.assertEqual(cycle()["retried"],["TX"])
            self.assertNotIn("retried",cycle())
            self.assertEqual(self.read("SELECT last_regular FROM directory_checks WHERE source='pokeratlas' AND state='TX'"),initial)
            self.assertEqual(self.read("SELECT count(*) FROM directory_checks WHERE source='pokeratlas'"),[(4,)])

    def test_pending_catalog_recheck_preserves_dismissal_and_matches_season_tour(self):
        for prefix in ("2026-27","2026–2027","2026/27"):
            self.assertEqual(scraper._tour_label(prefix+" WSOP Circuit Danville"),"WSOP Circuit")
        tours = self.tours + [{"tour_name":"WSOP Circuit","tour_code":"WSOPC"}]
        rooms = self.rooms + [{"name":"New Poker Club","state":"TX","city":"Dallas"}]
        with mock.patch.object(scraper,"sb_get_paged",side_effect=[self.rooms,self.tours,rooms,tours]):
            review = scraper.SeriesDiscoveryReview(False,self.path)
            review.record([self.row,{**self.row,"city":"Austin"},{**self.row,"city":"Houston"}])
            self.read("UPDATE candidates SET name='2026-27 WSOP Circuit',identity='2026 27 wsop circuit' WHERE kind='tour'")
            self.read("UPDATE candidates SET status='dismissed' WHERE city='Austin'")
            rooms.append({"name":"New Poker Club","state":"TX","city":"Austin"})
            again = scraper.SeriesDiscoveryReview(False,self.path)
            again.record([{**self.row,"name":"2026-27 WSOP Circuit Danville","venue_name":"TBD"}])
            self.assertEqual(self.read("SELECT kind,city,status FROM candidates ORDER BY kind,city"),[
                ("tour","Houston","matched"),("venue","Austin","dismissed"),
                ("venue","Dallas","matched"),("venue","Houston","pending")])

    def test_legacy_tour_dismissal_is_not_requeued_under_seasonless_key(self):
        with mock.patch.object(scraper,"sb_get_paged",side_effect=[self.rooms,self.tours]*2):
            scraper.SeriesDiscoveryReview(False,self.path).record([self.row])
            self.read("""UPDATE candidates SET status='dismissed',identity='2026 27 prairie tour',
                      name='2026-27 Prairie Tour' WHERE kind='tour'""")
            scraper.SeriesDiscoveryReview(False,self.path).record([self.row])
            self.assertEqual(self.read("SELECT identity,status FROM candidates WHERE kind='tour'"),
                             [("2026 27 prairie tour","dismissed")])

    def test_daemon_discovery_runs_before_a_no_work_exit_without_public_writes(self):
        year = self.today.year + 1
        card = f"""<a href="/poker-tournament-series/2026-new-poker-club-dallas-2026">
          <div class="series-meta"><span class="location">Dallas, TX</span>
          <span class="title">New Road Circuit</span><span class="venue">New Poker Club</span>
          <span class="date">Jan 1 - 4, {year}</span></div></a>"""
        with (mock.patch.dict(sys.modules,{"scrapling.fetchers":mock.MagicMock()}),
              mock.patch.dict(scraper.RUN_STATS),mock.patch.dict(scraper.RUN_ERRORS),
              mock.patch.object(scraper,"EVIDENCE_DIR",self.path.parent),
              mock.patch.object(scraper,"network_ok",return_value=True),
              mock.patch.object(scraper,"create_session"), mock.patch.object(scraper,"close_session"),
              mock.patch.object(scraper,"log"),mock.patch.object(sys,"argv",["series","--daemon"]),
              mock.patch.object(scraper,"fetch_with_retry",return_value=(card,200,card.encode(),"c"*64)),
              mock.patch.object(scraper,"sb_get_paged",side_effect=[self.rooms,self.tours]),
              mock.patch.object(scraper,"load_missing_series",return_value=[]),
              mock.patch.object(scraper.urllib.request,"urlopen") as write):
            scraper.main()
            write.assert_not_called()
            self.assertEqual(scraper.RUN_STATS["discovery"]["pending_tours"],1)
            self.assertEqual(scraper.RUN_STATS["discovery"]["directories"]["pokeratlas"]["attempted"],8)
            self.assertEqual(self.read("SELECT count(*) FROM candidates"),[(2,)])


class SeriesEventYearTests(unittest.TestCase):
    """2026-11-29: six December-into-January series were stored as running all
    year, because January 2027 rows were stamped January 2026."""

    PAGE = """
    <ol>
      <li class="panel tournament-item one-time"><span class="month">Dec</span><span class="day">30</span>
        <span class="hour">11:00am</span><span class="detail name">NLH Winter Kickoff</span>
        <div class="buy-in">$250</div><div class="type">NL Holdem</div></li>
      <li class="panel tournament-item one-time"><span class="month">Dec</span><span class="day">31</span>
        <span class="hour">11:00am</span><span class="detail name">NLH New Year's Eve Deepstack</span>
        <div class="buy-in">$400</div><div class="type">NL Holdem</div></li>
      <li class="panel tournament-item one-time"><span class="month">Jan</span><span class="day">2</span>
        <span class="hour">12:00pm</span><span class="detail name">NLH Main Event Day 1A</span>
        <div class="buy-in">$1,100</div><div class="type">NL Holdem</div></li>
      <li class="panel tournament-item one-time"><span class="month">Jan</span><span class="day">4</span>
        <span class="hour">12:00pm</span><span class="detail name">NLH Main Event Final Day</span>
        <div class="buy-in">$1,100</div><div class="type">NL Holdem</div></li>
    </ol>
    """

    def _rows(self, uid, window=(None, None)):
        return extract_pokeratlas_html_events(
            self.PAGE, uid, "The Gardens Winter Series",
            "00000000-0000-0000-0000-000000000001", "https://example.test/series",
            "a" * 64, "CA", window=window,
        )

    def test_january_rows_roll_into_the_next_year_in_page_order(self):
        rows = self._rows("pa_the-gardens-winter-series-the-gardens-hawaiian-gardens-2026")
        self.assertEqual(
            ["2026-12-30", "2026-12-31", "2027-01-02", "2027-01-04"],
            [row["start_date"] for row in rows],
        )

    def test_the_listing_window_decides_the_year_even_for_a_reused_old_slug(self):
        # The year in a slug says nothing about the edition; the window does.
        rows = self._rows(
            "pa_new-years-extravaganza-venetian-las-vegas-2017",
            window=("2026-12-30", "2027-01-04"),
        )
        self.assertEqual(
            ["2026-12-30", "2026-12-31", "2027-01-02", "2027-01-04"],
            [row["start_date"] for row in rows],
        )

    def test_a_row_that_fits_no_year_in_the_window_is_dropped_not_guessed(self):
        rows = self._rows(
            "pa_the-gardens-winter-series-the-gardens-hawaiian-gardens-2026",
            window=("2026-12-29", "2026-12-31"),
        )
        self.assertEqual(["2026-12-30", "2026-12-31"], [row["start_date"] for row in rows])

    def test_series_event_date_rules(self):
        self.assertEqual("2027-01-02", scraper.series_event_date("Jan", "2", 2026, (None, None), "2026-12-31"))
        self.assertEqual("2026-03-25", scraper.series_event_date("Mar", "25", 2026))
        self.assertEqual("2026-11-30", scraper.series_event_date("Nov", "30", 2026, (None, None), "2026-11-29"))
        self.assertIsNone(scraper.series_event_date("Feb", "30", 2026))


class DuplicateSeriesGuardTests(unittest.TestCase):
    """2026-11-29: the Series tab listed the Venetian's New Year's
    Extravaganza and the Rock 'n' Roll Poker Open twice each."""

    VENETIAN_2017 = {"id": 1309, "series_uid": "pa_new-years-extravaganza-venetian-las-vegas-2017",
                     "series_name": "New Year’s Extravaganza", "start_date": "2026-12-21",
                     "end_date": "2027-01-07"}
    RRPO_MANUAL = {"id": 1021, "series_uid": None, "series_name": "2026 Rock 'N' Roll Poker Open",
                   "start_date": "2026-11-18", "end_date": "2026-12-02", "city": "Hollywood",
                   "state": "FL", "tour_code": "SHRPO"}
    MSPT_STOP = {"id": 1003, "series_uid": None,
                 "series_name": "MSPT Rock 'N' Roll Poker Open (Main Event #331)",
                 "start_date": "2026-11-18", "end_date": "2026-12-02", "state": "FL", "tour_code": "MSPT"}

    def test_the_two_listings_seen_twice_are_recognised(self):
        venetian = {"series_uid": "pa_new-years-extravaganza-2027-venetian-las-vegas-2026",
                    "series_name": "New Year's Extravaganza 2027", "start_date": "2026-12-24",
                    "end_date": "2027-01-10", "city": "Las Vegas", "state": "NV"}
        self.assertEqual(self.VENETIAN_2017["series_uid"],
                         scraper.series_duplicate_of(venetian, [self.VENETIAN_2017]))
        rrpo = {"series_uid": "pa_2026-rock-n-roll-poker-open-hard-rock-hollywood-ft-lauderdale-2026",
                "series_name": "2026 Rock ‘n’ Roll Poker Open", "start_date": "2026-11-17",
                "end_date": "2026-12-02", "state": "FL"}
        self.assertEqual("1021", scraper.series_duplicate_of(rrpo, [self.MSPT_STOP, self.RRPO_MANUAL]))

    def test_distinct_listings_are_left_alone(self):
        rrpo = {"series_uid": "pa_rrpo", "series_name": "2026 Rock 'n' Roll Poker Open",
                "start_date": "2026-11-17", "end_date": "2026-12-02", "state": "FL"}
        # The tour stop inside the festival, a same-name series in another
        # state, a later edition, and a suppressed row are not duplicates.
        others = [
            self.MSPT_STOP,
            dict(self.RRPO_MANUAL, state="NV", city="Las Vegas"),
            dict(self.RRPO_MANUAL, start_date="2027-11-17", end_date="2027-12-01"),
            dict(self.RRPO_MANUAL, is_suppressed=True),
            dict(self.RRPO_MANUAL, series_uid="pa_rrpo"),
        ]
        self.assertIsNone(scraper.series_duplicate_of(rrpo, others))

    def test_a_duplicate_is_skipped_without_degrading_the_run(self):
        result = {
            "series_uid": "pa_new-years-extravaganza-2027-venetian-las-vegas-2026",
            "series_name": "New Year's Extravaganza 2027",
            "resolved_url": "https://example.test/series", "source": "pokeratlas_html",
            "found": True,
            "events": [{"event_uid": "e1", "buy_in": 400, "start_date": "2026-12-24",
                        "scrape_html_hash": "a" * 64,
                        "scrape_timestamp": "2026-11-30T00:00:00+00:00",
                        "source": "pokeratlas_html", "series_uid":
                        "pa_new-years-extravaganza-2027-venetian-las-vegas-2026"}],
        }

        class Empty:
            def __enter__(self):
                return self

            def __exit__(self, *_args):
                return False

            def read(self):
                return b"[]"

        with (
            mock.patch.object(scraper.urllib.request, "urlopen", return_value=Empty()),
            mock.patch.object(scraper, "sb_find_duplicate_series",
                              return_value=self.VENETIAN_2017["series_uid"]),
            mock.patch.object(scraper, "sb_upsert_events_confirmed") as upsert,
            mock.patch.object(scraper, "log"),
            mock.patch.dict(scraper.RUN_ERRORS, {k: 0 for k in scraper.RUN_ERRORS}, clear=True),
        ):
            written = scraper.flush_chunk([result], "00000000-0000-0000-0000-000000000001", False)
            self.assertEqual(0, written)
            upsert.assert_not_called()
            self.assertFalse(any(scraper.RUN_ERRORS.values()))
        self.assertEqual(self.VENETIAN_2017["series_uid"], result["duplicate_of"])


class ServedWithinWindowInvariantTests(unittest.TestCase):
    """2026-11-29: 73 servable rows sat outside their own series' dates for
    days while every run reported success. The run now reads back what it
    wrote and counts every such row as an error."""

    ROWS = [
        {"id": "jan-2026", "start_date": "2026-01-04", "data_quality": "scraped_inferred"},
        {"id": "satellite", "start_date": "2026-12-25", "data_quality": "scraped_inferred"},
        {"id": "inside", "start_date": "2027-01-04", "data_quality": "scraped_verified"},
        {"id": "manual-outside", "start_date": "2026-11-01", "data_quality": "manual_research"},
        {"id": "retired", "start_date": "2026-01-05", "data_quality": "stale"},
        {"id": "undated", "start_date": None, "data_quality": "scraped_inferred"},
    ]

    def test_only_servable_rows_beyond_the_slack_are_counted(self):
        self.assertEqual(
            ["jan-2026", "manual-outside"],
            scraper.series_rows_outside_window(self.ROWS, "2026-12-26", "2027-01-11"),
        )

    def test_a_violation_degrades_the_run(self):
        with (
            mock.patch.object(scraper, "sb_get_series_events_for_reconciliation",
                              return_value=self.ROWS),
            mock.patch.object(scraper, "log"),
            mock.patch.dict(scraper.RUN_ERRORS, {k: 0 for k in scraper.RUN_ERRORS}, clear=True),
        ):
            found = scraper.verify_series_served_within_window(
                "pa_the-gardens-winter-series", {"start_date": "2026-12-26", "end_date": "2027-01-11"})
            self.assertEqual(2, found)
            self.assertEqual(2, scraper.RUN_ERRORS["window_violations"])
            control = scraper.daemon_cycle_control(10, dict(scraper.RUN_ERRORS), 0)
        self.assertTrue(control["degraded"])

    def test_no_window_or_unreadable_rows_counts_nothing(self):
        with (
            mock.patch.object(scraper, "sb_get_series_events_for_reconciliation", return_value=None),
            mock.patch.dict(scraper.RUN_ERRORS, {k: 0 for k in scraper.RUN_ERRORS}, clear=True),
        ):
            self.assertEqual(0, scraper.verify_series_served_within_window("pa_x", {"start_date": "2026-12-26",
                                                                                  "end_date": "2027-01-11"}))
            self.assertEqual(0, scraper.verify_series_served_within_window("pa_x", {}))
            self.assertEqual(0, scraper.RUN_ERRORS["window_violations"])

    def test_collector_and_site_agree_on_what_is_served(self):
        api = (Path(__file__).resolve().parents[1] / "pages" / "api" / "poker" / "series.js").read_text()
        match = re.search(r"SERVABLE_EVENT_QUALITIES\s*=\s*\[([^\]]*)\]", api)
        self.assertIsNotNone(match)
        self.assertEqual(set(re.findall(r"'([a-z_]+)'", match.group(1))),
                         set(scraper.SERVABLE_SERIES_EVENT_QUALITIES))


class SeriesPageHeaderTests(unittest.TestCase):
    """2026-11-29: the Venetian's New Year's Extravaganza 2027 was stored as
    running 2027-01-01 to 2027-12-31, its December events a year late, and the
    run that should have fixed it read its year window from that same wrong
    row. Every PokerAtlas-collected series was also stored without its room,
    city or state. The series page's own header carries all four."""

    UID = "pa_new-years-extravaganza-2027-venetian-las-vegas-2026"
    SLUG = UID[3:]

    def _page(self, header_dates="Dec 24 - Jan 10, 2027", location="Las Vegas, NV"):
        return f"""
        <html><head>
          <link rel="canonical" href="https://www.pokeratlas.com/poker-tournament-series/{self.SLUG}">
          <title>New Year's Extravaganza 2027 Tournament Schedule and Information - PokerAtlas</title>
        </head><body><header>
          <h1>New Year's Extravaganza 2027</h1>
          <div class="date">{header_dates}</div>

          <div class="address">
            <span class="name"><a href="/poker-room/venetian-las-vegas">Venetian Las Vegas</a></span>
            <span class="location">{location}</span>
          </div>
        </header>
        <ol>
          <li class="panel tournament-item one-time"><span class="month">Dec</span><span class="day">24</span>
            <span class="hour">11:00am</span><span class="detail name">NYE 2027 #01 $400 NLH (1Day)</span>
            <div class="buy-in">$400</div><div class="type">NL Holdem</div></li>
          <li class="panel tournament-item one-time"><span class="month">Dec</span><span class="day">31</span>
            <span class="hour">11:00am</span><span class="detail name">NYE 2027 #12 $600 NLH Deepstack</span>
            <div class="buy-in">$600</div><div class="type">NL Holdem</div></li>
          <li class="panel tournament-item one-time"><span class="month">Jan</span><span class="day">10</span>
            <span class="hour">12:00pm</span><span class="detail name">NYE 2027 #32 $200 NLH Bounty (1Day)</span>
            <div class="buy-in">$200</div><div class="type">NL Holdem</div></li>
        </ol></body></html>
        """

    def test_header_gives_the_dated_window_and_the_room(self):
        self.assertEqual(
            {
                "start_date": "2026-12-24", "end_date": "2027-01-10",
                "venue_name": "Venetian Las Vegas", "city": "Las Vegas", "state": "NV",
                "room_slug": "venetian-las-vegas",
            },
            scraper.parse_pa_series_page_header(self._page()),
        )

    def test_header_reads_a_canadian_province_and_an_unreadable_range(self):
        header = scraper.parse_pa_series_page_header(
            self._page(header_dates="Sometime soon", location="Kelowna, BC"),
        )
        self.assertEqual({"venue_name": "Venetian Las Vegas", "city": "Kelowna", "state": "BC",
                          "room_slug": "venetian-las-vegas"}, header)
        self.assertEqual({}, scraper.parse_pa_series_page_header("<div class='date'>Dec 1</div>"))

    def test_window_choice(self):
        page = {"start_date": "2026-12-24", "end_date": "2027-01-10"}
        choose = scraper.pa_page_window_for_series
        self.assertEqual(
            ("2026-12-24", "2027-01-10", "page_window"),
            choose({"start_date": "2027-01-01", "end_date": "2027-12-31"}, page),
        )
        self.assertEqual(("2026-12-24", "2027-01-10", "page_window"), choose({}, page))
        self.assertEqual(
            ("2026-03-01", "2026-03-09", "page_window_disjoint"),
            choose({"start_date": "2026-03-01", "end_date": "2026-03-09"}, page),
        )
        self.assertEqual(
            ("2026-12-26", "2027-01-10", "no_page_window"),
            choose({"start_date": "2026-12-26", "end_date": "2027-01-10"}, {}),
        )

    def _scrape(self, stored):
        page = self._page()
        with (
            mock.patch.object(scraper, "fetch_with_retry",
                              return_value=(page, 200, page.encode(), "c" * 64)),
            mock.patch.object(scraper, "_try_cardplayer", return_value=[]),
            mock.patch.object(scraper, "_try_bravo_venue", return_value=[]),
            mock.patch.object(scraper, "save_evidence", return_value="evidence.json"),
            mock.patch.object(scraper, "log"),
        ):
            return scraper.scrape_series(
                {"id": self.UID, "name": "New Year's Extravaganza 2027", **stored},
                object(), "00000000-0000-0000-0000-000000000001",
            )

    def test_a_wrong_stored_window_is_corrected_from_the_page_not_kept(self):
        result = self._scrape({"start_date": "2027-01-01", "end_date": "2027-12-31"})
        self.assertTrue(result["found"], result["flags"])
        self.assertEqual(
            ["2026-12-24", "2026-12-31", "2027-01-10"],
            sorted(row["start_date"] for row in result["events"]),
        )
        parent = build_series_parent_record(result, "00000000-0000-0000-0000-000000000001")
        self.assertEqual(("2026-12-24", "2027-01-10"), (parent["start_date"], parent["end_date"]))
        self.assertNotIn("_review",parent)
        self.assertEqual(result["_review"]["room_slug"],"venetian-las-vegas")
        self.assertEqual(
            ("Venetian Las Vegas", "Las Vegas", "NV"),
            (parent["venue_name"], parent["city"], parent["state"]),
        )

    def test_a_page_answering_for_another_edition_is_refused_not_redated(self):
        # Dec 24 and Jan 10 fit last season's window too; without the header
        # check these rows would be stored as last season's events.
        result = self._scrape({"start_date": "2025-12-24", "end_date": "2026-01-10"})
        self.assertFalse(result["found"])
        self.assertEqual([], result["events"])
        self.assertIn("page_edition_mismatch", result["flags"])
        self.assertNotIn("venue_name", result)

    def test_a_parent_without_an_address_does_not_blank_a_stored_venue(self):
        parent = build_series_parent_record(
            {
                "series_uid": self.UID, "series_name": "New Year's Extravaganza 2027",
                "resolved_url": "https://example.test/series", "source": "pokeratlas_html",
                "found": True,
                "events": [{"start_date": "2026-12-24", "buy_in": 400,
                            "scrape_html_hash": "d" * 64,
                            "scrape_timestamp": "2026-11-30T00:00:00+00:00",
                            "source": "pokeratlas_html"}],
            },
            "00000000-0000-0000-0000-000000000001",
        )
        self.assertIsNotNone(parent)
        for key in ("venue_name", "city", "state"):
            self.assertNotIn(key, parent)



class SeriesEditionYearGuardTests(unittest.TestCase):
    """2026-11-30: pokeratlas.com/poker-tournament-series/deepstack-extravaganza-iv-
    venetian-las-vegas-2017 carries a CURRENT-year header ("Oct 30 - Dec 23, 2026")
    over the 2017 edition: its description says "October 30 - November 26, 2017"
    and its events are the 2017 schedule. The header overlapped the stored
    window, so the 2017 edition would have been re-dated as running now."""

    STALE_UID = "pa_deepstack-extravaganza-iv-venetian-las-vegas-2017"
    CURRENT_UID = "pa_new-years-extravaganza-2027-venetian-las-vegas-2026"

    @staticmethod
    def _page(slug, title, header_dates, description):
        return f"""
        <html><head>
          <link rel="canonical" href="https://www.pokeratlas.com/poker-tournament-series/{slug}">
          <title>{title} Tournament Schedule and Information - PokerAtlas</title>
          <meta name="description" content="{description}">
        </head><body><header>
          <h1>{title}</h1>
          <div class="date">{header_dates}</div>
          <div class="address">
            <span class="name"><a href="/poker-room/venetian-las-vegas">Venetian Las Vegas</a></span>
            <span class="location">Las Vegas, NV</span>
          </div>
        </header>
        <div class="series-description"><p>{description}</p></div>
        <ol>
          <li class="panel tournament-item one-time"><span class="month">Nov</span><span class="day">2</span>
            <span class="hour">11:00am</span><span class="detail name">DSE IV #01 $250 NLH</span>
            <div class="buy-in">$250</div><div class="type">NL Holdem</div></li>
          <li class="panel tournament-item one-time"><span class="month">Dec</span><span class="day">24</span>
            <span class="hour">11:00am</span><span class="detail name">NYE #01 $400 NLH</span>
            <div class="buy-in">$400</div><div class="type">NL Holdem</div></li>
        </ol></body></html>
        """

    def _scrape(self, uid, page, stored):
        with (
            mock.patch.object(scraper, "fetch_with_retry",
                              return_value=(page, 200, page.encode(), "f" * 64)),
            mock.patch.object(scraper, "_try_cardplayer", return_value=[]),
            mock.patch.object(scraper, "_try_bravo_venue", return_value=[]),
            mock.patch.object(scraper, "save_evidence", return_value="evidence.json"),
            mock.patch.object(scraper, "log"),
        ):
            return scraper.scrape_series({"id": uid, "name": "Series", **stored},
                                         object(), "00000000-0000-0000-0000-000000000001")

    def test_stale_2017_page_with_a_current_year_header_is_refused(self):
        page = self._page(
            self.STALE_UID[3:], "DeepStack Extravaganza IV", "Oct 30 - Dec 23, 2026",
            "DeepStack Extravaganza IV runs October 30 - November 26, 2017 at the Venetian.",
        )
        header = scraper.parse_pa_series_page_header(page)
        self.assertEqual(("2026-10-30", "2026-12-23"), (header["start_date"], header["end_date"]))
        self.assertEqual([2017], header["description_years"])
        stored = {"start_date": "2026-11-01", "end_date": "2026-12-23"}
        self.assertEqual(
            ("2026-11-01", "2026-12-23", "page_edition_mismatch"),
            scraper.pa_page_window_for_series({"id": self.STALE_UID, **stored}, header),
        )
        result = self._scrape(self.STALE_UID, page, stored)
        self.assertFalse(result["found"])
        self.assertEqual([], result["events"])
        self.assertIn("page_edition_mismatch", result["flags"])
        self.assertNotIn("venue_name", result)

    def test_slug_year_alone_refuses_a_header_two_years_on(self):
        header = {"start_date": "2026-10-30", "end_date": "2026-12-23"}
        self.assertEqual(
            "page_edition_mismatch",
            scraper.pa_page_window_for_series({"id": self.STALE_UID}, header)[2],
        )

    def test_a_description_in_another_year_refuses_the_header(self):
        header = {"start_date": "2026-10-30", "end_date": "2026-12-23", "description_years": [2017]}
        self.assertEqual(
            "page_edition_mismatch",
            scraper.pa_page_window_for_series({"id": "pa_deepstack-extravaganza-iv"}, header)[2],
        )

    def test_a_2026_series_running_into_january_2027_is_accepted(self):
        page = self._page(
            self.CURRENT_UID[3:], "New Year's Extravaganza 2027", "Dec 24 - Jan 10, 2027",
            "New Year's Extravaganza 2027 runs December 24, 2026 - January 10, 2027.",
        )
        header = scraper.parse_pa_series_page_header(page)
        self.assertEqual([2026, 2027], header["description_years"])
        self.assertEqual(
            ("2026-12-24", "2027-01-10", "page_window"),
            scraper.pa_page_window_for_series(
                {"id": self.CURRENT_UID, "start_date": "2027-01-01", "end_date": "2027-12-31"},
                header,
            ),
        )
        self.assertEqual(2026, scraper.pa_series_edition_year({"id": self.CURRENT_UID}))
        result = self._scrape(self.CURRENT_UID, page,
                              {"start_date": "2026-12-24", "end_date": "2027-01-10"})
        self.assertNotIn("page_edition_mismatch", result["flags"])
        self.assertIn("2026-12-24", [row["start_date"] for row in result["events"]])


class SeriesDaemonCadenceTests(unittest.TestCase):
    """The 6-hourly series cycle drifted to 6h24m-6h42m: it counted 21,600
    one-second sleeps after each cycle ended."""

    def test_cycles_start_every_six_hours_from_the_previous_start(self):
        clock = [0.0]
        starts = []

        def cycle():
            starts.append(clock[0])
            clock[0] += 600.0                     # a ten-minute cycle
            if len(starts) == 3:
                scraper.STOP_REQUESTED = True
            return 5

        def slow_sleep(seconds):
            clock[0] += seconds * 1.05            # every tick overshoots by 5%

        with (mock.patch.object(scraper, "main", side_effect=cycle),
              mock.patch.object(scraper.time, "sleep", side_effect=slow_sleep),
              mock.patch.object(scraper.time, "time", side_effect=lambda: clock[0]),
              mock.patch.object(scraper, "log"),
              mock.patch("signal.signal"),
              mock.patch.dict(scraper.RUN_ERRORS, {k: 0 for k in scraper.RUN_ERRORS}, clear=True)):
            try:
                scraper.run_daemon()
            finally:
                scraper.STOP_REQUESTED = False
        gaps = [b - a for a, b in zip(starts, starts[1:])]
        self.assertEqual(2, len(gaps))
        for gap in gaps:
            self.assertGreaterEqual(gap, 21600.0)
            self.assertLess(gap, 21600.0 + 1.1)

    def test_degraded_backoff_counts_from_the_end_of_the_failed_cycle(self):
        control = {"degraded": True, "sleep_seconds": 300}
        self.assertEqual(1300.0, scraper.daemon_next_cycle_at(0.0, 1000.0, control))
        control = {"degraded": False, "sleep_seconds": 21600}
        self.assertEqual(21600.0, scraper.daemon_next_cycle_at(0.0, 1000.0, control))

class AuthoritativeEventReconciliationTests(unittest.TestCase):
    SOURCE_URL = (
        "https://www.pokeratlas.com/poker-tournament-series/"
        "2026-daytona-beach-summer-classic-daytona-beach-2026"
    )

    @staticmethod
    def _row(row_id, event_uid, *, source_url=None, quality="scraped_inferred",
             source="pokeratlas_html", start_date="2026-10-01",
             series_uid="pa_daytona"):
        notes = f"Source: {source_url}" if source_url else None
        return {
            "id": row_id,
            "event_uid": event_uid,
            "series_uid": series_uid,
            "source": source,
            "notes": notes,
            "data_quality": quality,
            "start_date": start_date,
            "end_date": None,
        }

    def setUp(self):
        for counter in scraper.RUN_ERRORS:
            scraper.RUN_ERRORS[counter] = 0

    def test_retirement_is_exact_source_scoped_and_preserves_history_and_curation(self):
        rows = [
            self._row("retire", "moved-event", source_url=self.SOURCE_URL),
            self._row("keep-current", "current-event", source_url=self.SOURCE_URL),
            self._row(
                "keep-manual", "manual-event", source_url=self.SOURCE_URL,
                quality="manual_research",
            ),
            self._row(
                "keep-other-source", "other-source-event",
                source_url="https://example.test/another-series",
            ),
            self._row("keep-no-provenance", "no-source-event"),
            self._row(
                "keep-history", "historical-event", source_url=self.SOURCE_URL,
                start_date="2026-08-01",
            ),
            self._row(
                "keep-other-series", "other-series-event", source_url=self.SOURCE_URL,
                series_uid="pa_other",
            ),
            self._row(
                "keep-already-stale", "stale-event", source_url=self.SOURCE_URL,
                quality="stale",
            ),
        ]

        self.assertEqual(
            scraper.retirable_series_event_ids(
                rows,
                current_event_uids={"current-event"},
                series_uid="pa_daytona",
                source_url=self.SOURCE_URL,
                today=date(2026, 9, 6),
            ),
            ["retire"],
        )

    def test_a_past_row_outside_the_page_dates_is_not_history(self):
        # 2026-11-29: The Gardens Winter Series (Dec 26 - Jan 11, 2027) kept
        # its January 2027 events dated January 2026 as "history".
        rows = [
            self._row("retire-misdated", "jan-2026", source_url=self.SOURCE_URL,
                      start_date="2026-01-04"),
            self._row("keep-real-history", "dec-27", source_url=self.SOURCE_URL,
                      start_date="2026-12-27"),
            self._row("keep-satellite", "dec-25", source_url=self.SOURCE_URL,
                      start_date="2026-12-25"),
        ]
        later = date(2027, 1, 30)
        self.assertEqual(
            ["retire-misdated"],
            scraper.retirable_series_event_ids(
                rows, {"current-event"}, "pa_daytona", self.SOURCE_URL,
                today=later, window=("2026-12-26", "2027-01-11"),
            ),
        )
        # Without page-verified dates the grace window still protects all past rows.
        self.assertEqual(
            [],
            scraper.retirable_series_event_ids(
                rows, {"current-event"}, "pa_daytona", self.SOURCE_URL, today=later,
            ),
        )

    def test_a_series_page_carries_its_dates_into_reconciliation(self):
        uid = "pa_the-gardens-winter-series-the-gardens-hawaiian-gardens-2026"
        page = (
            f'<link rel="canonical" href="https://www.pokeratlas.com/poker-tournament-series/{uid[3:]}">'
            '<h1>The Gardens Winter Series</h1>'
            '<div class="date">Dec 26 - Jan 11, 2027</div>'
            '<div class="address"><span class="name"><a href="/poker-room/the-gardens-casino">'
            'The Gardens Casino</a></span><span class="location">Hawaiian Gardens, CA</span></div>'
            '<ol><li class="panel tournament-item one-time"><span class="month">Jan</span>'
            '<span class="day">4</span><span class="hour">12:00pm</span>'
            '<span class="detail name">Winter Series NLH</span><div class="buy-in">$130</div>'
            '<div class="type">NL Holdem</div></li></ol>'
        )
        with (
            mock.patch.object(scraper, "fetch_with_retry",
                              return_value=(page, 200, page.encode(), "e" * 64)),
            mock.patch.object(scraper, "_try_cardplayer", return_value=[]),
            mock.patch.object(scraper, "_try_bravo_venue", return_value=[]),
            mock.patch.object(scraper, "save_evidence", return_value="evidence.json"),
            mock.patch.object(scraper, "log"),
        ):
            result = scraper.scrape_series(
                {"id": uid, "name": "The Gardens Winter Series"},
                object(), "00000000-0000-0000-0000-000000000001",
            )
        self.assertTrue(result["reconcile_complete"])
        self.assertEqual(("2026-12-26", "2027-01-11"), result["reconcile_window"])
        self.assertEqual(["2027-01-04"], [row["start_date"] for row in result["events"]])

    def test_empty_or_unproven_current_set_can_never_retire_rows(self):
        rows = [self._row("do-not-retire", "old-event", source_url=self.SOURCE_URL)]
        self.assertEqual(
            scraper.retirable_series_event_ids(
                rows, set(), "pa_daytona", self.SOURCE_URL,
                today=date(2026, 9, 6),
            ),
            [],
        )
        self.assertEqual(
            scraper.retirable_series_event_ids(
                rows, {"current-event"}, "pa_daytona", "",
                today=date(2026, 9, 6),
            ),
            [],
        )

    def test_pokeratlas_schedule_retires_superseded_cardplayer_fallback_rows(self):
        # Borgata December Deep Stack Series (2026-12-01): CardPlayer fallback
        # wrote two summary rows while PokerAtlas was down; once PokerAtlas
        # republished full flight rows, the lower-priority CardPlayer rows must
        # retire instead of duplicating Day 1A.
        pa_row = self._row("pa-keep", "pa-flight-1a", source_url=self.SOURCE_URL)
        cp_row = {
            **self._row(
                "cp-dup", "cp-summary-1",
                source_url="https://www.cardplayer.com/poker-tournaments/1636441-2026-december-deep-stack-series",
            ),
            "source": "cardplayer",
            "data_quality": "scraped_inferred",
        }
        curated_row = {
            **self._row("manual-keep", "curated-1", source_url="https://borgata.mgmresorts.com/poker"),
            "source": "manual",
            "data_quality": "curated_verified",
        }
        self.assertEqual(
            scraper.retirable_series_event_ids(
                [pa_row, cp_row, curated_row],
                {"pa-flight-1a"},
                "pa_daytona",
                self.SOURCE_URL,
                today=date(2026, 9, 6),
                current_source="pokeratlas_html",
            ),
            ["cp-dup"],
        )

    def test_series_parent_record_unescapes_html_entities_in_series_name(self):
        rec = scraper.build_series_parent_record(
            {
                "found": True,
                "series_uid": "pa_mspt-26-test",
                "series_name": "MSPT &#39;26 Spring &amp; Summer",
                "source": "pokeratlas_html",
                "resolved_url": "https://www.pokeratlas.com/poker-tournament-series/test",
                "events": [{
                    "start_date": "2026-12-10",
                    "buy_in": 400,
                    "scrape_html_hash": "a" * 64,
                    "scrape_timestamp": "2026-12-01T12:00:00Z",
                }],
            },
            "00000000-0000-0000-0000-000000000001",
        )
        self.assertEqual(rec["series_name"], "MSPT '26 Spring & Summer")

    def test_reconciliation_claim_without_collection_evidence_fails_closed(self):
        result = {
            "series_uid": "pa_daytona",
            "reconcile_complete": True,
            "reconcile_source_url": self.SOURCE_URL,
            "reconcile_event_uids": ["current-event"],
            "reconcile_expected_event_count": 1,
        }
        with mock.patch.object(
            scraper, "sb_get_series_events_for_reconciliation",
        ) as read_existing:
            self.assertFalse(scraper.reconcile_authoritative_series_events(result))
        read_existing.assert_not_called()
        self.assertEqual(scraper.RUN_ERRORS["patch_failed"], 1)

    def test_exact_id_patch_requires_every_requested_row_back(self):
        class Response:
            status = 200

            def __enter__(self):
                return self

            def __exit__(self, *_args):
                return False

            def read(self):
                return json.dumps([{"id": "event-id-1"}]).encode()

        with mock.patch.object(
            scraper.urllib.request, "urlopen", return_value=Response(),
        ) as urlopen:
            self.assertTrue(scraper.sb_mark_series_events_stale(["event-id-1"]))

        request = urlopen.call_args.args[0]
        self.assertIn("?id=in.(event-id-1)", request.full_url)
        self.assertEqual(json.loads(request.data), {"data_quality": "stale"})

    def test_exact_id_patch_fails_closed_on_incomplete_confirmation(self):
        class Response:
            status = 200

            def __enter__(self):
                return self

            def __exit__(self, *_args):
                return False

            def read(self):
                return b"[]"

        with mock.patch.object(
            scraper.urllib.request, "urlopen", return_value=Response(),
        ):
            self.assertFalse(scraper.sb_mark_series_events_stale(["event-id-1"]))
        self.assertEqual(scraper.RUN_ERRORS["patch_failed"], 1)

    def test_reconcile_reads_then_patches_only_computed_exact_ids(self):
        result = {
            "series_uid": "pa_daytona",
            "reconcile_complete": True,
            "reconcile_source_url": self.SOURCE_URL,
            "reconcile_event_uids": ["current-event"],
            "reconcile_expected_event_count": 1,
            "reconcile_evidence": "complete_pokeratlas_html_contract",
        }
        existing = [
            self._row(
                "retire", "moved-event", source_url=self.SOURCE_URL,
                start_date="2099-10-01",
            ),
            self._row(
                "keep", "current-event", source_url=self.SOURCE_URL,
                start_date="2099-10-02",
            ),
        ]
        with (
            mock.patch.object(
                scraper, "sb_get_series_events_for_reconciliation",
                return_value=existing,
            ),
            mock.patch.object(
                scraper, "sb_mark_series_events_stale", return_value=True,
            ) as stale,
        ):
            self.assertTrue(scraper.reconcile_authoritative_series_events(result))
        stale.assert_called_once_with(["retire"])

    def test_flush_reconciles_only_after_every_event_and_parent_patch_persist(self):
        result = {
            "series_uid": "pa_daytona",
            "series_name": "Daytona Summer Classic",
            "found": True,
            "events": [
                {
                    "event_uid": "current-event",
                    "series_uid": "pa_daytona",
                    "buy_in": 300,
                    "start_date": "2026-10-01",
                    "source": "pokeratlas_html",
                    "scrape_html_hash": "a" * 64,
                    "scrape_timestamp": "2026-09-06T20:00:00+00:00",
                }
            ],
            "source": "pokeratlas_html",
            "resolved_url": self.SOURCE_URL,
            "reconcile_complete": True,
            "reconcile_source_url": self.SOURCE_URL,
            "reconcile_event_uids": ["current-event"],
            "reconcile_expected_event_count": 1,
            "reconcile_evidence": "complete_pokeratlas_html_contract",
        }
        with (
            mock.patch.object(scraper, "sb_ensure_series_parent", return_value=True),
            mock.patch.object(
                scraper, "sb_upsert_events_confirmed", return_value={"current-event"},
            ),
            mock.patch.object(scraper, "sb_patch_series", return_value=True),
            mock.patch.object(
                scraper, "reconcile_authoritative_series_events", return_value=True,
            ) as reconcile,
        ):
            self.assertEqual(scraper.flush_chunk([result], "batch", False), 1)
        reconcile.assert_called_once_with(result)

    def test_flush_does_not_reconcile_a_partially_persisted_series(self):
        result = {
            "series_uid": "pa_daytona",
            "series_name": "Daytona Summer Classic",
            "found": True,
            "events": [
                {
                    "event_uid": "event-one",
                    "series_uid": "pa_daytona",
                    "buy_in": 300,
                    "start_date": "2026-10-01",
                    "source": "pokeratlas_html",
                    "scrape_html_hash": "a" * 64,
                    "scrape_timestamp": "2026-09-06T20:00:00+00:00",
                },
                {
                    "event_uid": "event-two",
                    "series_uid": "pa_daytona",
                    "buy_in": 400,
                    "start_date": "2026-10-02",
                    "source": "pokeratlas_html",
                    "scrape_html_hash": "a" * 64,
                    "scrape_timestamp": "2026-09-06T20:00:00+00:00",
                },
            ],
            "source": "pokeratlas_html",
            "resolved_url": self.SOURCE_URL,
            "reconcile_complete": True,
            "reconcile_source_url": self.SOURCE_URL,
            "reconcile_event_uids": ["event-one", "event-two"],
            "reconcile_expected_event_count": 2,
            "reconcile_evidence": "complete_pokeratlas_html_contract",
        }
        with (
            mock.patch.object(scraper, "sb_ensure_series_parent", return_value=True),
            mock.patch.object(
                scraper, "sb_upsert_events_confirmed", return_value={"event-one"},
            ),
            mock.patch.object(scraper, "sb_patch_series") as patch_parent,
            mock.patch.object(scraper, "reconcile_authoritative_series_events") as reconcile,
        ):
            self.assertEqual(scraper.flush_chunk([result], "batch", False), 1)
        patch_parent.assert_not_called()
        reconcile.assert_not_called()


class SessionTeardownStopsPlaywright(unittest.TestCase):
    """2026-11-17, incident 10dabbbe: one failed close wedged the series daemon.

    Playwright's sync API keeps its asyncio loop registered as running on the
    thread until Playwright.stop(). Scrapling 0.4.7 SyncSession.close() closes
    context, browser, then Playwright, and stops at the first error, so a dead
    context left the loop running and every later create_session() refused
    with "cannot start sync Playwright inside a running event loop".
    """

    class _Playwright:
        def __init__(self):
            import asyncio
            self.loop = asyncio.new_event_loop()
            asyncio._set_running_loop(self.loop)
            self.stopped = 0

        def stop(self):
            import asyncio
            self.stopped += 1
            asyncio._set_running_loop(None)
            self.loop.close()

    class _DeadContext:
        def close(self):
            raise RuntimeError("Target page, context or browser has been closed")

    class _Browser:
        def __init__(self):
            self.closed = 0

        def close(self):
            self.closed += 1

    def _session(self):
        outer = self

        class ScraplingLikeSession:
            # The exact order and early exit of scrapling SyncSession.close().
            def __init__(self):
                self.playwright = outer._Playwright()
                self.browser = outer._Browser()
                self.context = outer._DeadContext()
                self._is_alive = True

            def close(self):
                if not self._is_alive:
                    return
                if self.context:
                    self.context.close()
                    self.context = None
                if self.browser:
                    self.browser.close()
                    self.browser = None
                if self.playwright:
                    self.playwright.stop()
                    self.playwright = None
                self._is_alive = False

        return ScraplingLikeSession()

    def tearDown(self):
        import asyncio
        asyncio._set_running_loop(None)

    def _running_loop(self):
        import asyncio
        try:
            asyncio.get_running_loop()
        except RuntimeError:
            return False
        return True

    def test_the_old_swallowed_close_leaves_the_loop_running(self):
        session = self._session()
        playwright = session.playwright
        try:
            session.close()
        except Exception:
            pass
        self.assertTrue(self._running_loop(), "reproduces the wedge create_session() refuses")
        playwright.stop()

    def test_close_session_stops_playwright_after_a_dead_context(self):
        session = self._session()
        playwright, browser = session.playwright, session.browser
        with mock.patch.object(scraper, "log"):
            scraper.close_session(session)
        self.assertFalse(self._running_loop(), "the next create_session() must be able to start")
        self.assertEqual(playwright.stopped, 1)
        self.assertEqual(browser.closed, 1)
        self.assertIsNone(session.playwright)
        self.assertIsNone(session.browser)
        self.assertIsNone(session.context)

    def test_close_session_is_once_and_tolerates_none_and_clean_sessions(self):
        with mock.patch.object(scraper, "log"):
            scraper.close_session(None)
            session = self._session()
            session.context = None
            playwright = session.playwright
            scraper.close_session(session)
            scraper.close_session(session)
        self.assertEqual(playwright.stopped, 1)
        self.assertFalse(self._running_loop())

    def test_every_session_release_goes_through_close_session(self):
        import re as _re
        source = Path(scraper.__file__).read_text()
        helper = source[source.index("def close_session("):source.index("def create_session(")]
        self.assertEqual(len(_re.findall(r"session\.close\(\)", source)),
                         len(_re.findall(r"session\.close\(\)", helper)))
        self.assertNotRegex(source, r"try: session\.close\(\)")


class RestartPublishesTheLiveSession(unittest.TestCase):
    """2026-11-17, incident 10dabbbe: the drift restart left the closed session
    published, so fetch_with_retry() fetched on it and its recovery tried to
    start a second Playwright beside the live replacement."""

    class _Session:
        def __init__(self, name):
            self.name = name
            self.closed = False
            self.fetches = 0

        def fetch(self, url, **kwargs):
            self.fetches += 1
            if self.closed:
                raise RuntimeError("Context manager has been closed")
            return mock.Mock(status=200, body=b"<html>" + self.name.encode() + b"</html>")

        def close(self):
            self.closed = True

    def setUp(self):
        self.saved = scraper.CURRENT_SESSION
        self.made = []

        def make():
            session = self._Session("replacement-%d" % len(self.made))
            self.made.append(session)
            return session

        patches = [mock.patch.object(scraper, "create_session", side_effect=make),
                   mock.patch.object(scraper, "log"),
                   mock.patch.object(scraper.time, "sleep")]
        for patcher in patches:
            patcher.start()
            self.addCleanup(patcher.stop)

    def tearDown(self):
        scraper.CURRENT_SESSION = self.saved

    def test_a_restart_publishes_the_replacement_and_fetches_follow_it(self):
        old = self._Session("old")
        scraper.CURRENT_SESSION = old
        new = scraper.restart_session(old)
        self.assertTrue(old.closed)
        self.assertIs(scraper.CURRENT_SESSION, new)
        html, status, _, _ = scraper.fetch_with_retry(new, "https://example.invalid/series")
        self.assertEqual(status, 200)
        self.assertIn("replacement-0", html)
        self.assertEqual(old.fetches, 0, "nothing may fetch on the closed session")
        self.assertEqual(len(self.made), 1, "no second browser beside the live one")

    def test_the_old_unpublished_drift_restart_fetched_on_the_closed_session(self):
        # The pre-fix drift branch: close, create, rebind the local only.
        old = self._Session("old")
        scraper.CURRENT_SESSION = old
        scraper.close_session(old)
        new = scraper.create_session()
        scraper.fetch_with_retry(new, "https://example.invalid/series")
        self.assertGreater(old.fetches, 0)
        self.assertEqual(new.fetches, 0)
        self.assertGreater(len(self.made), 1, "its recovery started a second browser")

    def test_every_restart_site_goes_through_restart_session(self):
        import re as _re
        source = Path(scraper.__file__).read_text()
        body = source[source.index("def restart_session("):source.index("def create_session(")]
        for match in _re.finditer(r"^( *)(\w+) = create_session\(\)\n", source, _re.M):
            if body.find(match.group(0).strip()) != -1 and match.start() > source.index("def restart_session(") \
                    and match.start() < source.index("def create_session("):
                continue
            following = source[match.end():match.end() + 200].lstrip()
            self.assertTrue(following.startswith("CURRENT_SESSION = " + match.group(2)),
                            "an unpublished session start: " + source[match.start():match.end() + 80])
        for marker in ('log("  ⚡ Drift detected', 'log("  🔄 6h session refresh',
                       'log(f"  ♻️  Recycle at', 'log(f"  ⚡ Circuit breaker'):
            start = source.index(marker)
            self.assertIn("restart_session(session", source[start:start + 300], marker)

    def test_wave3_series_hardening_year_time_entities_and_multiflight_uid(self):
        # pa_2026-... and 2027 slugs must extract their real year despite leading underscore
        self.assertEqual(scraper.extract_series_year("pa_2026-spring-classic"), 2026)
        self.assertEqual(scraper.extract_series_year("pa_2027-winter-open"), 2027)
        # normalize_time_to_24h handles whole hours, p.m., and bare p
        self.assertEqual(scraper.normalize_time_to_24h("1:00 p.m."), "13:00:00")
        self.assertEqual(scraper.normalize_time_to_24h("7 PM"), "19:00:00")
        self.assertEqual(scraper.normalize_time_to_24h("7:15p"), "19:15:00")
        self.assertEqual(scraper.normalize_time("1:00 p.m."), "1:00 PM")
        # HTML entity unescaping in series_identity_name and make_event_rec
        self.assertEqual(
            scraper.series_identity_name("Rock &amp; Roll &#39;26"),
            scraper.series_identity_name("Rock & Roll '26"),
        )
        rec = scraper.make_event_rec(
            series_uid="pa_test-2026",
            series_name="Test Series",
            batch_id="batch-1",
            event_uid="pa_test-2026_e1_deadbeef",
            event_name="2026 Winnin&#39; O&#39; the Green - $240 Event",
            event_number=1,
            buy_in=240,
            game_type="NLH",
            fmt="No-Limit Hold'em",
            guarantee=50000,
            start_date="2026-12-10",
            start_time="11:00:00",
            end_date="2026-12-10",
            starting_stack=25000,
            blind_levels=30,
            fee=None,
            entries=None,
            prize_pool=None,
            day_number=1,
            flight="1A",
            late_reg_levels=None,
            re_entry=True,
            re_entry_limit=None,
            unlimited_re_entry=False,
            venue_name="Bicycle &amp; Casino",
            city="Bell Gardens",
            state="CA",
            source="pokeratlas_html",
            source_url="https://www.pokeratlas.com/poker-tournament-series/test",
            html_hash="a" * 64,
        )
        self.assertIsNotNone(rec)
        self.assertEqual(rec["event_name"], "2026 Winnin' O' the Green - $240 Event")
        self.assertEqual(rec["venue_name"], "Bicycle & Casino")

    def test_resolve_series_venue_id_matches_name_core_and_slug(self):
        rooms = [
            {"id": 2499, "name": "Bellagio Poker Room", "state": "NV", "pokeratlas_slug": "bellagio-las-vegas"},
            {"id": 1828, "name": "Lodge Poker Club", "state": "TX", "pokeratlas_slug": "lodge-card-club-austin-round-rock"},
        ]
        self.assertEqual(
            scraper.resolve_series_venue_id({"venue_name": "Bellagio Hotel & Casino", "state": "NV"}, rooms),
            2499,
        )
        self.assertEqual(
            scraper.resolve_series_venue_id({"series_uid": "pa_winter-series-lodge-card-club-austin-round-rock-2026"}, rooms),
            1828,
        )
        self.assertIsNone(
            scraper.resolve_series_venue_id({"venue_name": "Unknown Room", "state": "NV"}, rooms)
        )

    def test_state_tz_includes_canadian_provinces(self):
        for prov, expected in [("ON", "America/Toronto"), ("BC", "America/Vancouver"), ("QC", "America/Toronto"), ("AB", "America/Edmonton")]:
            self.assertEqual(scraper.STATE_TZ.get(prov), expected)



class ReviewSourceTests(unittest.TestCase):
    def test_exact_reviewed_source_is_bound_to_current_catalog(self):
        from pnm_review_sources import reviewed_keys, REVIEWED_ROOMS
        self.assertEqual(len(REVIEWED_ROOMS), 93)
        vid, name, city, state, alias, town, url = REVIEWED_ROOMS[0]
        room = dict(id=vid, name=name, city=city, state=state)
        key = (url, *map(scraper._review_key, (alias, town, state)))
        self.assertIn(key, reviewed_keys([room], scraper._review_key))
        for field in room:
            self.assertNotIn(key, reviewed_keys([{**room,field:'changed'}],scraper._review_key))

    def test_a_room_the_operator_denies_stays_out_until_the_decision_lapses(self):
        from datetime import date, timedelta
        from pnm_review_sources import HELD_ROOMS, REJECTED_ROOMS, REJECTION_DAYS, lapsed_rejections, reviewed_keys
        reviewed = date.fromisoformat(REJECTED_ROOMS[0][0])
        key = ("https://pokeryeti.com/rooms/muckleshoot-casino-poker-room",
               *map(scraper._review_key, ("Muckleshoot Casino Resort", "Auburn", "WA")))
        for days, held in ((0, True), (REJECTION_DAYS, True), (REJECTION_DAYS + 1, False)):
            day = reviewed + timedelta(days=days)
            self.assertEqual(key in reviewed_keys([], scraper._review_key, day), held)
            self.assertEqual(key in lapsed_rejections(scraper._review_key, day), not held)
        for row in REJECTED_ROOMS:
            self.assertRegex(row[5], r"^https://")
            self.assertGreater(len(row[6]), 20)
        # A decision may name any source page in full; both kinds are held.
        held = {k[0] for k in reviewed_keys([], scraper._review_key, reviewed)}
        self.assertIn("https://chipguide.themogh.org/cg_chip2.php?id=CASFB", held)
        self.assertEqual(len(held), len(REJECTED_ROOMS) + len(HELD_ROOMS))
        self.assertTrue(all(url.count("https://") == 1 for url in held))

    def test_an_unproven_name_is_parked_and_always_comes_back(self):
        from datetime import date, timedelta
        from pnm_review_sources import HELD_DAYS, HELD_ROOMS, held_keys, lapsed_rejections, reviewed_keys
        reviewed = date.fromisoformat(HELD_ROOMS[0][0])
        for _, name, city, state, url in HELD_ROOMS:
            self.assertRegex(url, r"^https://")
            key = (url, *map(scraper._review_key, (name, city, state)))
            for days, parked in ((0, True), (HELD_DAYS, True), (HELD_DAYS + 1, False)):
                day = reviewed + timedelta(days=days)
                self.assertEqual(key in reviewed_keys([], scraper._review_key, day), parked)
                self.assertEqual(key in lapsed_rejections(scraper._review_key, day), not parked)
            other = ("https://pokeryeti.com/rooms/another-source", *key[1:])
            self.assertNotIn(other, held_keys(scraper._review_key, reviewed))
        self.assertEqual(len({r[1:4] for r in HELD_ROOMS}), len(HELD_ROOMS))

    def test_a_travelling_host_is_one_operator_in_every_town(self):
        from pnm_review_sources import reviewed_keys
        host = dict(id=3479, name="CCG Poker", city="Willowbrook", state="IL")
        key = ("https://www.pokeratlas.com/poker-room/ccg-poker-darien",
               *map(scraper._review_key, ("Chicago Charitable Games", "Darien", "IL")))
        self.assertIn(key, reviewed_keys([host], scraper._review_key))

    def test_two_cardrooms_at_one_address_or_operator_are_never_merged(self):
        from pnm_review_sources import REVIEWED_ROOMS
        slugs = {row[6].rsplit("/", 1)[-1] for row in REVIEWED_ROOMS}
        # Westlane is Suite 101 beside Kings Card Club (103); Fortune La Center
        # is a different licensed building from the poker room at 105 W 4th St.
        self.assertNotIn("westlane-card-room-poker-room", slugs)
        self.assertNotIn("fortune-poker-la-center-poker-room", slugs)

    def test_calendar_requires_brand_location_and_preserves_last_verified_read(self):
        from pnm_review_sources import monitor_calendars, CALENDARS
        import tempfile
        session = mock.Mock()
        def read(url, **kw):
            _, brand, city = next(v for v in CALENDARS.values() if v[0]==url)
            return mock.Mock(url=url, status=200, body=f"<p>{brand} at {city}</p>".encode())
        session.fetch.side_effect = read
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "calendar-review.json"
            self.assertEqual(monitor_calendars(session,Path(tmp))["read"],6)
            before = json.loads(path.read_text())
            session.fetch.side_effect = lambda url,**kw: mock.Mock(url=url,status=200,body=b"login")
            self.assertEqual(monitor_calendars(session,Path(tmp))["read"],0)
            for key,row in json.loads(path.read_text()).items():
                self.assertFalse(row["read"])
                for field in ("last_success","last_hash","changed_at"):
                    self.assertEqual(row[field],before[key][field])
                    self.assertTrue(row[field])

if __name__ == "__main__":
    unittest.main(verbosity=2)
