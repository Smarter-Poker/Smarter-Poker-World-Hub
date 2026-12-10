#!/usr/bin/env python3
"""A scripts/test_*.py never reaches production (law, December 10, 2026).

Until this date the tour and poker series scraper tests drove main() with a
placeholder key and the real production URL, so every Build Safety Gate run and
every agent session that ran them sent about thirty requests to production
(rpc/fn_record_operational_alert six times, tour_source_registry,
scraper_metrics, poker_events). All answered 401, roughly 2,000 a day, and the
Supabase logs read as an alert sender whose alerts never arrived.

This pins both halves of the fix:
1. offline_test_network.install() refuses every non-loopback destination with
   a BaseException that a scraper's `except Exception` cannot swallow, and
   still lets the in-process loopback servers work;
2. every scripts/test_*.py installs it before it imports anything else.
"""
import os as _os, sys as _sys  # every scripts/test_*.py stays off the network
_sys.path.insert(0, _os.path.dirname(_os.path.abspath(__file__)))
import offline_test_network  # noqa: E402
offline_test_network.install()

import ast
import http.server
import pathlib
import socket
import threading
import unittest
import urllib.request

SCRIPTS = pathlib.Path(__file__).resolve().parent


class TheGuardRefusesEveryOtherHost(unittest.TestCase):
    def test_production_supabase_is_refused_and_cannot_be_swallowed(self):
        request = urllib.request.Request(
            'https://kuklfnapbkmacvwxktbh.supabase.co/rest/v1/rpc/fn_record_operational_alert',
            data=b'{}', method='POST', headers={'apikey': 'offline-key'})
        try:
            urllib.request.urlopen(request, timeout=2)
        except Exception:  # what a scraper's best-effort write does
            self.fail('the refusal was an Exception, so a scraper would have swallowed it')
        except offline_test_network.ProductionNetworkForbidden as refused:
            self.assertIn('kuklfnapbkmacvwxktbh.supabase.co', str(refused))
        else:
            self.fail('a request to production was allowed')

    def test_dns_and_raw_sockets_are_refused_too(self):
        with self.assertRaises(offline_test_network.ProductionNetworkForbidden):
            socket.getaddrinfo('smarter.poker', 443)
        with self.assertRaises(offline_test_network.ProductionNetworkForbidden):
            socket.create_connection(('example.com', 80), timeout=1)

    def test_a_loopback_test_server_still_answers(self):
        class Handler(http.server.BaseHTTPRequestHandler):
            def do_GET(self):
                self.send_response(200)
                self.end_headers()
                self.wfile.write(b'ok')

            def log_message(self, *_):
                pass

        server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), Handler)
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
            with opener.open(f'http://127.0.0.1:{server.server_port}/', timeout=5) as response:
                self.assertEqual(response.read(), b'ok')
        finally:
            server.shutdown()
            server.server_close()


class EveryScriptsTestInstallsItFirst(unittest.TestCase):
    def test_every_test_module_installs_the_guard_before_any_other_import(self):
        tests = sorted(SCRIPTS.glob('test_*.py'))
        self.assertGreater(len(tests), 10)
        missing = []
        for path in tests:
            body = ast.parse(path.read_text()).body
            statements = [node for node in body
                          if not (isinstance(node, ast.Expr) and isinstance(node.value, ast.Constant))
                          and not (isinstance(node, ast.ImportFrom) and node.module == '__future__')]
            # Only the os/sys bootstrap that makes the guard importable under
            # `python3 -m unittest scripts/test_x.py` may come before it.
            preamble = [ast.unparse(node) for node in statements[:4]]
            if preamble[2:] != ['import offline_test_network', 'offline_test_network.install()'] \
                    or not preamble[0].startswith('import os as _os, sys as _sys') \
                    or not preamble[1].startswith('_sys.path.insert(0, '):
                missing.append(path.name)
        self.assertEqual(missing, [], 'these tests can reach the network: ' + ', '.join(missing))


if __name__ == '__main__':
    unittest.main()
