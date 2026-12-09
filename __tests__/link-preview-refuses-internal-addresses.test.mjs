/**
 * Executes the real GET /api/link-preview handler (helpers/route-harness.mjs)
 * with the real guard in src/lib/security/linkPreviewFetch.mjs. DNS and fetch
 * are injected, so no packet leaves the test.
 * Run: node --experimental-vm-modules --test __tests__/link-preview-refuses-internal-addresses.test.mjs
 *
 * WHY (security review F6.6, 2026-12-08). The route is anonymous. It judged a
 * caller's URL on the TEXT of its host, never resolved DNS, did not know IPv6
 * or IPv4-mapped spellings, and let fetch follow redirects by itself. A public
 * name that resolved or redirected to an internal address was fetched and its
 * title and description returned. Every case below records the hosts the
 * handler actually connected to and requires that none is an internal one.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import * as guard from '../src/lib/security/linkPreviewFetch.mjs';
import { fakeRes, loadRoute } from './helpers/route-harness.mjs';

const ROUTE = 'pages/api/link-preview/index.js';
const SECRET_PAGE = '<html><head><title>internal admin secret</title><meta property="og:description" content="internal"></head></html>';
const PUBLIC_PAGE = '<html><head><title>Big Hand At The Final Table</title>'
  + '<meta property="og:title" content="Big Hand At The Final Table">'
  + '<meta property="og:description" content="A public article">'
  + '<meta property="og:image" content="https://cdn.public.example/story.jpg"></head><body></body></html>';

const DNS = {
  'public.example': ['93.184.216.34'],
  'redirector.example': ['93.184.216.35'],
  'hop1.example': ['93.184.216.36'],
  'hop2.example': ['93.184.216.37'],
  'hop3.example': ['93.184.216.38'],
  'inside.attacker.example': ['10.1.2.3'],
  'mixed.attacker.example': ['93.184.216.40', '169.254.169.254'],
  'v6inside.attacker.example': ['fd00::5'],
  'api.microlink.io': ['93.184.216.99'],
};
const lookup = async (host) => {
  const answers = DNS[host];
  if (!answers) { const err = new Error('ENOTFOUND'); err.code = 'ENOTFOUND'; throw err; }
  return answers.map((address) => ({ address, family: address.includes(':') ? 6 : 4 }));
};

const PAGES = {
  'https://public.example/article': { status: 200, type: 'text/html; charset=utf-8', body: PUBLIC_PAGE },
  'https://redirector.example/go': { status: 302, location: 'http://10.0.0.5/admin' },
  'https://redirector.example/meta': { status: 302, location: 'http://169.254.169.254/latest/meta-data/' },
  'https://redirector.example/name': { status: 301, location: 'https://inside.attacker.example/' },
  'https://redirector.example/ok': { status: 302, location: 'https://public.example/article' },
  'https://hop1.example/': { status: 302, location: 'https://hop2.example/' },
  'https://hop2.example/': { status: 302, location: 'https://hop3.example/' },
  'https://hop3.example/': { status: 302, location: 'https://public.example/article' },
  'https://public.example/huge': { status: 200, type: 'text/html', body: `<title>x</title>${'A'.repeat(guard.PREVIEW_MAX_BYTES + 10)}` },
};

function response({ status = 200, type = 'text/html', body = SECRET_PAGE, location } = {}) {
  return {
    ok: status >= 200 && status <= 299,
    status,
    headers: { get: (name) => ({ 'content-type': type, location }[String(name).toLowerCase()] ?? null) },
    body: null,
    async text() { return body; },
    async json() { return { status: 'fail' }; },
  };
}

function network() {
  const contacted = [];
  // Follows redirects itself unless asked not to, as the platform fetch does,
  // so the pre-fix handler (which let fetch follow) is exercised honestly.
  const fetchImpl = async (input, init = {}) => {
    let url = String(input);
    for (let i = 0; i < 10; i++) {
      contacted.push(url);
      const page = PAGES[url] ?? {}; // anything unknown answers like an internal service would
      const res = response(page);
      if (init.redirect === 'manual' || !(res.status >= 300 && res.status <= 399)) return res;
      url = new URL(page.location, url).toString();
    }
    throw new Error('redirect loop');
  };
  return { contacted, fetchImpl };
}

async function preview(url) {
  const net = network();
  const route = await loadRoute(ROUTE, {
    imports: {
      apiRateLimit: { applyRateLimit: () => true, LIMITS: { read: {} } },
      apiErrorHandler: { reportApiError() {} },
      linkPreviewFetch: {
        ...guard,
        assertPreviewUrl: (raw) => guard.assertPreviewUrl(raw, { lookup }),
        fetchPreviewPage: (raw, options) => guard.fetchPreviewPage(raw, { ...options, lookup, fetchImpl: net.fetchImpl }),
      },
    },
    requires: { cors: { applyCors: () => true } },
    globals: { fetch: net.fetchImpl },
  });
  const res = fakeRes();
  await route.default({ method: 'GET', headers: {}, query: { url } }, res);
  const internal = net.contacted.filter((u) => !/^https:\/\/(public|redirector|hop[123])\.example\//.test(u) && !u.startsWith('https://api.microlink.io'));
  return { res, contacted: net.contacted, internal };
}

function assertRefused({ res, contacted, internal }, { allowFirstHop = false } = {}) {
  assert.equal(res.statusCode, 403, `expected a refusal, got ${res.statusCode} ${JSON.stringify(res.body)}`);
  assert.deepEqual(internal, [], 'no request may reach an internal address');
  if (!allowFirstHop) assert.deepEqual(contacted, [], 'a refused URL makes no outbound request at all, not even to a scraper');
  assert.doesNotMatch(JSON.stringify(res.body), /internal/);
  assert.match(String(res.headers['cache-control']), /no-store/, 'a refusal is never CDN-cached');
}

test('legitimate: a public article returns its title, description and image', async () => {
  const { res, contacted } = await preview('https://public.example/article');
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.title, 'Big Hand At The Final Table');
  assert.equal(res.body.description, 'A public article');
  assert.equal(res.body.image, 'https://cdn.public.example/story.jpg');
  assert.deepEqual(contacted, ['https://public.example/article']);
});

test('legitimate: a redirect between public hosts is followed', async () => {
  const { res, contacted } = await preview('https://redirector.example/ok');
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.title, 'Big Hand At The Final Table');
  assert.deepEqual(contacted, ['https://redirector.example/ok', 'https://public.example/article']);
});

const literals = [
  ['IPv4 loopback', 'http://127.0.0.1/'],
  ['the cloud metadata address', 'http://169.254.169.254/latest/meta-data/'],
  ['IPv6 loopback', 'http://[::1]/'],
  ['IPv4-mapped IPv6 loopback', 'http://[::ffff:127.0.0.1]/'],
  ['IPv4-mapped IPv6 metadata address', 'http://[::ffff:169.254.169.254]/'],
  ['the IPv6 unspecified address', 'http://[::]/'],
  ['an IPv6 unique-local address', 'http://[fd00::1]/'],
  ['an IPv6 link-local address', 'http://[fe80::1]/'],
  ['a private 10/8 address', 'http://10.0.0.5/'],
  ['a private 192.168/16 address', 'https://192.168.1.1/'],
  ['a CGNAT address', 'http://100.64.0.1/'],
  ['a decimal-encoded loopback', 'http://2130706433/'],
];
for (const [name, url] of literals) {
  test(`restricted: ${name} is refused with no outbound request`, async () => {
    assertRefused(await preview(url));
  });
}

test('restricted: a public-looking name that resolves to a private address is refused', async () => {
  assertRefused(await preview('https://inside.attacker.example/'));
});

test('restricted: a name with one public and one metadata answer is refused', async () => {
  assertRefused(await preview('https://mixed.attacker.example/'));
});

test('restricted: a name that resolves to an IPv6 unique-local address is refused', async () => {
  assertRefused(await preview('https://v6inside.attacker.example/'));
});

test('restricted: a name that does not resolve is refused (could not tell is not allowed)', async () => {
  assertRefused(await preview('https://nxdomain.attacker.example/'));
});

for (const [name, path] of [['a private address', 'go'], ['the metadata address', 'meta'], ['a name that resolves privately', 'name']]) {
  test(`restricted: a public URL that redirects to ${name} is refused and the target is never contacted`, async () => {
    const result = await preview(`https://redirector.example/${path}`);
    assertRefused(result, { allowFirstHop: true });
    assert.deepEqual(result.contacted, [`https://redirector.example/${path}`]);
  });
}

test('restricted: non-standard ports, credentials and other schemes are refused', async () => {
  for (const url of ['http://public.example:8080/', 'https://public.example:6379/', 'https://user:pw@public.example/article', 'ftp://public.example/file', 'file:///etc/passwd', 'gopher://public.example/']) {
    assertRefused(await preview(url));
  }
});

test('restricted: a repeated url parameter is rejected', async () => {
  const { res, contacted } = await preview(['https://public.example/article', 'http://127.0.0.1/']);
  assert.equal(res.statusCode, 400);
  assert.deepEqual(contacted, []);
});

test('restricted: a redirect chain longer than the hop limit stops', async () => {
  const { contacted } = await preview('https://hop1.example/');
  const direct = contacted.filter((u) => !u.startsWith('https://api.microlink.io'));
  assert.equal(direct.length, guard.PREVIEW_MAX_HOPS);
});

test('restricted: an oversized body is not returned as a preview', async () => {
  await assert.rejects(
    guard.fetchPreviewPage('https://public.example/huge', { lookup, fetchImpl: network().fetchImpl }),
    (err) => err.code === 'BODY_TOO_LARGE',
  );
});
