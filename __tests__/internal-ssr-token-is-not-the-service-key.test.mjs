/**
 * Executes the real rate limiter (src/lib/apiRateLimit.js) and the real SSR
 * loopback fetch (src/lib/poker-near-me/seriesSeo.mjs) with injected
 * environment and fetch (helpers/route-harness.mjs). No network.
 * Run: node --experimental-vm-modules --test __tests__/internal-ssr-token-is-not-the-service-key.test.mjs
 *
 * WHY (security review F6.2, 2026-12-08). One header removed every in-memory
 * rate limit on the site, and its value was the first 32 characters of the
 * service-role key, base64 encoded. Server-rendered series pages attached it
 * to a fetch whose host could come from request headers, through an allowlist
 * that accepted <anything>-smarter-poker.vercel.app (registrable by any Vercel
 * customer) and localhost. Now the token is an HMAC of a constant keyed with a
 * server-only secret, nothing is derived from the service-role key, and the
 * token is sent only to this app's own fixed origins.
 */
import assert from 'node:assert/strict';
import { createHmac, webcrypto } from 'node:crypto';
import test from 'node:test';
import * as titleFit from '../src/lib/seo/titleFit.js';
import * as eventSchemaHelpers from '../src/lib/seo/eventSchemaHelpers.mjs';
import * as eventSchema from '../src/lib/poker-near-me/eventSchema.mjs';
import * as venueAeo from '../src/lib/poker-near-me/venueAeo.mjs';
import * as wikidataRegistry from '../src/lib/seo/wikidataRegistry.mjs';
import * as seriesEventSchema from '../src/lib/seo/seriesEventSchema.mjs';
import * as seriesRouteIdentity from '../src/lib/poker-near-me/seriesRouteIdentity.mjs';
import { loadRoute } from './helpers/route-harness.mjs';

const SERVICE_KEY = 'sb_secret_TESTONLY_0123456789abcdefghijklmnopqrstuv';
const CRON_SECRET = 'test-only-cron-secret-0123456789';
const OLD_TOKEN = Buffer.from(SERVICE_KEY.slice(0, 32)).toString('base64');
const NEW_TOKEN = createHmac('sha256', CRON_SECRET).update('sp-internal-ssr:v1').digest('hex');

async function limiter(env) {
  return loadRoute('src/lib/apiRateLimit.js', {
    imports: { apiRateLimit: { LIMITS: {} } },
    globals: { process: { env, getBuiltinModule: (name) => process.getBuiltinModule(name) }, setInterval: () => ({ unref() {} }) },
  });
}
const ssrRequest = (token) => ({
  url: '/api/poker/series?id=1',
  headers: { 'user-agent': 'sp-ssr', 'x-real-ip': '203.0.113.9', ...(token ? { 'x-sp-internal-ssr': token } : {}) },
});
function thirdCall(mod, req) {
  mod.rateLimit(req, { max: 2 });
  mod.rateLimit(req, { max: 2 });
  return mod.rateLimit(req, { max: 2 });
}

test('restricted: the old header derived from the service-role key no longer lifts the limit', async () => {
  const mod = await limiter({ SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY, CRON_SECRET });
  assert.equal(thirdCall(mod, ssrRequest(OLD_TOKEN)).ok, false);
});

test('restricted: the sp-ssr user agent alone, or a wrong token, is limited normally', async () => {
  const mod = await limiter({ SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY, CRON_SECRET });
  assert.equal(thirdCall(mod, ssrRequest(null)).ok, false);
  const other = await limiter({ SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY, CRON_SECRET });
  assert.equal(thirdCall(other, ssrRequest(NEW_TOKEN.replace(/.$/, '0') === NEW_TOKEN ? `${NEW_TOKEN.slice(0, -1)}1` : NEW_TOKEN.replace(/.$/, '0'))).ok, false);
});

test('restricted: with no server secret configured there is no bypass at all', async () => {
  const mod = await limiter({ SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY });
  assert.equal(thirdCall(mod, ssrRequest(OLD_TOKEN)).ok, false);
  assert.equal(thirdCall(await limiter({ SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY, CRON_SECRET: 'short' }), ssrRequest(createHmac('sha256', 'short').update('sp-internal-ssr:v1').digest('hex'))).ok, false);
});

test('legitimate: a loopback call carrying the HMAC token is not throttled', async () => {
  const mod = await limiter({ SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY, CRON_SECRET });
  assert.equal(thirdCall(mod, ssrRequest(NEW_TOKEN)).ok, true);
  const dedicated = await limiter({ INTERNAL_SSR_TOKEN: 'dedicated-secret-0123456789abcd', CRON_SECRET });
  assert.equal(thirdCall(dedicated, ssrRequest(createHmac('sha256', 'dedicated-secret-0123456789abcd').update('sp-internal-ssr:v1').digest('hex'))).ok, true);
  assert.equal(thirdCall(dedicated, ssrRequest(NEW_TOKEN)).ok, false, 'the dedicated secret replaces the fallback');
});

async function seo(env) {
  const calls = [];
  const mod = await loadRoute('src/lib/poker-near-me/seriesSeo.mjs', {
    imports: { titleFit, eventSchemaHelpers, eventSchema, venueAeo, wikidataRegistry, seriesEventSchema, seriesRouteIdentity },
    globals: {
      process: { env },
      crypto: webcrypto,
      fetch: async (url, init) => {
        calls.push({ url: String(url), headers: { ...(init?.headers || {}) } });
        return { ok: true, status: 200, json: async () => ({ success: true, data: null }) };
      },
    },
  });
  return { mod, calls };
}
const PROD = { NODE_ENV: 'production', SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY, CRON_SECRET, VERCEL_URL: 'hub-vanguard-abc123-smarter-poker.vercel.app' };

function assertNoSecretMaterial(calls) {
  for (const call of calls) {
    const sent = JSON.stringify(call.headers);
    assert.ok(!sent.includes(OLD_TOKEN), 'the service-key slice must never be sent');
    assert.ok(!sent.includes(SERVICE_KEY.slice(0, 16)) && !sent.includes(CRON_SECRET), 'no raw secret in a header');
  }
}

test('legitimate: a render on the production site sends the HMAC token to its own origin', async () => {
  const { mod, calls } = await seo(PROD);
  await mod.fetchSeries('123', mod.originFrom({ headers: { host: 'smarter.poker' } }));
  assert.equal(calls.length, 1);
  assert.ok(calls[0].url.startsWith('https://smarter.poker/api/poker/series?id=123'));
  assert.equal(calls[0].headers['x-sp-internal-ssr'], NEW_TOKEN);
  assertNoSecretMaterial(calls);
});

test('legitimate: a preview deployment may call its own platform URL with the token', async () => {
  const { mod, calls } = await seo(PROD);
  await mod.fetchSeries('123', mod.originFrom({ headers: { 'x-forwarded-host': PROD.VERCEL_URL } }));
  assert.ok(calls[0].url.startsWith(`https://${PROD.VERCEL_URL}/api/poker/series`));
  assert.equal(calls[0].headers['x-sp-internal-ssr'], NEW_TOKEN);
});

test('restricted: a registrable look-alike host from request headers gets no request and no token', async () => {
  for (const host of ['x-smarter-poker.vercel.app', 'evil-smarter-poker.vercel.app', 'attacker.example', 'smarter.poker.attacker.example']) {
    const { mod, calls } = await seo(PROD);
    const origin = mod.originFrom({ headers: { 'x-forwarded-host': host, host } });
    assert.equal(origin, 'https://smarter.poker');
    assert.equal(mod.isAllowedSsrOrigin(`https://${host}`), false);
    await mod.fetchSeries('123', `https://${host}`);
    assert.ok(calls.every((call) => call.url.startsWith('https://smarter.poker/')), `no outbound request to ${host}`);
    assertNoSecretMaterial(calls);
  }
});

test('restricted: localhost is not an SSR origin in production', async () => {
  const { mod, calls } = await seo(PROD);
  assert.equal(mod.originFrom({ headers: { host: 'localhost:3000' } }), 'https://smarter.poker');
  assert.equal(mod.originFrom({ headers: { host: '127.0.0.1:8080' } }), 'https://smarter.poker');
  await mod.fetchSeries('123', 'http://localhost:3000');
  assert.ok(calls[0].url.startsWith('https://smarter.poker/'));
});

test('restricted: an allowed host that is not a fixed origin is called without the token', async () => {
  const { mod, calls } = await seo(PROD);
  await mod.fetchSeries('123', 'https://club.smarter.poker');
  assert.equal(calls[0].headers['x-sp-internal-ssr'], undefined);
  const dev = await seo({ SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY, CRON_SECRET });
  await dev.mod.fetchSeries('123', dev.mod.originFrom({ headers: { host: 'localhost:3000' } }));
  assert.ok(dev.calls[0].url.startsWith('http://localhost:3000/'), 'local development still works');
  assert.equal(dev.calls[0].headers['x-sp-internal-ssr'], undefined);
  assertNoSecretMaterial([...calls, ...dev.calls]);
});

test('restricted: a runtime that cannot supply node:crypto grants no bypass', async () => {
  const mod = await loadRoute('src/lib/apiRateLimit.js', {
    imports: { apiRateLimit: { LIMITS: {} } },
    globals: { process: { env: { CRON_SECRET } }, setInterval: () => ({ unref() {} }) },
  });
  assert.equal(thirdCall(mod, ssrRequest(NEW_TOKEN)).ok, false);
});

test('restricted: no header is ever derived from the service-role key', async () => {
  const { mod, calls } = await seo({ NODE_ENV: 'production', SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY });
  await mod.fetchSeries('123', 'https://smarter.poker');
  assert.equal(calls[0].headers['x-sp-internal-ssr'], undefined, 'no server secret, no token');
  assertNoSecretMaterial(calls);
});
