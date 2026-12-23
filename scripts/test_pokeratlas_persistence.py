#!/usr/bin/env python3
"""Focused behavior tests for PokerAtlas retry-safe current-feed writes."""
import os as _os, sys as _sys  # every scripts/test_*.py stays off the network
_sys.path.insert(0, _os.path.dirname(_os.path.abspath(__file__)))
import offline_test_network  # noqa: E402
offline_test_network.install()

import importlib.util
import io
import json
import logging
import os
import subprocess
import sys
import types
import unittest
import urllib.error
from contextlib import ExitStack
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import mock


SCRIPTS_DIR = Path(__file__).resolve().parent
DAEMON_PATH = SCRIPTS_DIR / "pokeratlas-live-daemon.py"
sys.path.insert(0, str(SCRIPTS_DIR))


def _load_daemon():
    spec = importlib.util.spec_from_file_location(
        "pokeratlas_live_daemon_under_test", DAEMON_PATH
    )
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    with mock.patch.dict(
        os.environ,
        {
            "SUPABASE_KEY": "test-service-key",
            "NEXT_PUBLIC_SUPABASE_URL": "https://testproject.supabase.co",
        },
        clear=False,
    ):
        with mock.patch("dotenv.load_dotenv"):
            with mock.patch.object(
                logging, "FileHandler", return_value=logging.NullHandler()
            ):
                with mock.patch.dict(
                    sys.modules,
                    {"browser_heal": types.SimpleNamespace()},
                ):
                    spec.loader.exec_module(module)
    return module


daemon = _load_daemon()


class ExitNamesItsCauseTests(unittest.TestCase):
    """Alert 255584 (2026-11-23): both exit-0 paths of main() had one status."""

    def test_a_writer_lock_held_elsewhere_exits_with_its_own_status(self):
        import fcntl
        with TemporaryDirectory() as tmp:
            lock_file = Path(tmp) / "daemon.lock"
            with mock.patch.object(daemon, "DAEMON_LOCK_FILE", lock_file), \
                    mock.patch.object(daemon, "_daemon_lock_handle", None):
                with open(lock_file, "a+") as holder:
                    fcntl.flock(holder.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
                    holder.write("4242\n")
                    holder.flush()
                    with self.assertLogs(daemon.log, level="ERROR") as logs, \
                            mock.patch.object(daemon, "write_heartbeat") as heartbeat:
                        self.assertEqual(daemon.main(), daemon.EXIT_WRITER_LOCK_HELD)
                    heartbeat.assert_not_called()
        self.assertEqual(daemon.EXIT_WRITER_LOCK_HELD, 75)
        self.assertIn("holder pid 4242", "\n".join(logs.output))

    def test_a_stop_signal_exits_with_the_signal_status(self):
        import signal as signal_module
        with TemporaryDirectory() as tmp:
            lock_file = Path(tmp) / "daemon.lock"

            class Manager:
                consecutive_failures = 0
                tier2_failures = 0

                def disconnect(self):
                    pass

            def stop_during_boot(*_args, **_kwargs):
                daemon.signal_handler(signal_module.SIGTERM, None)

            with mock.patch.object(daemon, "DAEMON_LOCK_FILE", lock_file), \
                    mock.patch.object(daemon, "_daemon_lock_handle", None), \
                    mock.patch.object(daemon, "running", True), \
                    mock.patch.object(daemon, "_stop_signal", None), \
                    mock.patch.object(daemon, "PokerAtlasSessionManager", Manager), \
                    mock.patch.object(daemon, "_kill_zombie_browsers"), \
                    mock.patch.object(daemon, "write_heartbeat", side_effect=stop_during_boot):
                self.assertEqual(daemon.main(), 128 + signal_module.SIGTERM)

    def test_a_clean_run_without_a_signal_is_still_zero(self):
        with TemporaryDirectory() as tmp:
            lock_file = Path(tmp) / "daemon.lock"

            class Manager:
                consecutive_failures = 0
                tier2_failures = 0

                def disconnect(self):
                    pass

            with mock.patch.object(daemon, "DAEMON_LOCK_FILE", lock_file), \
                    mock.patch.object(daemon, "_daemon_lock_handle", None), \
                    mock.patch.object(daemon, "running", False), \
                    mock.patch.object(daemon, "_stop_signal", None), \
                    mock.patch.object(daemon, "PokerAtlasSessionManager", Manager), \
                    mock.patch.object(daemon, "_kill_zombie_browsers"), \
                    mock.patch.object(daemon, "write_heartbeat"):
                self.assertEqual(daemon.main(), 0)


class SessionTeardownTests(unittest.TestCase):
    def test_failed_context_close_still_stops_real_playwright_owner(self):
        import asyncio
        from patchright.sync_api import sync_playwright

        owner = sync_playwright().start()
        manager = daemon.PokerAtlasSessionManager()
        session = types.SimpleNamespace(
            playwright=owner,
            context=types.SimpleNamespace(close=mock.Mock(side_effect=RuntimeError("closed context"))),
            browser=types.SimpleNamespace(close=mock.Mock()),
        )
        session.close = lambda: session.context.close()
        browser = session.browser
        manager.session = session
        try:
            manager.disconnect()
            with self.assertRaises(RuntimeError):
                asyncio.get_running_loop()
            self.assertIsNone(manager.session)
            self.assertFalse(manager._session_dead)
            browser.close.assert_called_once_with()
            # A fresh sync owner must be constructible without a process restart.
            fresh = sync_playwright().start()
            fresh.stop()
        finally:
            owner.stop()

    def test_partially_started_session_without_alive_flag_stops_owner(self):
        manager = daemon.PokerAtlasSessionManager()
        owner = types.SimpleNamespace(stop=mock.Mock())
        session = types.SimpleNamespace(close=mock.Mock(), playwright=owner)
        manager.session = session
        manager.disconnect()
        owner.stop.assert_called_once_with()
        self.assertIsNone(manager.session)


class _Response:
    def __init__(self, rows):
        self._body = json.dumps(rows).encode("utf-8")

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc, traceback):
        return False

    def read(self):
        return self._body


class _Manager:
    def __init__(self, fetch_results=()):
        self.fetch_results = list(fetch_results)
        self.fetch_urls = []
        self.ensure_calls = 0
        self.total_cycles = 0
        self.consecutive_failures = 0
        self.empty_cycle_streak = 0
        self._session_dead = False
        self.session = object()

    def ensure_connected(self):
        self.ensure_calls += 1
        return True

    def fetch_with_fallback(self, url, expected_slug=None, expected_name=None):
        self.fetch_urls.append(url)
        return self.fetch_results.pop(0)


class CollectorWakeTests(unittest.TestCase):
    def test_newest_cycle_wins_and_receipt_write_failure_invalidates_old_success(self):
        with TemporaryDirectory() as directory, mock.patch.dict(
                os.environ, SMARTER_RUNTIME_RUN_ID='this-run', SMARTER_RUNTIME_SUPERVISOR_SHA256='5' * 64), \
                mock.patch.object(daemon, 'LOADED_RELEASE_REVISION', 'a' * 40):
            path = Path(directory) / 'heartbeat.json'
            marker = path.with_name('last-cycle-result.json')
            with mock.patch.object(daemon, 'HEARTBEAT_FILE', path):
                for status, healthy in [('success', True), ('partial', False), ('valid_empty', True)]:
                    daemon.record_cycle_result({'run_status': status, 'healthy_progress': healthy})
                    proof = json.loads(marker.read_text())
                    self.assertIsInstance(proof.pop('completed_at'), float)
                    # Every cycle record names the release, supervisor and process that made it.
                    self.assertEqual(proof, {
                        'daemon': 'pokeratlas', 'runtime_run_id': 'this-run',
                        'release_revision': 'a' * 40, 'supervisor_sha256': '5' * 64, 'pid': os.getpid(),
                        'run_status': status if healthy else 'failed'})
                    daemon.write_heartbeat('running')
                    self.assertTrue(marker.exists())
                with mock.patch.object(daemon, '_atomic_json_write', return_value=False):
                    daemon.record_cycle_result({})
                self.assertFalse(marker.exists())

    def test_terminal_observation_survives_a_later_ordinary_heartbeat(self):
        with TemporaryDirectory() as directory, mock.patch.dict(os.environ, SMARTER_RUNTIME_RUN_ID='this-run'):
            path = Path(directory) / 'heartbeat.json'
            with mock.patch.object(daemon, 'HEARTBEAT_FILE', path):
                daemon.write_heartbeat('hard_kill', {'exit_reason': 'fetch_timeout', 'reason': 'private URL'})
                daemon.write_heartbeat('running')
            terminal = json.loads(path.with_name('last-terminal-heartbeat.json').read_text())
            self.assertEqual(terminal, {'runtime_run_id': 'this-run', 'daemon': 'pokeratlas',
                                        'status': 'hard_kill', 'exit_reason': 'fetch_timeout'})
            self.assertEqual(json.loads(path.read_text())['status'], 'running')

    # Fails on release 49c2f0c3: the watchdog measured these and only the
    # heartbeat that the next process overwrites kept them.
    def test_watchdog_exit_leaves_its_measurements_for_this_runs_supervisor(self):
        with TemporaryDirectory() as directory, mock.patch.dict(os.environ, SMARTER_RUNTIME_RUN_ID='this-run'):
            path = Path(directory) / 'heartbeat.json'
            with mock.patch.object(daemon, 'HEARTBEAT_FILE', path):
                daemon.write_heartbeat('watchdog_exit', {
                    'stale_minutes': 31, 'uptime_minutes': 540, 'consecutive_failures': 2})
                daemon.write_heartbeat('starting')
            self.assertEqual(json.loads(path.with_name('last-terminal-heartbeat.json').read_text()), {
                'runtime_run_id': 'this-run', 'daemon': 'pokeratlas', 'status': 'watchdog_exit',
                'exit_reason': None, 'stale_minutes': 31, 'uptime_minutes': 540, 'consecutive_failures': 2})

    def test_the_heartbeat_states_the_release_supervisor_and_run_that_wrote_it(self):
        release = 'b' * 40
        self.assertEqual(daemon._loaded_release_revision(
            f'/runtime/releases/{release}/scripts/pokeratlas-live-daemon.py'), release)
        # A checkout or any other location is not a release and claims none.
        self.assertIsNone(daemon._loaded_release_revision('/repo/scripts/pokeratlas-live-daemon.py'))
        self.assertIsNone(daemon._loaded_release_revision(f'/runtime/releases/{release[:12]}/scripts/x.py'))
        self.assertIsNone(daemon.LOADED_RELEASE_REVISION)
        with TemporaryDirectory() as directory:
            path = Path(directory) / 'heartbeat.json'
            with mock.patch.object(daemon, 'HEARTBEAT_FILE', path), \
                    mock.patch.object(daemon, 'LOADED_RELEASE_REVISION', release):
                with mock.patch.dict(os.environ, SMARTER_RUNTIME_RUN_ID='this-run',
                                     SMARTER_RUNTIME_SUPERVISOR_SHA256='5' * 64):
                    daemon.write_heartbeat('ok', {'cycle': 3})
                    stated = json.loads(path.read_text())
                    self.assertEqual(
                        {key: stated[key] for key in ('runtime_run_id', 'release_revision',
                                                      'supervisor_sha256', 'pid', 'cycle')},
                        {'runtime_run_id': 'this-run', 'release_revision': release,
                         'supervisor_sha256': '5' * 64, 'pid': os.getpid(), 'cycle': 3})
                    # The supervisor's reader must be able to take it whole.
                    self.assertLess(path.stat().st_size, 4096)
                with mock.patch.dict(os.environ):
                    os.environ.pop('SMARTER_RUNTIME_RUN_ID', None)
                    os.environ.pop('SMARTER_RUNTIME_SUPERVISOR_SHA256', None)
                    daemon.write_heartbeat('ok')
                    unsupervised = json.loads(path.read_text())
                    self.assertIsNone(unsupervised['runtime_run_id'])
                    self.assertIsNone(unsupervised['supervisor_sha256'])

    def run_through_wait(self, first_result, wake_jump, recover):
        now = 0
        calls = []
        def sleep(seconds):
            nonlocal now, wake_jump
            now += seconds + wake_jump
            wake_jump = 0

        def cycle(manager):
            calls.append(manager._session_dead)
            if len(calls) == 1:
                return first_result
            if recover:
                daemon.running = False
                return {'records_saved': 1, 'healthy_progress': True}
            if len(calls) > 2:
                daemon.running = False
            manager.empty_cycle_streak = 1  # A short retry cannot hide a reset stale clock.
            return {'records_saved': 0, 'healthy_progress': False}

        manager = daemon.PokerAtlasSessionManager()
        manager.empty_cycle_streak = 5  # Configured backoff is one hour.
        with ExitStack() as stack:
            stack.enter_context(mock.patch.object(daemon, 'running', True))
            stack.enter_context(mock.patch.object(daemon, 'time',
                types.SimpleNamespace(time=lambda: now, sleep=sleep)))
            stack.enter_context(mock.patch.object(daemon, '_acquire_daemon_lock'))
            stack.enter_context(mock.patch.object(daemon, '_kill_zombie_browsers'))
            stack.enter_context(mock.patch.object(daemon, 'PokerAtlasSessionManager', return_value=manager))
            stack.enter_context(mock.patch.object(daemon, 'run_scrape_cycle', side_effect=cycle))
            heartbeats = stack.enter_context(mock.patch.object(daemon, 'write_heartbeat'))
            stack.enter_context(mock.patch.object(daemon, 'log'))
            try:
                daemon.main()
            except SystemExit as error:
                self.assertEqual(error.code, 1)
        return calls, [call.args[0] for call in heartbeats.call_args_list]

    def test_healthy_collector_scrapes_after_host_wakes(self):
        calls, heartbeats = self.run_through_wait(
            {'records_saved': 1, 'healthy_progress': True}, wake_jump=3600, recover=True)
        self.assertEqual(calls, [False, True])
        self.assertNotIn('watchdog_exit', heartbeats)

    def test_failed_resume_does_not_reset_the_stale_clock(self):
        calls, heartbeats = self.run_through_wait(
            {'records_saved': 1, 'healthy_progress': True}, wake_jump=3600, recover=False)
        self.assertEqual(calls, [False, True])
        self.assertIn('watchdog_exit', heartbeats)

    def test_long_configured_backoff_after_confirmed_partial_writes_allows_next_attempt(self):
        calls, heartbeats = self.run_through_wait(
            {'records_saved': 1, 'healthy_progress': False}, wake_jump=0, recover=True)
        self.assertEqual(calls, [False, False])
        self.assertNotIn('watchdog_exit', heartbeats)

    def test_failure_before_wait_keeps_existing_watchdog(self):
        calls, heartbeats = self.run_through_wait(
            {'records_saved': 0, 'healthy_progress': False}, wake_jump=3600, recover=False)
        self.assertEqual(calls, [False])
        self.assertIn('watchdog_exit', heartbeats)


class ExpectedFetchConditionsAreNotErrorsTests(unittest.TestCase):
    """2026-12-05: 9,057 `ERROR: No Cloudflare challenge found.` lines in one
    runtime.log, written by Scrapling's own handler on every ordinary page."""

    def emitted(self, emit):
        scrapling_log = logging.getLogger('scrapling')
        stream = io.StringIO()
        # Stands where Scrapling's own console handler stands in production.
        handler = logging.StreamHandler(stream)
        handler.setFormatter(logging.Formatter('%(levelname)s: %(message)s'))
        level = scrapling_log.level
        scrapling_log.addHandler(handler)
        scrapling_log.setLevel(logging.INFO)
        try:
            emit(scrapling_log)
        finally:
            scrapling_log.removeHandler(handler)
            scrapling_log.setLevel(level)
        return stream.getvalue().splitlines()

    def test_a_page_without_a_challenge_is_not_logged_as_an_error(self):
        self.assertEqual(self.emitted(lambda log: [
            log.error('No Cloudflare challenge found.') for _ in range(300)]), [])

    def test_every_other_scrapling_record_is_still_written(self):
        def emit(log):
            log.error('No Cloudflare challenge found.')
            log.error('No Cloudflare challenge found. Page.goto: net::ERR_CONNECTION_RESET')
            log.error('Failed to solve the Cloudflare challenge: Timeout 30000ms exceeded')
            log.warning('No Cloudflare challenge found.')
            log.info('The turnstile version discovered is "managed"')
            log.error('Browser closed unexpectedly')
        self.assertEqual(self.emitted(emit), [
            'ERROR: No Cloudflare challenge found. Page.goto: net::ERR_CONNECTION_RESET',
            'ERROR: Failed to solve the Cloudflare challenge: Timeout 30000ms exceeded',
            'WARNING: No Cloudflare challenge found.',
            'INFO: The turnstile version discovered is "managed"',
            'ERROR: Browser closed unexpectedly'])

    def test_the_filter_sits_on_the_logger_scrapling_actually_writes_to(self):
        filters = [f for f in logging.getLogger('scrapling').filters
                   if isinstance(f, daemon._NoChallengeIsNotAnError)]
        self.assertEqual(len(filters), 1)
        spec = importlib.util.find_spec('scrapling')
        if spec is None:
            return  # CI's contract environment has no browser stack; the Mac's venv does.
        package = Path(spec.origin).parent
        self.assertIn('logging.getLogger("scrapling")', (package / 'core/utils/_utils.py').read_text())
        self.assertIn('log.error("' + filters[0].EXPECTED + '")',
                      (package / 'engines/_browsers/_stealth.py').read_text())


class PokerAtlasPersistenceTests(unittest.TestCase):
    def test_partial_saved_cycle_refreshes_liveness_but_keeps_backoff(self):
        cycle_result = {
            "records_saved": 319,
            "healthy_progress": False,
            "run_status": daemon.RUN_PARTIAL,
        }

        control = daemon.daemon_cycle_control(cycle_result)

        self.assertEqual(319, control["saved_records"])
        self.assertTrue(control["refresh_liveness"])
        self.assertFalse(control["use_normal_interval"])
        self.assertFalse(cycle_result["healthy_progress"])

    def test_zero_write_failure_remains_stale_and_in_backoff(self):
        control = daemon.daemon_cycle_control({
            "records_saved": 0,
            "healthy_progress": False,
            "run_status": daemon.RUN_FAILED,
        })

        self.assertFalse(control["refresh_liveness"])
        self.assertFalse(control["use_normal_interval"])

    def test_healthy_zero_write_progress_refreshes_liveness(self):
        control = daemon.daemon_cycle_control({
            "records_saved": 0,
            "healthy_progress": True,
            "run_status": daemon.RUN_MAINTENANCE,
        })

        self.assertTrue(control["refresh_liveness"])
        self.assertTrue(control["use_normal_interval"])

    def _map_slugs(self):
        data = json.loads((daemon.BASE_DIR / 'data' / 'pokeratlas-slug-map.json').read_text())
        return {str(v.get('slug') or '').strip().lower() for v in data['venues']}

    def test_checked_in_registry_keeps_broad_us_coverage_without_border_rooms(self):
        # A directory that lists every mapped slug: the data-truth rules still
        # refuse the crawl's numeric links and the rooms across the border.
        listed = {slug: 1000 + i for i, slug in enumerate(sorted(self._map_slugs()))}
        with mock.patch.object(daemon, "_listed_directory_pokeratlas_slugs", return_value=listed):
            with mock.patch.object(daemon, "_listed_directory_room_names", return_value={}):
                venues = daemon.load_pa_venues()
        slugs = {venue["slug"] for venue in venues}
        refused = {item["slug"]: item["reason"] for item in daemon.ROSTER_EXCLUSIONS["refused"]}
        self.assertEqual(refused["9608"], "not_a_room_slug")
        self.assertEqual(refused["caesars-windsor"], "non_us_room")

        self.assertGreaterEqual(len(venues), 400)
        self.assertEqual(len(slugs), len(venues))
        self.assertFalse({
            "caesars-windsor",
            "casino-niagara-niagara-falls",
        } & slugs)
        self.assertTrue({
            "bay-101-san-jose",
            "bellagio-las-vegas",
            "commerce-casino-los-angeles",
        }.issubset(slugs))

    row = {
        "id": -101,
        "venue_name": "Test Room",
        "game_name": "$1/$3 NLH",
        "source": "pokeratlas",
    }

    venues = [{
        "slug": "test-room",
        "name": "Test Room",
        "discovered_from": "https://www.pokeratlas.com/poker-rooms/texas",
    }]

    def _cycle_context(self, base, **overrides):
        evidence_dir = base / "data" / "scrape-evidence"
        log_dir = base / "data" / "pokeratlas-logs"
        evidence_dir.mkdir(parents=True, exist_ok=True)
        log_dir.mkdir(parents=True, exist_ok=True)
        defaults = {
            "BASE_DIR": base,
            "EVIDENCE_DIR": evidence_dir,
            "LOG_DIR": log_dir,
            "HEARTBEAT_FILE": log_dir / "heartbeat.json",
        }
        defaults.update(overrides)
        stack = ExitStack()
        for name, value in defaults.items():
            stack.enter_context(mock.patch.object(daemon, name, value))
        stack.enter_context(mock.patch.object(daemon, "_maybe_rotate_log"))
        stack.enter_context(mock.patch.object(daemon, "cleanup_evidence_files"))
        stack.enter_context(mock.patch.object(daemon, "cleanup_log_files"))
        stack.enter_context(mock.patch.object(daemon, "write_heartbeat"))
        stack.enter_context(mock.patch.object(daemon, "write_scraper_metric", return_value=True))
        stack.enter_context(mock.patch.object(daemon.time, "sleep"))
        stack.enter_context(mock.patch.object(daemon, "load_pa_venues", return_value=self.venues))
        stack.enter_context(mock.patch.dict(daemon.ROSTER_EXCLUSIONS, {"refused": []}))
        stack.enter_context(
            mock.patch.object(daemon.urllib.request, "urlopen", return_value=_Response([]))
        )
        stack.enter_context(mock.patch.object(daemon, "sb_upsert", side_effect=lambda table, rows, **kwargs: len(rows)))
        stack.enter_context(mock.patch.object(daemon, "save_history_snapshot", return_value=True))
        stack.enter_context(mock.patch.object(daemon, "save_game_history_snapshot", return_value=True))
        return stack

    def _write_sweep_state(self, base, **overrides):
        state = {
            "version": daemon.SWEEP_STATE_CONTRACT_VERSION,
            "map_fingerprint": daemon._venue_map_fingerprint(self.venues),
            "sweep_batch_id": "00000000-0000-0000-0000-000000000123",
            "sweep_started_at": "2026-09-06T12:00:00+00:00",
            "cursor": 0,
            "phase": "cleanup",
            "had_fresh_contract_page": True,
            "had_explicit_no_page": False,
            "had_catalog_data": True,
            "had_persisted_rows": True,
            "updated": "2026-09-06T12:00:00+00:00",
        }
        state.update(overrides)
        target = base / "data" / "pokeratlas-sweep-state.json"
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(json.dumps(state), encoding="utf-8")
        return state, target

    def test_las_vegas_room_title_is_not_a_region_redirect(self):
        html = "<title>Bellagio Poker Room Las Vegas</title>"
        self.assertFalse(
            daemon._is_las_vegas_region_redirect(
                "https://www.pokeratlas.com/poker-room/bellagio-las-vegas/cash-games",
                "bellagio-las-vegas",
                html,
                "https://www.pokeratlas.com/poker-room/bellagio-las-vegas/cash-games",
            )
        )

    def test_non_vegas_region_fallback_is_detected(self):
        html = "<title>Las Vegas Poker Cash Games</title>"
        self.assertTrue(
            daemon._is_las_vegas_region_redirect(
                "https://www.pokeratlas.com/poker-cash-games/connecticut",
                "connecticut",
                html,
                "https://www.pokeratlas.com/poker-cash-games/las-vegas-nevada",
            )
        )
        self.assertFalse(
            daemon._is_las_vegas_region_redirect(
                "https://www.pokeratlas.com/poker-cash-games/las-vegas-nevada",
                "las-vegas-nevada",
                html,
                "https://www.pokeratlas.com/poker-cash-games/las-vegas-nevada",
            )
        )

    def test_bellagio_request_rejects_an_aria_room_response(self):
        requested = (
            "https://www.pokeratlas.com/poker-room/"
            "bellagio-las-vegas/cash-games"
        )
        aria = """
          <html><head>
          <title>ARIA Resort & Casino Poker Room</title>
          <link rel="canonical"
            href="https://www.pokeratlas.com/poker-room/aria-resort-casino-las-vegas/cash-games">
          </head><body><h1>ARIA Resort & Casino</h1>
          <li class="cash-games-list-item">$1/$3 NLH</li></body></html>
        """
        matched, reason = daemon._pokeratlas_room_response_identity(
            requested,
            "bellagio-las-vegas",
            "Bellagio",
            aria,
            requested,
        )
        self.assertFalse(matched)
        self.assertEqual(reason, "canonical_room_path_mismatch")

    def test_source_owned_room_redirect_returns_quarantine_not_html(self):
        requested = (
            "https://www.pokeratlas.com/poker-room/"
            "ccg-poker-burr-ridge/cash-games"
        )
        final = (
            "https://www.pokeratlas.com/poker-room/"
            "ccg-poker-west-chicago/cash-games"
        )
        response = types.SimpleNamespace(
            status=200,
            url=final,
            html_content=(
                "<html><head><title>CCG Poker West Chicago</title></head>"
                "<body><h1>CCG Poker West Chicago</h1>"
                "<li class='cash-games-list-item'>$1/$2 NLH</li>"
                "</body></html>"
            ),
            body=b"",
        )
        manager = daemon.PokerAtlasSessionManager()
        manager.session = types.SimpleNamespace(fetch=lambda *args, **kwargs: response)

        result = manager.fetch_page(
            requested,
            expected_slug="ccg-poker-burr-ridge",
            expected_name="CCG Poker Burr Ridge",
        )

        self.assertIsInstance(result, daemon.RoomIdentityQuarantine)
        self.assertEqual(result.expected_slug, "ccg-poker-burr-ridge")
        self.assertEqual(result.reason, "final_room_path_mismatch")
        self.assertEqual(result.final_url, final)

    def test_body_only_room_mismatch_remains_transient_and_retryable(self):
        requested = (
            "https://www.pokeratlas.com/poker-room/"
            "bellagio-las-vegas/cash-games"
        )
        response = types.SimpleNamespace(
            status=200,
            url=requested,
            html_content=(
                "<html><head><title>ARIA Resort & Casino Poker Room</title></head>"
                "<body><h1>ARIA Resort & Casino</h1>"
                "<li class='cash-games-list-item'>$1/$3 NLH</li>"
                "</body></html>"
            ),
            body=b"",
        )
        manager = daemon.PokerAtlasSessionManager()
        manager.session = types.SimpleNamespace(fetch=lambda *args, **kwargs: response)

        result = manager.fetch_page(
            requested,
            expected_slug="bellagio-las-vegas",
            expected_name="Bellagio",
        )

        self.assertIsNone(result)

    def test_dead_context_reconnects_once_and_retries_same_url_before_fallback(self):
        requested = (
            "https://www.pokeratlas.com/poker-room/test-room/cash-games"
        )
        html = (
            "<html><head><title>Test Room Poker Room</title></head>"
            "<body><h1>Test Room</h1>"
            "<li class='cash-games-list-item'>$1/$3 NLH</li></body></html>"
        )
        response = types.SimpleNamespace(
            status=200,
            url=requested,
            html_content=html,
            body=b"",
        )
        dead_fetch = mock.Mock(side_effect=RuntimeError(
            "BrowserContext.new_page: Target page, context or browser has been closed"
        ))
        recovered_fetch = mock.Mock(return_value=response)
        dead_session = types.SimpleNamespace(fetch=dead_fetch, close=mock.Mock())
        recovered_session = types.SimpleNamespace(
            start=mock.Mock(),
            fetch=recovered_fetch,
            close=mock.Mock(),
        )
        manager = daemon.PokerAtlasSessionManager()
        manager.session = dead_session
        manager.tier2_failures = 5
        timer = mock.Mock()

        with mock.patch.object(daemon, "_browser_heal", None):
            with mock.patch.object(daemon, "_network_available", return_value=True):
                with mock.patch.object(daemon, "_kill_zombie_browsers"):
                    with mock.patch.object(daemon.threading, "Timer", return_value=timer):
                        # This retry test already substitutes the session; inject
                        # its import boundary too, rather than requiring the full
                        # unrelated scraper/browser dependency tree in unit CI.
                        with mock.patch.dict(sys.modules, {
                            "scrapling.fetchers": types.SimpleNamespace(
                                StealthySession=mock.Mock(return_value=recovered_session),
                            ),
                        }):
                            with mock.patch.object(
                                daemon, "fallback_fetch_playwright",
                            ) as playwright_fallback:
                                with mock.patch.object(
                                    daemon, "fallback_fetch_urllib",
                                ) as urllib_fallback:
                                    result = manager.fetch_with_fallback(
                                        requested,
                                        expected_slug="test-room",
                                        expected_name="Test Room",
                                    )

        self.assertEqual(result, html)
        self.assertEqual(dead_fetch.call_count, 1)
        self.assertEqual(recovered_fetch.call_count, 1)
        self.assertEqual(recovered_fetch.call_args.args[0], requested)
        self.assertEqual(manager.tier2_failures, 0)
        recovered_session.start.assert_called_once_with()
        # Four deadlines, each armed and cancelled: the dead fetch, reconnect,
        # outgoing session teardown, and retried fetch. Teardown has its own
        # bound because it also runs outside a reconnect.
        self.assertEqual(timer.start.call_count, 4)
        self.assertEqual(timer.cancel.call_count, 4)
        playwright_fallback.assert_not_called()
        urllib_fallback.assert_not_called()

    def test_dead_context_reconnect_failure_keeps_sweep_cursor_for_retry(self):
        failed_fetch = mock.Mock(side_effect=RuntimeError(
            "BrowserContext.new_page: Target page, context or browser has been closed"
        ))
        manager = daemon.PokerAtlasSessionManager()
        manager.session = types.SimpleNamespace(fetch=failed_fetch)

        with TemporaryDirectory() as tmp:
            base = Path(tmp)
            with self._cycle_context(base):
                with mock.patch.object(manager, "connect", return_value=False) as reconnect:
                    with mock.patch.object(
                        daemon, "fallback_fetch_playwright", return_value=None,
                    ) as playwright_fallback:
                        with mock.patch.object(
                            daemon, "fallback_fetch_urllib", return_value=None,
                        ) as urllib_fallback:
                            with mock.patch.object(daemon, "sb_delete") as delete:
                                result = daemon.run_scrape_cycle(manager)

            state = json.loads(
                (base / "data" / "pokeratlas-sweep-state.json").read_text()
            )

        self.assertEqual(result["run_status"], daemon.RUN_FAILED)
        self.assertFalse(result["healthy_progress"])
        self.assertEqual(state["cursor"], 0)
        self.assertEqual(failed_fetch.call_count, 1)
        reconnect.assert_called_once_with()
        playwright_fallback.assert_called_once()
        urllib_fallback.assert_called_once()
        delete.assert_not_called()

    def test_dead_context_same_url_retry_is_bounded_without_recursion(self):
        requested = (
            "https://www.pokeratlas.com/poker-room/test-room/cash-games"
        )
        dead_error = RuntimeError(
            "BrowserContext.new_page: Target page, context or browser has been closed"
        )
        first_fetch = mock.Mock(side_effect=dead_error)
        retry_fetch = mock.Mock(side_effect=dead_error)
        manager = daemon.PokerAtlasSessionManager()
        manager.session = types.SimpleNamespace(fetch=first_fetch)

        def reconnect_once():
            manager.session = types.SimpleNamespace(fetch=retry_fetch)
            manager._session_dead = False
            return True

        with mock.patch.object(
            manager, "connect", side_effect=reconnect_once,
        ) as reconnect:
            with mock.patch.object(
                daemon, "fallback_fetch_playwright", return_value=None,
            ) as playwright_fallback:
                with mock.patch.object(
                    daemon, "fallback_fetch_urllib", return_value=None,
                ) as urllib_fallback:
                    result = manager.fetch_with_fallback(
                        requested,
                        expected_slug="test-room",
                        expected_name="Test Room",
                    )

        self.assertIsNone(result)
        self.assertEqual(first_fetch.call_count, 1)
        self.assertEqual(retry_fetch.call_count, 1)
        reconnect.assert_called_once_with()
        playwright_fallback.assert_called_once()
        urllib_fallback.assert_called_once()

    def test_quarantined_room_advances_but_transient_failure_retries(self):
        venues = [
            {
                "slug": "ccg-poker-burr-ridge",
                "name": "CCG Poker Burr Ridge",
                "discovered_from": "https://www.pokeratlas.com/poker-rooms/illinois",
            },
            {
                "slug": "next-room",
                "name": "Next Room",
                "discovered_from": "https://www.pokeratlas.com/poker-rooms/illinois",
            },
        ]
        mismatch = daemon.RoomIdentityQuarantine(
            "ccg-poker-burr-ridge",
            "CCG Poker Burr Ridge",
            "final_room_path_mismatch",
            (
                "https://www.pokeratlas.com/poker-room/"
                "ccg-poker-west-chicago/cash-games"
            ),
        )

        with TemporaryDirectory() as tmp:
            base = Path(tmp)
            manager = _Manager([mismatch, None])
            with self._cycle_context(base):
                with mock.patch.object(daemon, "load_pa_venues", return_value=venues):
                    with mock.patch.object(daemon, "sb_delete") as delete:
                        result = daemon.run_scrape_cycle(manager)

            state = json.loads(
                (base / "data" / "pokeratlas-sweep-state.json").read_text()
            )
            quarantine = json.loads(
                (
                    base / "data" / "pokeratlas-room-identity-quarantine.json"
                ).read_text()
            )

        self.assertEqual(result["run_status"], daemon.RUN_FAILED)
        self.assertFalse(result["healthy_progress"])
        self.assertEqual(state["cursor"], 1)
        self.assertEqual(
            quarantine["rooms"]["ccg-poker-burr-ridge"]["reason"],
            "final_room_path_mismatch",
        )
        self.assertEqual(
            quarantine["rooms"]["ccg-poker-burr-ridge"]["map_fingerprint"],
            daemon._venue_map_fingerprint(venues),
        )
        self.assertNotIn("next-room", quarantine["rooms"])
        delete.assert_not_called()

    def test_fresh_map_bound_tombstone_is_a_healthy_audited_exclusion(self):
        venues = [
            {
                "slug": "ccg-poker-burr-ridge",
                "name": "CCG Poker Burr Ridge",
                "discovered_from": "https://www.pokeratlas.com/poker-rooms/illinois",
            },
            {
                "slug": "next-room",
                "name": "Next Room",
                "discovered_from": "https://www.pokeratlas.com/poker-rooms/illinois",
            },
        ]
        mismatch = daemon.RoomIdentityQuarantine(
            "ccg-poker-burr-ridge",
            "CCG Poker Burr Ridge",
            "final_room_path_mismatch",
            (
                "https://www.pokeratlas.com/poker-room/"
                "ccg-poker-west-chicago/cash-games"
            ),
        )
        with TemporaryDirectory() as tmp:
            base = Path(tmp)
            quarantine_path = (
                base / "data" / "pokeratlas-room-identity-quarantine.json"
            )
            self.assertTrue(daemon._record_room_identity_quarantine(
                quarantine_path,
                mismatch,
                (
                    "https://www.pokeratlas.com/poker-room/"
                    "ccg-poker-burr-ridge/cash-games"
                ),
                "00000000-0000-0000-0000-000000000123",
                daemon._venue_map_fingerprint(venues),
            ))
            manager = _Manager([daemon.NO_CASH_PAGE])
            with self._cycle_context(base):
                with mock.patch.object(daemon, "load_pa_venues", return_value=venues):
                    with mock.patch.object(daemon, "sb_delete", return_value=True):
                        with mock.patch.object(daemon, "sb_has_rows", return_value=False):
                            result = daemon.run_scrape_cycle(manager)

        self.assertEqual(result["run_status"], daemon.RUN_VALID_EMPTY)
        self.assertTrue(result["healthy_progress"])
        self.assertEqual(len(manager.fetch_urls), 1)
        self.assertTrue(manager.fetch_urls[0].endswith("/next-room/cash-games"))

    def test_a_quarantined_listed_room_is_counted_in_every_cycle_record(self):
        # 2026-12-02..05: two listed rooms sat in the quarantine for three
        # days while every cycle record said success and nothing else.
        venues = [
            {
                "slug": "ccg-poker-burr-ridge",
                "name": "Chicago Charitable Games",
                "discovered_from": "https://www.pokeratlas.com/poker-rooms/illinois",
            },
            {
                "slug": "next-room",
                "name": "Next Room",
                "discovered_from": "https://www.pokeratlas.com/poker-rooms/illinois",
            },
        ]
        mismatch = daemon.RoomIdentityQuarantine(
            "ccg-poker-burr-ridge",
            "Chicago Charitable Games",
            "final_room_path_mismatch",
            "https://www.pokeratlas.com/poker-room/ccg-poker-willowbrook/cash-games",
        )

        def cycle(base, pages):
            manager = _Manager(pages)
            with self._cycle_context(base):
                with mock.patch.object(daemon, "load_pa_venues", return_value=venues):
                    with mock.patch.object(daemon, "sb_delete", return_value=True):
                        with mock.patch.object(daemon, "sb_has_rows", return_value=False):
                            result = daemon.run_scrape_cycle(manager)
                metric = daemon.write_scraper_metric.call_args.args[1]
                heartbeat = daemon.write_heartbeat.call_args.args[1]
            evidence = json.loads(
                sorted((base / "data" / "scrape-evidence").glob("*.json"))[-1].read_text()
            )
            return manager, result, metric, heartbeat, evidence

        with TemporaryDirectory() as tmp:
            base = Path(tmp)
            # The cycle that meets the redirect is not a success (nothing else
            # was saved here, so it is failed), and it says why.
            _, _, metric, heartbeat, evidence = cycle(base, [mismatch, daemon.NO_CASH_PAGE])
            self.assertEqual(metric["run_status"], daemon.RUN_FAILED)
            for record in (metric, heartbeat, evidence):
                self.assertIn(
                    "listed_slugs_in_identity_quarantine:1",
                    record["status_reason"].split(";"),
                )
            self.assertEqual(evidence["identity_quarantine_slugs"], ["ccg-poker-burr-ridge"])
            self.assertEqual(heartbeat["identity_quarantine_slugs"], ["ccg-poker-burr-ridge"])

        with TemporaryDirectory() as tmp:
            base = Path(tmp)
            self.assertTrue(daemon._record_room_identity_quarantine(
                base / "data" / "pokeratlas-room-identity-quarantine.json",
                mismatch,
                "https://www.pokeratlas.com/poker-room/ccg-poker-burr-ridge/cash-games",
                "00000000-0000-0000-0000-000000000123",
                daemon._venue_map_fingerprint(venues),
            ))
            # Every later cycle skips the room and stays healthy, and still says so.
            manager, result, metric, heartbeat, evidence = cycle(base, [daemon.NO_CASH_PAGE])
            self.assertTrue(result["healthy_progress"])
            self.assertEqual(metric["run_status"], daemon.RUN_VALID_EMPTY)
            self.assertEqual(len(manager.fetch_urls), 1)
            for record in (metric, heartbeat, evidence):
                self.assertIn(
                    "listed_slugs_in_identity_quarantine:1",
                    record["status_reason"].split(";"),
                )
            self.assertEqual(heartbeat["identity_quarantine_slugs"], ["ccg-poker-burr-ridge"])

            # Once the directory carries the room's new slug the map changes,
            # the old entry binds nothing and the cycle record is clean again.
            venues[0] = {**venues[0], "slug": "ccg-poker-willowbrook"}
            manager, result, metric, heartbeat, evidence = cycle(
                base, [daemon.NO_CASH_PAGE, daemon.NO_CASH_PAGE],
            )
            self.assertTrue(result["healthy_progress"])
            self.assertTrue(manager.fetch_urls[0].endswith("/ccg-poker-willowbrook/cash-games"))
            for record in (metric, heartbeat, evidence):
                self.assertNotIn("identity_quarantine", record["status_reason"])
            self.assertEqual(heartbeat["identity_quarantine_slugs"], [])

    def test_proven_quarantine_tombstone_survives_unrelated_directory_change(self):
        venues = [
            {
                "slug": "ccg-poker-burr-ridge",
                "name": "Chicago Charitable Games",
                "discovered_from": "https://www.pokeratlas.com/poker-rooms/illinois",
            },
            {
                "slug": "next-room",
                "name": "Next Room",
                "discovered_from": "https://www.pokeratlas.com/poker-rooms/illinois",
            },
        ]
        mismatch = daemon.RoomIdentityQuarantine(
            "ccg-poker-burr-ridge",
            "Chicago Charitable Games",
            "final_room_path_mismatch",
            "https://www.pokeratlas.com/poker-room/ccg-poker-willowbrook/cash-games",
        )
        with TemporaryDirectory() as tmp:
            base = Path(tmp)
            qfile = base / "data" / "pokeratlas-room-identity-quarantine.json"
            self.assertTrue(daemon._record_room_identity_quarantine(
                qfile,
                mismatch,
                "https://www.pokeratlas.com/poker-room/ccg-poker-burr-ridge/cash-games",
                "00000000-0000-0000-0000-000000000123",
                daemon._venue_map_fingerprint(venues),
            ))
            # Unrelated directory addition changes map_fingerprint, but ccg-poker-burr-ridge
            # itself still carries the same expected_slug + expected_name so its tombstone holds.
            edited_venues = [
                venues[0],
                venues[1],
                {"slug": "brand-new-room", "name": "Brand New Room"},
            ]
            self.assertNotEqual(
                daemon._venue_map_fingerprint(venues),
                daemon._venue_map_fingerprint(edited_venues),
            )
            proven = daemon._load_proven_room_identity_tombstones(
                qfile, edited_venues, daemon._venue_map_fingerprint(edited_venues),
            )
            self.assertIn("ccg-poker-burr-ridge", proven)

            # Changing the quarantined room's own expected name invalidates its tombstone.
            renamed = [{**venues[0], "name": "Different Operator Name"}, venues[1]]
            proven_after_rename = daemon._load_proven_room_identity_tombstones(
                qfile, renamed, daemon._venue_map_fingerprint(renamed),
            )
            self.assertNotIn("ccg-poker-burr-ridge", proven_after_rename)

    def test_scrapling_logger_has_no_duplicate_stream_handlers(self):
        scrapling_log = daemon.logging.getLogger("scrapling")
        daemon._configure_scrapling_logger()
        stream_handlers = [
            h for h in scrapling_log.handlers
            if type(h) is daemon.logging.StreamHandler
        ]
        self.assertEqual(stream_handlers, [])
        self.assertTrue(scrapling_log.propagate)

    # ── Full-sweep coverage on the cycle record ─────────────────────────────
    _GAME_PAGE = (
        '<html><body><li class="cash-games-list-item cds-item">'
        '<div class="uber-row title"><ul class="inline-list">'
        '<li class="inline-list-item">1/3 No Limit Holdem</li></ul></div>'
        '</li></body></html>'
    )

    def _coverage_cycle(self, base, venues, pages, manager=None):
        manager = manager or _Manager(pages)
        with self._cycle_context(base):
            with mock.patch.object(daemon, "load_pa_venues", return_value=venues):
                with mock.patch.object(daemon, "sb_delete", return_value=True):
                    with mock.patch.object(daemon, "sb_has_rows", return_value=False):
                        result = daemon.run_scrape_cycle(manager)
            metric = daemon.write_scraper_metric.call_args.args[1]
            heartbeat = daemon.write_heartbeat.call_args.args[1]
        evidence = json.loads(
            sorted((base / "data" / "scrape-evidence").glob("*.json"))[-1].read_text()
        )
        state = json.loads((base / "data" / "pokeratlas-sweep-state.json").read_text())
        return result, metric, heartbeat, evidence, state

    def test_repeating_the_first_batch_keeps_writing_while_the_full_sweep_goes_overdue(self):
        # The rule: a cycle that saved rows says nothing about the roster.
        # Here every cycle reads room one, saves its rows and reports success,
        # and never gets further: the slice budget ends the cycle after one
        # fetch, and a label that changes every cycle (as a flapping roster
        # read would) makes each cycle start a new sweep at room one.
        from datetime import datetime as real_datetime, timedelta, timezone as tz

        class Clock(real_datetime):
            current = real_datetime(2026, 12, 6, 0, 0, tzinfo=tz.utc)

            @classmethod
            def now(cls, tz=None):
                return cls.current

        def roster(cycle_number):
            return [
                {"slug": "room-one", "name": "Room One", "venue_id": 1},
                {"slug": "room-two", "name": "Room Two", "venue_id": 2},
                {"slug": "room-three", "name": f"Room Three {cycle_number % 2}", "venue_id": 3},
            ]

        class OneFetchPerSlice(_Manager):
            def fetch_with_fallback(self, url, expected_slug=None, expected_name=None):
                Clock.current += timedelta(minutes=daemon.SWEEP_SLICE_BUDGET_MINUTES + 1)
                return super().fetch_with_fallback(url, expected_slug, expected_name)

        records = []
        with TemporaryDirectory() as tmp:
            base = Path(tmp)
            with mock.patch.object(daemon, "datetime", Clock):
                for cycle_number in range(8):
                    manager = OneFetchPerSlice([self._GAME_PAGE])
                    result, metric, heartbeat, evidence, state = self._coverage_cycle(
                        base, roster(cycle_number), None, manager=manager,
                    )
                    records.append((result, metric, heartbeat, evidence, state, manager))
                    Clock.current += timedelta(minutes=50)

        for result, metric, heartbeat, evidence, state, manager in records:
            # Every cycle: one room fetched, its row saved, a healthy success.
            self.assertEqual(len(manager.fetch_urls), 1)
            self.assertTrue(manager.fetch_urls[0].endswith("/room-one/cash-games"))
            self.assertEqual(result["records_saved"], 1)
            self.assertEqual(metric["run_status"], daemon.RUN_SUCCESS)
            self.assertTrue(result["healthy_progress"])
            self.assertEqual(state["cursor"], 1)
            self.assertIsNone(heartbeat["full_sweep"]["last_completed_at"])
            self.assertEqual(heartbeat["full_sweep"]["in_flight"]["slugs_answered"], 1)
            self.assertEqual(heartbeat["full_sweep"]["in_flight"]["of_listed_slugs"], 3)
        statuses = [record[2]["full_sweep"]["status"] for record in records]
        self.assertEqual(statuses[0], "awaiting_first_full_sweep")
        self.assertEqual(statuses[5], "awaiting_first_full_sweep")   # 5.2 h
        self.assertEqual(statuses[6], "overdue")                     # 6.2 h
        self.assertEqual(statuses[7], "overdue")
        for record in records[7][1:4]:
            self.assertIn("full_sweep_overdue_hours:7", record["status_reason"].split(";"))
            self.assertEqual(record["status_reason"].split(";")[0], "all_attempted_rows_persisted")
        self.assertNotIn("full_sweep_overdue", records[5][1]["status_reason"])
        self.assertEqual(records[7][3]["full_sweep"]["measured_from"], "tracking_since")
        self.assertEqual(
            records[7][4]["coverage"]["tracking_since"], "2026-12-06T00:00:00+00:00",
        )

    def test_a_completed_sweep_states_the_rooms_it_checked_and_the_rooms_it_could_not(self):
        venues = [
            # One room, two slugs: the alias redirects, the room is still read.
            {"slug": "alpha-room", "name": "Alpha Room", "venue_id": 1},
            {"slug": "alpha-room-anytown", "name": "Alpha Room", "venue_id": 1},
            {"slug": "bravo-room", "name": "Bravo Room", "venue_id": 2},
            {"slug": "charlie-room", "name": "Charlie Room", "venue_id": 3},
        ]
        def redirect(slug, name, to):
            return daemon.RoomIdentityQuarantine(
                slug, name, "final_room_path_mismatch",
                f"https://www.pokeratlas.com/poker-room/{to}/cash-games",
            )
        refused = [{"slug": "9608", "venue_id": 4, "reason": "not_a_room_slug"}]
        with TemporaryDirectory() as tmp:
            base = Path(tmp)
            pages = [
                self._GAME_PAGE, redirect("alpha-room-anytown", "Alpha Room", "alpha-room"),
                daemon.NO_CASH_PAGE, redirect("charlie-room", "Charlie Room", "delta-room"),
            ]
            manager = _Manager(pages)
            with self._cycle_context(base):
                with mock.patch.dict(daemon.ROSTER_EXCLUSIONS, {"refused": refused}):
                    with mock.patch.object(daemon, "load_pa_venues", return_value=venues):
                        with mock.patch.object(daemon, "sb_delete", return_value=True):
                            with mock.patch.object(daemon, "sb_has_rows", return_value=False):
                                daemon.run_scrape_cycle(manager)
                                first = daemon.write_heartbeat.call_args.args[1]
                                # The next sweep skips both tombstones and
                                # the cached no-page room, and still ends
                                # with the same two rooms unread.
                                manager.fetch_results = [self._GAME_PAGE]
                                daemon.run_scrape_cycle(manager)
                                second = daemon.write_heartbeat.call_args.args[1]
            state = json.loads((base / "data" / "pokeratlas-sweep-state.json").read_text())

        for heartbeat in (first, second):
            sweep = heartbeat["full_sweep"]
            self.assertEqual(sweep["status"], "current")
            self.assertIsNotNone(sweep["last_completed_at"])
            self.assertEqual(sweep["listed_slugs"], 5)
            self.assertEqual(sweep["listed_rooms"], 4)
            self.assertEqual(sweep["rooms_checked"], 2)
            self.assertEqual(sweep["rooms_unresolved"], 2)
            self.assertEqual(sweep["rooms_unresolved_by_cause"], {"quarantined": 1, "refused": 1})
            self.assertEqual(heartbeat["listed_rooms"], 4)
            self.assertEqual(heartbeat["listed_rooms_unresolved"], 2)
            self.assertEqual(
                heartbeat["listed_rooms_unresolved_by_cause"], {"quarantined": 1, "refused": 1},
            )
            self.assertEqual(heartbeat["listed_slugs_refused"], refused)
            self.assertEqual(
                heartbeat["status_reason"].split(";")[-3:],
                [
                    "listed_slugs_in_identity_quarantine:2",
                    "listed_slugs_refused:1",
                    "listed_rooms_unresolved:2",
                ],
            )
        self.assertEqual(
            first["full_sweep"]["slugs_by_outcome"],
            {"no_cash_page": 1, "quarantined": 2, "read": 1},
        )
        self.assertNotEqual(
            first["full_sweep"]["sweep_batch_id"], second["full_sweep"]["sweep_batch_id"],
        )
        self.assertEqual(state["coverage"]["in_flight"]["outcomes"], {})

    def test_a_room_that_holds_the_cursor_is_named_and_counted_as_erroring(self):
        venues = [
            {"slug": "alpha-room", "name": "Alpha Room", "venue_id": 1},
            {"slug": "bravo-room", "name": "Bravo Room", "venue_id": 2},
            {"slug": "charlie-room", "name": "Charlie Room", "venue_id": 3},
        ]
        with TemporaryDirectory() as tmp:
            base = Path(tmp)
            _, _, first, _, _ = self._coverage_cycle(base, venues, [self._GAME_PAGE, None])
            _, _, second, _, state = self._coverage_cycle(base, venues, [None])
            _, _, third, _, _ = self._coverage_cycle(
                base, venues, [daemon.NO_CASH_PAGE, daemon.NO_CASH_PAGE],
            )
        self.assertEqual(first["full_sweep"]["in_flight"]["pinned"]["slug"], "bravo-room")
        self.assertEqual(first["full_sweep"]["in_flight"]["pinned"]["cycles"], 1)
        self.assertEqual(second["full_sweep"]["in_flight"]["pinned"]["cycles"], 2)
        self.assertEqual(state["cursor"], 1)
        for heartbeat in (first, second):
            self.assertEqual(heartbeat["listed_rooms_unresolved"], 1)
            self.assertEqual(heartbeat["listed_rooms_unresolved_by_cause"], {"erroring": 1})
            self.assertIn("listed_rooms_unresolved:1", heartbeat["status_reason"].split(";"))
        self.assertIsNone(third["full_sweep"]["in_flight"]["pinned"])
        self.assertEqual(third["listed_rooms_unresolved"], 0)
        self.assertEqual(third["full_sweep"]["rooms_checked"], 3)

    def test_the_memory_of_the_last_full_sweep_survives_a_new_roster(self):
        from datetime import datetime as real_datetime, timezone as tz
        now = real_datetime(2026, 12, 6, 12, 0, tzinfo=tz.utc)
        kept = daemon._load_sweep_coverage({
            "map_fingerprint": "some-earlier-roster",
            "coverage": {
                "tracking_since": "2026-12-05T00:00:00+00:00",
                "last_completed_sweep": {
                    "completed_at": "2026-12-06T03:00:00+00:00", "rooms_checked": 500,
                    "rooms_unresolved": 8, "listed_rooms": 508,
                },
                "in_flight": {"sweep_batch_id": "b", "outcomes": {"alpha-room": "read"}},
                "pinned": {"slug": "bravo-room", "since": "2026-12-06T11:00:00+00:00", "cycles": 3},
            },
        }, now)
        report = daemon.full_sweep_report(kept, now)
        self.assertEqual(
            (report["status"], report["hours_since_last_full_sweep"], report["rooms_checked"],
             report["rooms_unresolved"], report["measured_from"]),
            ("overdue", 9.0, 500, 8, "last_completed_sweep"),
        )
        # A checkpoint written before this record existed, or a damaged one,
        # starts the clock now instead of claiming a sweep that was not seen.
        for legacy in ({}, {"coverage": "x"}, {"coverage": {"last_completed_sweep": {"completed_at": "never"}}}):
            fresh = daemon.full_sweep_report(daemon._load_sweep_coverage(legacy, now), now)
            self.assertEqual(
                (fresh["status"], fresh["last_completed_at"], fresh["hours_since_last_full_sweep"]),
                ("awaiting_first_full_sweep", None, 0.0),
            )

    def test_roster_exclusions_are_cause_count_pairs_and_empty_when_there_are_none(self):
        self.assertEqual(daemon.roster_exclusion_reason(set(), 0), "")
        self.assertEqual(
            daemon.roster_exclusion_reason({"a", "b"}, 0),
            "listed_slugs_in_identity_quarantine:2",
        )
        self.assertEqual(
            daemon.roster_exclusion_reason(["a", "a"], 3),
            "listed_slugs_in_identity_quarantine:1;listed_slugs_refused:3",
        )
        self.assertEqual(
            daemon.roster_exclusion_reason((), [{"slug": "9608"}]),
            "listed_slugs_refused:1",
        )

    def test_unwritable_identity_quarantine_keeps_cursor_for_retry(self):
        mismatch = daemon.RoomIdentityQuarantine(
            "test-room",
            "Test Room",
            "canonical_room_path_mismatch",
            "https://www.pokeratlas.com/poker-room/other-room/cash-games",
        )
        with TemporaryDirectory() as tmp:
            base = Path(tmp)
            manager = _Manager([mismatch])
            with self._cycle_context(base):
                with mock.patch.object(
                    daemon, "_record_room_identity_quarantine", return_value=False,
                ):
                    with mock.patch.object(daemon, "sb_delete") as delete:
                        result = daemon.run_scrape_cycle(manager)

            state = json.loads(
                (base / "data" / "pokeratlas-sweep-state.json").read_text()
            )

        self.assertEqual(result["run_status"], daemon.RUN_FAILED)
        self.assertEqual(state["cursor"], 0)
        delete.assert_not_called()

    def test_checkpoint_failure_aborts_before_browser_or_database_work(self):
        with TemporaryDirectory() as tmp:
            base = Path(tmp)
            manager = _Manager([daemon.NO_CASH_PAGE])
            with self._cycle_context(base):
                with mock.patch.object(daemon, "_atomic_json_write", return_value=False):
                    with mock.patch.object(daemon, "sb_delete") as delete:
                        result = daemon.run_scrape_cycle(manager)

            self.assertFalse(result["healthy_progress"])
            self.assertEqual(manager.ensure_calls, 0)
            delete.assert_not_called()

    def test_map_change_resets_cursor_and_does_not_cleanup_abandoned_sweep(self):
        with TemporaryDirectory() as tmp:
            base = Path(tmp)
            old, state_path = self._write_sweep_state(
                base,
                map_fingerprint="outdated-map",
                cursor=0,
                phase="cleanup",
            )
            manager = _Manager([None])
            with self._cycle_context(base):
                with mock.patch.object(daemon, "sb_delete") as delete:
                    result = daemon.run_scrape_cycle(manager)

            state = json.loads(state_path.read_text(encoding="utf-8"))
            self.assertEqual(result["run_status"], daemon.RUN_FAILED)
            self.assertEqual(state["cursor"], 0)
            self.assertEqual(state["phase"], "scan")
            self.assertNotEqual(state["sweep_batch_id"], old["sweep_batch_id"])
            delete.assert_not_called()

    def test_completed_explicit_empty_sweep_deletes_and_verifies_legacy_rows(self):
        with TemporaryDirectory() as tmp:
            base = Path(tmp)
            manager = _Manager([daemon.NO_CASH_PAGE])
            queries = []
            with self._cycle_context(base):
                with mock.patch.object(
                    daemon, "sb_delete", side_effect=lambda table, query: queries.append(query) or True
                ):
                    with mock.patch.object(daemon, "sb_has_rows", return_value=False):
                        result = daemon.run_scrape_cycle(manager)

            self.assertEqual(result["run_status"], daemon.RUN_VALID_EMPTY)
            self.assertTrue(result["healthy_progress"])
            self.assertIn("scrape_batch_id.is.null", queries[0])

    def test_source_explicit_no_info_page_advances_without_live_zero(self):
        explicit_empty = """
          <h2>Cash Games Offered</h2>
          <p>Currently we don't have any cash game information for Test Room.</p>
        """
        with TemporaryDirectory() as tmp:
            base = Path(tmp)
            manager = _Manager([explicit_empty])
            with self._cycle_context(base):
                with mock.patch.object(daemon, "sb_delete", return_value=True):
                    with mock.patch.object(daemon, "sb_has_rows", return_value=False):
                        result = daemon.run_scrape_cycle(manager)

            cache = json.loads(
                (base / "data" / "pokeratlas-nocash-venues.json").read_text()
            )
            self.assertEqual(result["run_status"], daemon.RUN_VALID_EMPTY)
            self.assertTrue(result["healthy_progress"])
            self.assertIn("test-room", cache)

    def test_cleanup_retry_skips_browser_and_reports_maintenance(self):
        with TemporaryDirectory() as tmp:
            base = Path(tmp)
            self._write_sweep_state(base, had_persisted_rows=True)
            manager = _Manager()
            with self._cycle_context(base):
                with mock.patch.object(daemon, "sb_delete", return_value=True):
                    with mock.patch.object(daemon, "sb_has_rows", return_value=False):
                        result = daemon.run_scrape_cycle(manager)

            self.assertEqual(result["run_status"], daemon.RUN_MAINTENANCE)
            self.assertTrue(result["healthy_progress"])
            self.assertEqual(manager.ensure_calls, 0)

    def test_failed_cleanup_remains_checkpointed_for_retry(self):
        with TemporaryDirectory() as tmp:
            base = Path(tmp)
            _, state_path = self._write_sweep_state(base)
            manager = _Manager()
            with self._cycle_context(base):
                with mock.patch.object(daemon, "sb_delete", return_value=False):
                    result = daemon.run_scrape_cycle(manager)

            state = json.loads(state_path.read_text(encoding="utf-8"))
            self.assertEqual(result["run_status"], daemon.RUN_FAILED)
            self.assertEqual(state["phase"], "cleanup")
            self.assertEqual(manager.ensure_calls, 0)

    def test_next_sweep_checkpoint_failure_makes_cleanup_unhealthy(self):
        with TemporaryDirectory() as tmp:
            base = Path(tmp)
            old, state_path = self._write_sweep_state(base)
            manager = _Manager()
            with self._cycle_context(base):
                original_write = daemon._atomic_json_write

                def fail_next_sweep_state(path, payload):
                    if (
                        Path(path) == state_path
                        and payload.get("phase") == "scan"
                        and payload.get("sweep_batch_id") != old["sweep_batch_id"]
                    ):
                        return False
                    return original_write(path, payload)

                with mock.patch.object(daemon, "_atomic_json_write", side_effect=fail_next_sweep_state):
                    with mock.patch.object(daemon, "sb_delete", return_value=True):
                        with mock.patch.object(daemon, "sb_has_rows", return_value=False):
                            result = daemon.run_scrape_cycle(manager)

            self.assertEqual(result["run_status"], daemon.RUN_FAILED)
            self.assertFalse(result["healthy_progress"])
            retained = json.loads(state_path.read_text(encoding="utf-8"))
            self.assertEqual(retained["phase"], "cleanup")
            self.assertEqual(retained["sweep_batch_id"], old["sweep_batch_id"])

    def test_catalog_fully_covered_by_bravo_is_maintenance_not_valid_empty(self):
        with TemporaryDirectory() as tmp:
            base = Path(tmp)
            self._write_sweep_state(
                base,
                had_catalog_data=True,
                had_persisted_rows=False,
            )
            manager = _Manager()
            with self._cycle_context(base):
                with mock.patch.object(daemon, "sb_delete", return_value=True):
                    with mock.patch.object(daemon, "sb_has_rows", return_value=False):
                        result = daemon.run_scrape_cycle(manager)

            self.assertEqual(result["run_status"], daemon.RUN_MAINTENANCE)

    def test_metric_insert_failure_degrades_outcome_and_heartbeat(self):
        with TemporaryDirectory() as tmp:
            base = Path(tmp)
            self._write_sweep_state(base, had_persisted_rows=True)
            manager = _Manager()
            with self._cycle_context(base):
                with mock.patch.object(daemon, "sb_delete", return_value=True):
                    with mock.patch.object(daemon, "sb_has_rows", return_value=False):
                        with mock.patch.object(
                            daemon, "write_scraper_metric", return_value=False,
                        ):
                            with mock.patch.object(
                                daemon, "write_heartbeat",
                            ) as heartbeat:
                                result = daemon.run_scrape_cycle(manager)

        self.assertEqual(result["run_status"], daemon.RUN_FAILED)
        self.assertFalse(result["healthy_progress"])
        final_status, payload = heartbeat.call_args.args
        self.assertEqual(final_status, "save_failed")
        self.assertTrue(payload["metrics_insert_failed"])
        self.assertEqual(payload["run_status"], daemon.RUN_FAILED)

    def test_catalog_dedupes_whitespace_and_preserves_unknown_waitlist(self):
        payload = daemon.build_payload_from_results([{
            "venue_name": "Test Room",
            "venue_slug": "test-room",
            "scrape_timestamp": "2026-09-06T12:00:00+00:00",
            "scrape_html_hash": "abc123",
            "live_games": [
                {"game": "  1/3   No Limit Holdem  ", "buyin": "$100-$500", "runs": "Daily"},
                {"game": "1/3 No Limit Holdem", "buyin": "$100-$500", "runs": "Daily"},
            ],
            "waitlist": [],
        }], "00000000-0000-0000-0000-000000000123")

        self.assertEqual(len(payload), 1)
        self.assertEqual(payload[0]["game_name"], "1/3 No Limit Holdem")
        self.assertIsNone(payload[0]["tables_running"])
        self.assertIsNone(payload[0]["players_waiting"])

    def test_explicit_zero_waitlist_is_not_converted_to_unknown(self):
        payload = daemon.build_payload_from_results([{
            "venue_name": "Test Room",
            "venue_slug": "test-room",
            "scrape_timestamp": "2026-09-06T12:00:00+00:00",
            "scrape_html_hash": "abc123",
            "live_games": [{"game": "1/3 NLH", "buyin": "", "runs": ""}],
            "waitlist": [{"game": "1/3 NLH", "players_waiting": 0}],
        }], "00000000-0000-0000-0000-000000000123")

        self.assertEqual(payload[0]["players_waiting"], 0)

    def test_parser_only_emits_waitlist_when_source_label_is_present(self):
        html = """
        <li class="cash-games-list-item cds-item">
          <h2 class="venue-name">Test Room</h2>
          <div class="uber-row title"><ul><li> 1/3   NLH </li></ul></div>
          <span class="label">Runs:</span> Daily</li>
        </li>
        <li class="cash-games-list-item cds-item">
          <h2 class="venue-name">Other Room</h2>
          <div class="uber-row title"><ul><li>2/5 NLH</li></ul></div>
          <span class="label">Players Waiting:</span> 0</li>
        </li>
        """
        venues, _, _ = daemon.extract_games_from_region(html, "texas")
        by_name = {venue["venue_name"]: venue for venue in venues}

        self.assertEqual(by_name["Test Room"]["live_games"][0]["game"], "1/3 NLH")
        self.assertEqual(by_name["Test Room"]["waitlist"], [])
        self.assertEqual(
            by_name["Other Room"]["waitlist"],
            [{"game": "2/5 NLH", "players_waiting": 0}],
        )

    def test_process_lock_allows_only_one_writer(self):
        with TemporaryDirectory() as tmp:
            lock_path = Path(tmp) / "daemon.lock"
            with mock.patch.object(daemon, "DAEMON_LOCK_FILE", lock_path):
                first = daemon._acquire_daemon_lock()
                self.addCleanup(first.close)
                second = daemon._acquire_daemon_lock()

            self.assertIsNone(second)

    def test_history_replay_uses_same_ids_and_snapshot_time(self):
        venue = {
            "venue_name": "Test Room",
            "venue_slug": "test-room",
            "live_games": [{"game": "$1/$3 NLH", "buyin": "$100-$500"}],
            "waitlist": [],
        }
        writes = []

        def capture(table, rows, **kwargs):
            writes.append((table, rows))
            return len(rows)

        with mock.patch.object(daemon, "sb_upsert", side_effect=capture):
            self.assertTrue(daemon.save_history_snapshot(
                "00000000-0000-0000-0000-000000000123",
                [venue],
                snapshot_time="2026-09-06T12:00:00+00:00",
            ))
            self.assertTrue(daemon.save_game_history_snapshot(
                "00000000-0000-0000-0000-000000000123",
                [venue],
                snapshot_time="2026-09-06T12:00:00+00:00",
            ))
            self.assertTrue(daemon.save_history_snapshot(
                "00000000-0000-0000-0000-000000000123",
                [venue],
                snapshot_time="2026-09-06T12:00:00+00:00",
            ))
            self.assertTrue(daemon.save_game_history_snapshot(
                "00000000-0000-0000-0000-000000000123",
                [venue],
                snapshot_time="2026-09-06T12:00:00+00:00",
            ))

        first_venue, first_game, replay_venue, replay_game = [rows[0] for _, rows in writes]
        self.assertEqual(first_venue["id"], replay_venue["id"])
        self.assertEqual(first_game["id"], replay_game["id"])
        self.assertEqual(first_venue["snapshot_time"], replay_venue["snapshot_time"])
        self.assertEqual(first_game["snapshot_time"], replay_game["snapshot_time"])

    def test_commit_then_timeout_retries_without_duplicate_confirmation(self):
        stored = {}
        requests = []

        def commit_then_respond(request, timeout):
            payload = json.loads(request.data)
            requests.append(request)
            for item in payload:
                stored[item["id"]] = item
            if len(requests) == 1:
                raise TimeoutError("response lost after commit")
            return _Response(payload)

        with mock.patch.object(
            daemon.urllib.request, "urlopen", side_effect=commit_then_respond
        ):
            with mock.patch.object(daemon.time, "sleep"):
                saved = daemon.sb_upsert("venue_live_tables", [self.row])

        self.assertEqual(saved, 1)
        self.assertEqual(len(stored), 1)
        self.assertEqual(len(requests), 2)
        self.assertEqual(requests[0].data, requests[1].data)
        self.assertEqual(
            requests[0].get_header("Prefer"),
            "resolution=merge-duplicates,return=representation",
        )

    def test_unconfirmed_response_is_retried_and_returns_zero(self):
        with mock.patch.object(
            daemon.urllib.request, "urlopen", return_value=_Response([])
        ) as urlopen:
            with mock.patch.object(daemon.time, "sleep"):
                saved = daemon.sb_upsert("venue_live_tables", [self.row])

        self.assertEqual(saved, 0)
        self.assertEqual(urlopen.call_count, 3)

    def test_wrong_returned_id_is_not_counted_as_persisted(self):
        with mock.patch.object(
            daemon.urllib.request,
            "urlopen",
            return_value=_Response([{**self.row, "id": -999}]),
        ) as urlopen:
            with mock.patch.object(daemon.time, "sleep"):
                saved = daemon.sb_upsert("venue_live_tables", [self.row])

        self.assertEqual(saved, 0)
        self.assertEqual(urlopen.call_count, 3)

    def test_expected_plus_unexpected_ids_is_not_accepted(self):
        response = [{**self.row}, {**self.row, "id": -999}]
        with mock.patch.object(
            daemon.urllib.request,
            "urlopen",
            return_value=_Response(response),
        ) as urlopen:
            with mock.patch.object(daemon.time, "sleep"):
                saved = daemon.sb_upsert("venue_live_tables", [self.row])

        self.assertEqual(saved, 0)
        self.assertEqual(urlopen.call_count, 3)

    def test_permanent_schema_rejection_fails_closed_without_retry(self):
        error = urllib.error.HTTPError(
            url="https://testproject.supabase.co/rest/v1/venue_live_tables",
            code=400,
            msg="Bad Request",
            hdrs=None,
            fp=io.BytesIO(b'{"message":"observation_kind does not exist"}'),
        )
        self.addCleanup(error.close)
        with mock.patch.object(
            daemon.urllib.request, "urlopen", side_effect=error
        ) as urlopen:
            with mock.patch.object(daemon.time, "sleep"):
                saved = daemon.sb_upsert("venue_live_tables", [self.row])

        self.assertEqual(saved, 0)
        self.assertEqual(urlopen.call_count, 1)


class DirectoryDecidesCollectedRoomsTests(unittest.TestCase):
    """2026-12-01: Roundtree (closed, retired in the directory) kept fresh
    live-game rows because the collector never consulted the directory.
    2026-12-05: 49 of 520 listed slugs were never fetched because the
    collector also required each one in a checked-in crawl file."""

    def _map_slugs(self):
        data = json.loads((daemon.BASE_DIR / 'data' / 'pokeratlas-slug-map.json').read_text())
        return {str(v.get('slug') or '').strip().lower() for v in data['venues']}

    def _clean_map_slugs(self):
        # Mapped slugs the roster admits: a real label, a US room.
        return {
            slug for slug, label in daemon._slug_map_labels().items()
            if not slug.isdigit()
            and slug not in daemon.NON_US_POKERATLAS_VENUE_SLUGS
            and slug not in daemon.NON_PRODUCTION_POKERATLAS_VENUE_SLUGS
            and daemon._map_region_slug(label) not in daemon.NON_US_POKERATLAS_REGION_SLUGS
        }

    def _listed(self, slugs):
        return {slug: 5000 + i for i, slug in enumerate(sorted(slugs))}

    def _roster(self, listed, names=None):
        with mock.patch.object(daemon, "_listed_directory_pokeratlas_slugs", return_value=listed):
            with mock.patch.object(
                daemon, "_listed_directory_room_names",
                side_effect=lambda ids: None if names is None else {
                    str(i): names[str(i)] for i in ids if str(i) in names
                },
            ) as read_names:
                roster = daemon.load_pa_venues()
        return roster, read_names

    def test_a_room_the_directory_does_not_list_is_not_collected(self):
        listed = self._listed(self._clean_map_slugs() - {'roundtree-ypsilanti'})
        roster, _ = self._roster(listed, {})
        slugs = {v['slug'] for v in roster}
        self.assertNotIn('roundtree-ypsilanti', slugs)
        self.assertIn('bellagio-las-vegas', slugs)

    def test_a_failed_directory_read_collects_nothing(self):
        with mock.patch.object(daemon, "_listed_directory_pokeratlas_slugs", return_value=None):
            self.assertEqual(daemon.load_pa_venues(), [])

    def test_every_listed_slug_is_read_whether_or_not_the_slug_map_has_it(self):
        # The rule: the directory is the roster. binions-las-vegas was never in
        # the crawl; texas-card-house-dallas is in it under an activity-feed
        # caption. Both were listed and neither was fetched until 2026-12-05.
        self.assertNotIn('binions-las-vegas', self._map_slugs())
        self.assertIn('texas-card-house-dallas', self._map_slugs())
        listed = self._listed(self._clean_map_slugs())
        listed.update({'binions-las-vegas': 3408, 'texas-card-house-dallas': 1830})
        roster, read_names = self._roster(
            listed, {'3408': 'Binions', '1830': 'Texas Card House Dallas'},
        )
        by_slug = {v['slug']: v for v in roster}
        self.assertEqual(set(by_slug), set(listed))
        self.assertEqual(len(roster), len(listed))
        self.assertEqual(daemon.ROSTER_EXCLUSIONS['refused'], [])
        self.assertEqual(
            (by_slug['binions-las-vegas']['name'], by_slug['binions-las-vegas']['venue_id'],
             by_slug['binions-las-vegas']['roster_source']),
            ('Binions', 3408, 'directory'),
        )
        self.assertEqual(by_slug['texas-card-house-dallas']['name'], 'Texas Card House Dallas')
        # A room the map labels keeps PokerAtlas's own label and its place in
        # the sweep; only the two unlabelled rooms were looked up, and they
        # are read after the labelled ones.
        self.assertEqual(by_slug['bellagio-las-vegas']['roster_source'], 'slug_map_label')
        self.assertEqual(sorted(read_names.call_args.args[0]), [1830, 3408])
        self.assertEqual(
            [v['slug'] for v in roster[-2:]],
            ['binions-las-vegas', 'texas-card-house-dallas'],
        )

    def test_a_missing_or_damaged_slug_map_does_not_shrink_the_roster(self):
        listed = {f'room-{i}-anytown': 7000 + i for i in range(320)}
        names = {str(7000 + i): f'Room {i}' for i in range(320)}
        with TemporaryDirectory() as tmp:
            base = Path(tmp)
            (base / 'data').mkdir()
            with mock.patch.object(daemon, 'BASE_DIR', base):
                roster, _ = self._roster(listed, names)
                self.assertEqual({v['slug'] for v in roster}, set(listed))
                (base / 'data' / 'pokeratlas-slug-map.json').write_text('{"venues": [')
                roster, _ = self._roster(listed, names)
                self.assertEqual({v['slug'] for v in roster}, set(listed))
        self.assertTrue(all(v['roster_source'] == 'directory' for v in roster))

    def test_a_listed_slug_a_data_truth_rule_refuses_is_named_and_counted(self):
        listed = self._listed(self._clean_map_slugs())
        listed.update({'9608': 1, 'club-montmartre-paris': 2, 'caesars-windsor': 3})
        with self.assertLogs(daemon.log, level='WARNING') as logs:
            roster, _ = self._roster(listed, {})
        self.assertFalse({'9608', 'club-montmartre-paris', 'caesars-windsor'} & {v['slug'] for v in roster})
        self.assertEqual(daemon.ROSTER_EXCLUSIONS['refused'], [
            {'slug': '9608', 'venue_id': 1, 'reason': 'not_a_room_slug'},
            {'slug': 'caesars-windsor', 'venue_id': 3, 'reason': 'non_us_room'},
            {'slug': 'club-montmartre-paris', 'venue_id': 2, 'reason': 'non_us_room'},
        ])
        self.assertTrue(any('3 listed PokerAtlas slug(s) refused' in line for line in logs.output))
        self.assertEqual(
            daemon.roster_exclusion_reason((), daemon.ROSTER_EXCLUSIONS['refused']),
            'listed_slugs_refused:3',
        )

    def test_a_listed_room_the_directory_cannot_name_is_refused_not_invented(self):
        listed = self._listed(self._clean_map_slugs())
        listed['a-room-with-no-name'] = 42
        roster, _ = self._roster(listed, {})
        self.assertNotIn('a-room-with-no-name', {v['slug'] for v in roster})
        self.assertEqual(daemon.ROSTER_EXCLUSIONS['refused'], [
            {'slug': 'a-room-with-no-name', 'venue_id': 42, 'reason': 'no_directory_name'},
        ])
        # A failed name read collects nothing, like a failed directory read.
        roster, _ = self._roster(listed, None)
        self.assertEqual(roster, [])

    def test_the_two_rooms_quarantined_on_2026_12_02_are_mapped_under_their_current_slugs(self):
        # PokerAtlas redirected both old slugs; pages fetched 2026-12-05.
        slugs = self._map_slugs()
        self.assertTrue({'ccg-poker-willowbrook', 'windy-city-poker-country-club-hills'} <= slugs)
        self.assertFalse({'ccg-poker-burr-ridge', 'windy-city-poker-mokena'} & slugs)

    def _respond(self, pages):
        calls = iter(pages)
        def opener(req, timeout=None):
            page = next(calls)
            if isinstance(page, Exception):
                raise page
            return _Response(page)
        return opener

    def test_the_directory_read_pages_and_refuses_truncation(self):
        full = [{'venue_id': i, 'slug': f'room-{i}'} for i in range(1000)]
        rest = [{'venue_id': i, 'slug': f'room-{i}'} for i in range(1000, 1200)]
        with mock.patch.object(daemon.urllib.request, 'urlopen', side_effect=self._respond([full, rest])):
            rooms = daemon._listed_directory_pokeratlas_slugs()
        self.assertEqual(len(rooms), 1200)
        self.assertEqual(rooms['room-1199'], 1199)
        with mock.patch.object(daemon.urllib.request, 'urlopen', side_effect=self._respond([[{'slug': 'only-one'}]])):
            self.assertIsNone(daemon._listed_directory_pokeratlas_slugs())
        with mock.patch.object(daemon.urllib.request, 'urlopen', side_effect=self._respond([urllib.error.URLError('down')])):
            self.assertIsNone(daemon._listed_directory_pokeratlas_slugs())
        with mock.patch.object(daemon.urllib.request, 'urlopen', side_effect=self._respond([{'not': 'rows'}])):
            self.assertIsNone(daemon._listed_directory_pokeratlas_slugs())
        # 299 rooms is a truncated read however complete the slug map is.
        short = [{'venue_id': i, 'slug': f'room-{i}'} for i in range(299)]
        with mock.patch.object(daemon.urllib.request, 'urlopen', side_effect=self._respond([short])):
            self.assertIsNone(daemon._listed_directory_pokeratlas_slugs())

    def test_the_room_names_are_read_from_the_directory_by_venue_id(self):
        seen = []
        def opener(req, timeout=None):
            seen.append(req.full_url)
            return _Response([{'id': 3408, 'name': 'Binions'}, {'id': 1830, 'name': ' Texas  Card House Dallas '}])
        with mock.patch.object(daemon.urllib.request, 'urlopen', side_effect=opener):
            names = daemon._listed_directory_room_names([3408, 1830, None])
        self.assertEqual(names, {'3408': 'Binions', '1830': 'Texas Card House Dallas'})
        self.assertIn('/rest/v1/poker_venues?select=id,name&id=in.(1830,3408)', seen[0])
        with mock.patch.object(daemon.urllib.request, 'urlopen', side_effect=urllib.error.URLError('down')):
            self.assertIsNone(daemon._listed_directory_room_names([3408]))
        self.assertIsNone(daemon._listed_directory_room_names(['3408); drop']))

    def test_a_room_named_by_the_directory_is_recognised_by_its_pokeratlas_slug(self):
        def identity(slug, name, title):
            url = f'https://www.pokeratlas.com/poker-room/{slug}/cash-games'
            page = f'<html><head><title>{title}</title></head><body></body></html>'
            return daemon._pokeratlas_room_response_identity(url, slug, name, page, url)
        # The directory's name is not PokerAtlas's wording; the slug is.
        self.assertEqual(
            identity('lebanon-poker-room', 'Revo Casino Lebanon', 'Lebanon Poker Room Cash Games | PokerAtlas'),
            (True, 'matched'),
        )
        # An apostrophe PokerAtlas prints and neither the slug nor we do.
        self.assertEqual(
            identity('binions-las-vegas', 'Binions', "Binion&#39;s Las Vegas Poker Room | PokerAtlas"),
            (True, 'matched'),
        )
        # Another room's page under the requested path is still refused.
        self.assertEqual(
            identity('binions-las-vegas', 'Binions', 'ARIA Poker Room Las Vegas | PokerAtlas'),
            (False, 'page_room_identity_mismatch'),
        )
        self.assertEqual(
            identity('lebanon-poker-room', 'Revo Casino Lebanon', 'Just a moment...'),
            (False, 'page_room_identity_mismatch'),
        )

    def test_a_page_whose_canonical_link_names_the_requested_room_is_that_room(self):
        # Fetched 2026-12-05: PokerAtlas shortens this room in both places.
        slug = 'offsuit-poker-lounge-houston'
        url = f'https://www.pokeratlas.com/poker-room/{slug}/cash-games'
        def page(canonical):
            return (
                '<html><head><title>Offsuit Houston, TX Cash Game Information - PokerAtlas</title>'
                + (f'<link rel="canonical" href="{canonical}">' if canonical else '')
                + '</head><body><h1>Offsuit Poker Lounge</h1></body></html>'
            )
        check = lambda canonical: daemon._pokeratlas_room_response_identity(
            url, slug, 'OffSuit Cigar and Poker Lounge', page(canonical), url,
        )
        self.assertEqual(check(url), (True, 'canonical_room_path_matched'))
        # Without the canonical link the wording alone does not carry it, and
        # the failure stays retryable rather than becoming a quarantine.
        self.assertEqual(check(None), (False, 'page_room_identity_mismatch'))
        # A canonical link naming another room is still the source-owned refusal.
        self.assertEqual(
            check('https://www.pokeratlas.com/poker-room/prime-social-houston/cash-games'),
            (False, 'canonical_room_path_mismatch'),
        )
        # The room's profile path is not a statement about this page.
        self.assertEqual(
            check(f'https://www.pokeratlas.com/poker-room/{slug}'),
            (False, 'page_room_identity_mismatch'),
        )

    def test_the_collector_no_longer_reads_a_checked_in_catalog(self):
        source = DAEMON_PATH.read_text()
        self.assertNotIn("BASE_DIR / 'data' / 'all-venues.json'", source)
        self.assertIn("LISTED_ROOM_SLUG_VIEW = 'pnm_listed_room_pokeratlas_slugs'", source)


class WriterLockHandoverTests(unittest.TestCase):
    """2026-12-01: every restart left a five-minute gap because the newcomer
    exited at once while the outgoing collector still held the lock."""

    def _lock_path(self, tmp):
        return Path(tmp) / "pokeratlas-logs" / "daemon.lock"

    def test_the_newcomer_waits_for_an_outgoing_writer(self):
        import fcntl
        with TemporaryDirectory() as tmp, mock.patch.object(daemon, "DAEMON_LOCK_FILE", self._lock_path(tmp)):
            self._lock_path(tmp).parent.mkdir(parents=True)
            holder = open(self._lock_path(tmp), "a+")
            fcntl.flock(holder.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
            waits = []
            def sleep(seconds):
                waits.append(seconds)
                if len(waits) == 3:      # the outgoing writer finishes its stop
                    holder.close()
            handle = daemon._acquire_daemon_lock(handover_seconds=60, sleep=sleep)
            self.assertIsNotNone(handle)
            self.assertEqual(len(waits), 3)
            handle.close()

    def test_a_writer_that_never_lets_go_is_still_refused(self):
        import fcntl
        with TemporaryDirectory() as tmp, mock.patch.object(daemon, "DAEMON_LOCK_FILE", self._lock_path(tmp)):
            self._lock_path(tmp).parent.mkdir(parents=True)
            holder = open(self._lock_path(tmp), "a+")
            fcntl.flock(holder.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
            now = [0.0]
            def sleep(seconds):
                now[0] += seconds
            try:
                self.assertIsNone(daemon._acquire_daemon_lock(handover_seconds=10, sleep=sleep, clock=lambda: now[0]))
                self.assertGreaterEqual(now[0], 10)
            finally:
                holder.close()


class BrowserOperationDeadlineTests(unittest.TestCase):
    """The complete browser operation is bounded, and a retired timer is inert."""

    def test_a_finished_or_failed_fetch_cannot_be_killed_by_its_old_timer(self):
        for failure in (None, RuntimeError('fetch failed')):
            with self.subTest(failure=failure):
                callbacks = []

                class Timer:
                    def __init__(self, seconds, callback, args=()):
                        callbacks.append(lambda: callback(*args))
                        self.daemon = False

                    def start(self):
                        pass

                    def cancel(self):
                        # Timer.cancel cannot recall a callback already dispatched.
                        pass

                manager = daemon.PokerAtlasSessionManager()
                with mock.patch.object(daemon.threading, 'Timer', Timer), mock.patch.object(
                    daemon, '_hard_kill_on_hang'
                ) as kill, mock.patch.object(
                    manager, '_fetch_page_unguarded', return_value='complete', side_effect=failure
                ):
                    if failure:
                        with self.assertRaises(RuntimeError):
                            manager.fetch_page('https://example.test/room')
                    else:
                        self.assertEqual(manager.fetch_page('https://example.test/room'), 'complete')
                    self.assertEqual(len(callbacks), 1)
                    callbacks[0]()
                    kill.assert_not_called()

    def test_a_real_stall_is_bounded_on_every_fetch_and_session_lifecycle_path(self):
        # Isolated children exercise actual timers while the fake browser/read
        # blocks. No request, browser, credential or production writer is used.
        for phase, reason in (
            ('primary', 'fetch_timeout'),
            ('playwright_fallback', 'fetch_timeout'),
            ('urllib_fallback', 'fetch_timeout'),
            ('connect_cleanup', 'connect_timeout'),
            ('disconnect', 'disconnect_timeout'),
        ):
            with self.subTest(phase=phase):
                script = f'''
import os, sys, time, types
sys.path.insert(0, {str(SCRIPTS_DIR)!r})
from test_pokeratlas_persistence import daemon
daemon.FETCH_TIMEOUT_SECONDS = 0.05
daemon.CONNECT_TIMEOUT_SECONDS = 0.05
daemon._hard_kill_on_hang = lambda message, reason: os._exit(73 if reason == {reason!r} else 74)
def block(*args, **kwargs):
    time.sleep(30)
fetchers = types.ModuleType('scrapling.fetchers')
fetchers.PlayWrightFetcher = lambda **kwargs: types.SimpleNamespace(fetch=block)
fetchers.StealthySession = lambda **kwargs: types.SimpleNamespace(start=block)
sys.modules['scrapling.fetchers'] = fetchers
daemon._browser_heal = None
daemon._network_available = lambda: True
daemon._kill_zombie_browsers = lambda: None
manager = daemon.PokerAtlasSessionManager()
phase = {phase!r}
if phase == 'primary':
    manager._fetch_page_unguarded = block
    manager.fetch_page('https://example.test/room')
elif phase == 'playwright_fallback':
    daemon.fallback_fetch_playwright('https://example.test/room')
elif phase == 'urllib_fallback':
    daemon.urllib.request.urlopen = lambda *args, **kwargs: types.SimpleNamespace(read=block)
    daemon.fallback_fetch_urllib('https://example.test/room')
elif phase == 'connect_cleanup':
    manager.disconnect = block
    manager.connect()
else:
    manager.session = types.SimpleNamespace(close=block)
    manager.disconnect()
raise SystemExit(75)
'''
                try:
                    result = subprocess.run(
                        [sys.executable, '-c', script], capture_output=True,
                        text=True, timeout=4,
                    )
                except subprocess.TimeoutExpired:
                    self.fail(f'{phase} has no effective operation deadline')
                self.assertEqual(result.returncode, 73, result.stdout + result.stderr)


class FetchDeadlineTests(unittest.TestCase):
    """2026-10-15: a fetch on a dead driver never returned for 46 hours."""

    def test_a_hung_fetch_arms_the_hard_kill(self):
        manager = daemon.PokerAtlasSessionManager()
        armed = []

        class _Timer:
            def __init__(self, seconds, fn, args=()):
                armed.append((seconds, fn, args))
                self.daemon = False
                self.cancelled = False

            def start(self):
                pass

            def cancel(self):
                self.cancelled = True

        def stalled_fetch(*_args):
            _seconds, callback, args = armed[0]
            callback(*args)
            return '<html></html>'

        with mock.patch.object(daemon.threading, "Timer", _Timer), mock.patch.object(
            manager, "_fetch_page_unguarded", side_effect=stalled_fetch
        ), mock.patch.object(daemon, '_hard_kill_on_hang') as kill:
            self.assertEqual(manager.fetch_page("https://www.pokeratlas.com/x"), "<html></html>")
            kill.assert_called_once()
            reason, exit_reason = kill.call_args.args
            self.assertIn('fetch_page() hung', reason)
            self.assertEqual(exit_reason, 'fetch_timeout')
        self.assertEqual(len(armed), 1)
        seconds, _fn, _args = armed[0]
        self.assertEqual(seconds, daemon.FETCH_TIMEOUT_SECONDS)

    def test_a_closed_driver_connection_marks_the_session_dead(self):
        manager = daemon.PokerAtlasSessionManager()
        manager.session = types.SimpleNamespace(
            fetch=mock.Mock(
                side_effect=RuntimeError(
                    "BrowserContext.new_page: Connection closed while reading from the driver"
                )
            )
        )
        manager._session_dead = False
        self.assertIsNone(manager._fetch_page_unguarded("https://www.pokeratlas.com/x"))
        self.assertTrue(manager._session_dead)


if __name__ == "__main__":
    unittest.main()
