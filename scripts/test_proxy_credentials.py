"""Both maintenance helpers must require externally supplied proxy credentials."""
import os as _os, sys as _sys  # every scripts/test_*.py stays off the network
_sys.path.insert(0, _os.path.dirname(_os.path.abspath(__file__)))
import offline_test_network  # noqa: E402
offline_test_network.install()

from contextlib import redirect_stderr, redirect_stdout
import io
import os
from pathlib import Path
import runpy
import shutil
import sys
from tempfile import TemporaryDirectory
from types import ModuleType
import unittest
from unittest.mock import Mock, patch


HELPERS = ("proxy-browser.py", "create-bravo-account.py")
USERNAME = "GEONODE_PROXY_USERNAME"
PASSWORD = "GEONODE_PROXY_PASSWORD"


class AtBrowserBoundary(Exception):
    pass


class ProxyCredentialTests(unittest.TestCase):
    def run_helper(self, script, credentials):
        # Copy just the entry point so it cannot find any real env file.
        # The browser constructor is a stop point. It never launches anything.
        browser = Mock(side_effect=AtBrowserBoundary)
        fetchers = ModuleType("scrapling.fetchers")
        fetchers.StealthySession = browser
        dotenv = ModuleType("dotenv")
        dotenv.load_dotenv = Mock(side_effect=AssertionError("unexpected env file"))
        modules = {"dotenv": dotenv, "scrapling": ModuleType("scrapling"), "scrapling.fetchers": fetchers}
        env = {"SMARTER_POKER_SHARED_PASSWORD": "unused-offline-fixture", **credentials}
        output = io.StringIO()
        with TemporaryDirectory() as work:
            path = Path(work) / "scripts" / script
            path.parent.mkdir()
            shutil.copyfile(Path(__file__).with_name(script), path)
            with patch.dict(os.environ, env, clear=True), patch.dict(sys.modules, modules), \
                    patch.object(sys, "argv", [str(path)]), redirect_stdout(output), redirect_stderr(output):
                try:
                    runpy.run_path(str(path), run_name="__main__")
                except (SystemExit, AtBrowserBoundary) as stop:
                    return stop, browser, output.getvalue()
        self.fail("helper exited without checking credentials")

    def test_each_missing_or_blank_value_stops_before_browser(self):
        for script in HELPERS:
            for missing_key in (USERNAME, PASSWORD):
                for missing_value in (None, "  "):
                    with self.subTest(script=script, key=missing_key, value=missing_value):
                        credentials = {USERNAME: "fixture-user", PASSWORD: "fixture-pass"}
                        if missing_value is None:
                            del credentials[missing_key]
                        else:
                            credentials[missing_key] = missing_value
                        stop, browser, output = self.run_helper(script, credentials)
                        self.assertIsInstance(stop, SystemExit)
                        self.assertTrue(missing_key in str(stop.code), "missing field was not identified")
                        self.assertFalse(browser.called, "helper started without both credentials")
                        for value in ("fixture-user", "fixture-pass"):
                            self.assertFalse(value in output + str(stop.code), "credential in diagnostic")

    def test_supplied_values_reach_the_boundary_without_being_logged(self):
        for script in HELPERS:
            with self.subTest(script=script):
                username, password = "unique-fixture-user", "unique-fixture-password"
                stop, browser, output = self.run_helper(script, {USERNAME: username, PASSWORD: password})
                self.assertIsInstance(stop, AtBrowserBoundary)
                self.assertEqual(browser.call_count, 1)
                proxy = browser.call_args.kwargs["proxy"]
                # Use boolean assertions so a regressed literal never appears in a CI diff.
                self.assertTrue(proxy["password"] == password, "supplied password was discarded")
                self.assertTrue(username in proxy["username"], "supplied username was discarded")
                self.assertFalse(username in output or password in output, "credential in startup output")


if __name__ == "__main__":
    unittest.main()
