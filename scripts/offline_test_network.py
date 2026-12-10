"""Keep every scripts/test_*.py off the network: a unit test never reaches production.

Why this exists (December 10, 2026). scripts/test_tour_stealth_scraper.py ran
tour_stealth_scraper.main() with SUPABASE_KEY patched to "offline-key" and the
real production SUPABASE_URL left in place. Every run (the Build Safety Gate on
GitHub runners and every agent session that ran the suite) sent six real POSTs
to the production operational-alert recorder RPC, plus PATCHes of
tour_source_registry and POSTs of scraper_metrics, and the poker series tests
did the same with "offline-test-key". All of it answered 401, about 2,000
requests a day, and it read in the Supabase logs as an alert sender whose
alerts never arrived. On a machine that holds the real service key the same
tests would have written fixture rows into production.

install() is called by every scripts/test_*.py before it imports the module
under test. From then on:

- a hostname is resolved only if it is loopback (the in-process HTTP servers
  the operational-alert tests start on 127.0.0.1 keep working);
- an http.client connection, a proxy CONNECT tunnel or an absolute-URL proxy
  request to any other host is refused.

The refusal is ProductionNetworkForbidden, a BaseException, so the
`except Exception` that a scraper wraps around a best-effort write cannot
swallow it: a test that reaches for the network fails, naming the host.
scripts/test_offline_test_network.py pins both halves.
"""
import http.client
import socket
import urllib.parse

LOOPBACK = frozenset({'localhost', '127.0.0.1', '::1', 'ip6-localhost'})


class ProductionNetworkForbidden(BaseException):
    """A unit test tried to reach a host that is not this machine."""


_installed = False


def _host_of(value):
    host = str(value or '').strip().lower()
    if host.startswith('[') and ']' in host:
        host = host[1:host.index(']')]
    elif host.count(':') == 1:
        host = host.split(':', 1)[0]
    return host


def _refuse(host, how):
    raise ProductionNetworkForbidden(
        f'offline test attempted network access to {host!r} ({how}); '
        'mock the transport or point the module at a loopback test server')


def check(host, how='connection'):
    host = _host_of(host)
    if host and host not in LOOPBACK and not host.startswith('127.'):
        _refuse(host, how)


def install():
    """Refuse every non-loopback destination for the rest of this process."""
    global _installed
    if _installed:
        return
    _installed = True

    real_getaddrinfo = socket.getaddrinfo

    def getaddrinfo(host, *args, **kwargs):
        if isinstance(host, bytes):
            host = host.decode('ascii', 'replace')
        check(host, 'DNS resolution')
        return real_getaddrinfo(host, *args, **kwargs)

    socket.getaddrinfo = getaddrinfo

    real_connect = http.client.HTTPConnection.connect

    def connect(self):
        check(getattr(self, '_tunnel_host', None) or self.host, 'HTTP connection')
        return real_connect(self)

    http.client.HTTPConnection.connect = connect

    real_putrequest = http.client.HTTPConnection.putrequest

    def putrequest(self, method, url, *args, **kwargs):
        check(getattr(self, '_tunnel_host', None) or self.host, 'HTTP request')
        if isinstance(url, str) and '://' in url:
            check(urllib.parse.urlsplit(url).hostname, 'proxied HTTP request')
        return real_putrequest(self, method, url, *args, **kwargs)

    http.client.HTTPConnection.putrequest = putrequest


def installed():
    return _installed
