/**
 * Executes the real POST /api/messenger/link-preview handler
 * (helpers/route-harness.mjs) with the real guard in
 * src/lib/security/linkPreviewFetch.mjs. DNS and fetch are injected, so no
 * packet leaves the test.
 * Run: node --experimental-vm-modules --test __tests__/messenger-link-preview-refuses-internal-addresses.test.mjs
 *
 * WHY (security review F6.6 follow-up, 2026-12-09). #3797 moved the anonymous
 * /api/link-preview onto the resolved-address guard; the signed-in messenger
 * preview kept its own check on the TEXT of the host, on the first URL and on
 * each redirect hop. A public name that resolved to a private or metadata
 * address, an IPv6 or IPv4-mapped spelling, a decimal-encoded loopback and a
 * redirect to a name that resolves privately all passed. Every case records
 * the hosts the handler actually contacted.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import * as guard from '../src/lib/security/linkPreviewFetch.mjs';
import { fakeRes, loadRoute } from './helpers/route-harness.mjs';

const ROUTE = 'pages/api/messenger/link-preview.js';
const PUBLIC_PAGE = '<html><head><title>Final Table Recap</title>'
  + '<meta property="og:title" content="Final Table Recap">'
  + '<meta property="og:description" content="A public article"></head></html>';
const SECRET_PAGE = '<html><head><title>internal admin secret</title></head></html>';

const DNS = {
  'public.example': ['93.184.216.34'],
  'redirector.example': ['93.184.216.35'],
  'inside.attacker.example': ['10.1.2.3'],
  'meta.attacker.example': ['169.254.169.254'],
  'v6inside.attacker.example': ['fd00::5'],
};
const lookup = async (host) => {
  const answers = DNS[host];
  if (!answers) { const err = new Error('ENOTFOUND'); err.code = 'ENOTFOUND'; throw err; }
  return answers.map((address) => ({ address, family: address.includes(':') ? 6 : 4 }));
};

const PAGES = {
  'https://public.example/article': { status: 200, type: 'text/html; charset=utf-8', body: PUBLIC_PAGE },
  'https://redirector.example/ok': { status: 302, location: 'https://public.example/article' },
  'https://redirector.example/name': { status: 302, location: 'https://inside.attacker.example/' },
  'https://redirector.example/v6': { status: 302, location: 'http://[::ffff:127.0.0.1]/' },
  'https://redirector.example/decimal': { status: 302, location: 'http://2130706433/' },
};

function network() {
  const contacted = [];
  const fetchImpl = async (input, init = {}) => {
    let url = String(input);
    for (let i = 0; i < 10; i++) {
      contacted.push(url);
      const page = PAGES[url] ?? { status: 200, type: 'text/html', body: SECRET_PAGE }; // unknown answers like an internal service
      const res = {
        ok: page.status >= 200 && page.status <= 299,
        status: page.status,
        headers: { get: (n) => ({ 'content-type': page.type ?? 'text/html', location: page.location }[String(n).toLowerCase()] ?? null) },
        body: null,
        async text() { return page.body ?? ''; },
      };
      if (init.redirect === 'manual' || !(page.status >= 300 && page.status <= 399)) return res;
      url = new URL(page.location, url).toString();
    }
    throw new Error('redirect loop');
  };
  return { contacted, fetchImpl };
}

async function preview(url, { signedIn = true } = {}) {
  const net = network();
  const route = await loadRoute(ROUTE, {
    imports: {
      serverAuth: { getServerUserWithFallback: async () => (signedIn ? { user: { id: 'u1' }, error: null } : { user: null, error: new Error('no') }) },
      apiRateLimit: { applyRateLimit: () => true, LIMITS: { read: {} } },
      apiErrorHandler: { reportApiError() {} },
      supabaseServerClient: { createClient: () => ({}) },
      linkPreviewFetch: {
        ...guard,
        assertPreviewUrl: (raw) => guard.assertPreviewUrl(raw, { lookup }),
        fetchPreviewPage: (raw, options) => guard.fetchPreviewPage(raw, { ...options, lookup, fetchImpl: net.fetchImpl }),
      },
    },
    globals: {
      fetch: net.fetchImpl,
      process: { env: { NEXT_PUBLIC_SUPABASE_URL: 'https://db.invalid', SUPABASE_SERVICE_ROLE_KEY: 'test-only' } },
    },
  });
  const res = fakeRes();
  await route.default({ method: 'POST', headers: signedIn ? { authorization: 'Bearer t' } : {}, body: { url } }, res);
  const internal = net.contacted.filter((u) => !/^https:\/\/(public|redirector)\.example\//.test(u));
  return { res, contacted: net.contacted, internal };
}

function assertRefused({ res, internal }) {
  assert.notEqual(res.body?.success, true, `expected a refusal, got ${JSON.stringify(res.body)}`);
  assert.deepEqual(internal, [], 'no request may reach an internal address');
  assert.doesNotMatch(JSON.stringify(res.body), /internal admin secret/);
}

test('legitimate: a signed-in player gets the preview of a public article', async () => {
  const { res, contacted } = await preview('https://public.example/article');
  assert.equal(res.body.success, true);
  assert.equal(res.body.preview.title, 'Final Table Recap');
  assert.equal(res.body.preview.description, 'A public article');
  assert.deepEqual(contacted, ['https://public.example/article']);
});

test('legitimate: a redirect between public hosts is followed', async () => {
  const { res } = await preview('https://redirector.example/ok');
  assert.equal(res.body.success, true);
  assert.equal(res.body.preview.title, 'Final Table Recap');
});

test('restricted: signed out is refused before any fetch', async () => {
  const { res, contacted } = await preview('https://public.example/article', { signedIn: false });
  assert.equal(res.statusCode, 401);
  assert.deepEqual(contacted, []);
});

for (const [name, url] of [
  ['a name that resolves to 10/8', 'https://inside.attacker.example/'],
  ['a name that resolves to the metadata address', 'https://meta.attacker.example/latest/meta-data/'],
  ['a name that resolves to an IPv6 unique-local address', 'https://v6inside.attacker.example/'],
  ['an IPv4-mapped IPv6 loopback literal', 'http://[::ffff:127.0.0.1]/'],
  ['an IPv6 unique-local literal', 'http://[fd00::1]/'],
  ['a decimal-encoded loopback', 'http://2130706433/'],
  ['a CGNAT address', 'http://100.64.0.1/'],
  ['a non-standard port', 'http://public.example:6379/'],
  ['a name that does not resolve', 'https://nxdomain.attacker.example/'],
]) {
  test(`restricted: ${name} is refused with no request to it`, async () => {
    const result = await preview(url);
    assertRefused(result);
    assert.deepEqual(result.contacted, [], 'a refused URL makes no outbound request');
  });
}

for (const [name, path] of [['a name that resolves privately', 'name'], ['an IPv4-mapped loopback', 'v6'], ['a decimal-encoded loopback', 'decimal']]) {
  test(`restricted: a public URL that redirects to ${name} is refused and the target is never contacted`, async () => {
    const result = await preview(`https://redirector.example/${path}`);
    assertRefused(result);
    assert.deepEqual(result.contacted, [`https://redirector.example/${path}`]);
  });
}
