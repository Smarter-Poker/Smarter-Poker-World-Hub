#!/usr/bin/env python3
"""Exercise the discovery database-to-master handoff without network or writes."""
import os as _os, sys as _sys  # every scripts/test_*.py stays off the network
_sys.path.insert(0, _os.path.dirname(_os.path.abspath(__file__)))
import offline_test_network  # noqa: E402
offline_test_network.install()
import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest import mock

os.environ["SUPABASE_SERVICE_ROLE_KEY"] = "offline-handoff-test-no-authority"
os.environ["SUPABASE_KEY"] = "offline-handoff-test-no-authority"

import scrape_poker_series_discovery as discovery
import poker_series_scraper as scraper


class DiscoveryConnectionDeadlineTests(unittest.TestCase):
    def _assert_finished_connect_cannot_be_killed(self, failed):
        import sys, types
        fetchers = types.ModuleType("scrapling.fetchers")
        fetchers.StealthySession = mock.Mock()
        if failed:
            fetchers.StealthySession.return_value.start.side_effect = TimeoutError()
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

        manager = discovery.SeriesSessionManager()
        with (
            mock.patch.dict(sys.modules, {"scrapling": types.ModuleType("scrapling"),
                                          "scrapling.fetchers": fetchers}),
            mock.patch.object(discovery, "_kill_zombie_browsers"),
            mock.patch.object(discovery, "network_available", return_value=True),
            mock.patch.object(discovery.threading, "Timer", _DispatchedTimer),
            mock.patch.object(discovery, "_hard_kill_on_hang") as hard_kill,
        ):
            self.assertEqual(manager.connect(), not failed)
            self.assertEqual(len(timers), 1)
            self.assertTrue(timers[0].cancelled)
            # A callback already dispatched by Timer can resume after cancel.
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
            import test_series_discovery_handoff
            discovery = test_series_discovery_handoff.discovery
            fetchers = types.ModuleType("scrapling.fetchers")
            fetchers.StealthySession = mock.Mock()
            fetchers.StealthySession.return_value.start.side_effect = lambda: threading.Event().wait(30)
            sys.modules["scrapling"] = types.ModuleType("scrapling")
            sys.modules["scrapling.fetchers"] = fetchers
            discovery._kill_zombie_browsers = lambda: None
            discovery.network_available = lambda: True
            discovery.CONNECT_TIMEOUT_SECONDS = 0.05
            discovery.SeriesSessionManager().connect()
            raise AssertionError("a stalled connect returned")
        """)
        result = subprocess.run(
            [sys.executable, "-c", child], cwd=Path(discovery.__file__).parent,
            capture_output=True, text=True, timeout=5,
        )
        self.assertEqual(result.returncode, 1, result.stdout + result.stderr)
        self.assertIn("connect() hung >0.05s", result.stdout + result.stderr)


class DiscoverySourceHandoffTests(unittest.TestCase):
    def setUp(self):
        network = mock.patch(
            "urllib.request.urlopen",
            side_effect=AssertionError("Offline handoff test attempted network access"),
        )
        network.start()
        self.addCleanup(network.stop)

    def fetch_records(self, rows):
        def read(table, columns, filters):
            if table == "poker_series":
                # Emulate PostgREST projection: an omitted selected column
                # cannot accidentally survive in an over-generous test double.
                return [{k: row.get(k) for k in columns.split(",")} for row in rows]
            return []
        with mock.patch.object(discovery, "sb_get_paged", side_effect=read):
            return discovery.fetch_db_known_series()[1]

    def test_actual_selected_columns_retain_source_and_stable_parent(self):
        records = self.fetch_records([{
            "series_uid": "disc_fall-open-2099", "series_name": "Fall Open 2099",
            "source_url": "https://example.test/2099/fall-open",
            "scrape_url": "https://example.test/obsolete",
            "source": "publisher_listing",
        }])
        self.assertEqual(records[0]["id"], "disc_fall-open-2099")
        self.assertEqual(records[0].get("source_url"), "https://example.test/2099/fall-open")
        self.assertEqual(records[0].get("scrape_source"), "publisher_listing")

    def test_legacy_scrape_url_is_retained_when_source_url_is_empty(self):
        records = self.fetch_records([{
            "series_uid": "legacy-42", "series_name": "Legacy Open 2099",
            "source_url": None, "scrape_url": "https://example.test/legacy",
            "source": None,
        }])
        self.assertEqual(records[0].get("source_url"), "https://example.test/legacy")
        self.assertEqual(records[0].get("scrape_source"), "")

    def test_missing_identity_and_url_are_not_invented(self):
        records = self.fetch_records([{
            "series_uid": None, "series_name": "Unaddressed Open 2099",
            "source_url": None, "scrape_url": None, "source": None,
        }])
        self.assertIsNone(records[0]["id"])
        self.assertEqual(records[0].get("source_url"), "")
        self.assertEqual(records[0].get("scrape_source"), "")

    def test_database_export_and_actual_consumer_preserve_the_same_source(self):
        row = {
            "series_uid": "disc_fall-open-2099", "series_name": "Fall Open 2099",
            "source_url": "https://example.test/fall?edition=2099&room=one",
            "scrape_url": None, "source": "publisher_listing",
            "is_suppressed": False,
        }
        records = self.fetch_records([row])
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "master.json"
            with (
                mock.patch.object(discovery, "MASTER_LIST", path),
                mock.patch.object(scraper, "MASTER_LIST", path),
                mock.patch.object(scraper, "sb_get_paged", return_value=[row]),
                mock.patch.object(discovery, "sb_deactivate_by_id") as deactivate,
            ):
                discovery.build_master_list_and_dedup(records, [])
                exported = json.loads(path.read_text())["master_list"][0]
                consumed = scraper.load_missing_series(force=True)[0]
            deactivate.assert_not_called()
        self.assertEqual(exported["source_url"], row["source_url"])
        self.assertEqual(exported["scrape_source"], row["source"])
        self.assertEqual(consumed["source_url"], row["source_url"])
        self.assertEqual(consumed["id"], row["series_uid"])

    def test_source_handoff_keeps_database_quarantine_effective(self):
        row = {
            "series_uid": "quarantined-42", "series_name": "Quarantined Open 2099",
            "source_url": "https://example.test/quarantined",
            "is_suppressed": True,
        }
        records = self.fetch_records([row])
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "master.json"
            with (
                mock.patch.object(discovery, "MASTER_LIST", path),
                mock.patch.object(scraper, "MASTER_LIST", path),
                mock.patch.object(scraper, "sb_get_paged", return_value=[row]),
            ):
                discovery.build_master_list_and_dedup(records, [])
                self.assertEqual(scraper.load_missing_series(filter_slug="quarantined"), [])


if __name__ == "__main__":
    unittest.main()
