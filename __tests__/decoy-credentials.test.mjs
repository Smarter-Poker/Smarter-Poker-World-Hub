// DECOY CREDENTIALS (2026-12-11, security swarm item 1).
//
// A planted decoy presented to World Hub is refused with the route's normal
// 401, never reaches the handler, and its use is recorded through
// fn_security_decoy_record_use (which raises one Production Alert per source
// per hour; proved natively in Club Arena tests/sql/security-decoys-2026-12-11).
// Only synthetic values appear here: which real values are decoys lives in the
// database, never in this public repository.
import { describe, test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const decoy = await import(join(ROOT, 'src/lib/security/decoyCredentials.mjs'));
const { withCronHealth } = await import(join(ROOT, 'src/lib/cronHealth.js'));

const DECOY = 'synthetic-decoy-admin-key-0123456789abcdef';
const OTHER = 'synthetic-not-a-decoy-0123456789abcdef';
const JWT = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ4In0.c2lnbmF0dXJlLXNpZ25hdHVyZQ';
const fp = (v) => createHash('sha256').update(v).digest('hex');

function deps(registered = [DECOY]) {
  let t = 1_000_000;
  const calls = [];
  return {
    calls,
    advance: (ms) => (t += ms),
    now: () => t,
    rpc: async (fn, args) => {
      calls.push({ fn, args });
      return fn === 'fn_security_decoy_fingerprints' ? registered.map(fp) : { decoy: true, alerted: true };
    },
  };
}
const records = (d) => d.calls.filter((c) => c.fn === 'fn_security_decoy_record_use');
const ctx = { route: '/api/news/digest?x=1', address: '198.51.100.7', userAgent: 'curl/8.4' };
const ENV = { CRON_SECRET: 'real-cron-secret-value-0123456789', ADMIN_API_KEY: 'real-admin-key-value-0123456789' };

function fakeRes() {
  const r = { statusCode: 200, body: undefined };
  r.status = (c) => ((r.statusCode = c), r);
  r.json = (b) => ((r.body = b), r);
  r.end = () => r;
  r.send = (b) => ((r.body = b), r);
  r.setHeader = () => r;
  return r;
}

describe('decoy credentials', () => {
  beforeEach(() => decoy.__resetDecoyCacheForTests());

  test('the fingerprint is the SHA-256 of the value (Web Crypto, edge-safe)', async () => {
  assert.equal(await decoy.credentialFingerprint(DECOY), fp(DECOY));
});

test("candidates: bearer and credential headers, never a player's JWT, never this deployment's own secrets", () => {
  const h = { authorization: `Bearer ${DECOY}`, 'x-admin-key': ENV.ADMIN_API_KEY, 'x-service-key': OTHER };
  assert.deepEqual(decoy.credentialCandidates(h, ENV).sort(), [DECOY, OTHER].sort());
  assert.deepEqual(decoy.credentialCandidates({ authorization: `Bearer ${JWT}` }, ENV), []);
  assert.deepEqual(decoy.credentialCandidates({ authorization: `Bearer ${ENV.CRON_SECRET}` }, ENV), []);
  assert.deepEqual(decoy.credentialCandidates(new Headers({ 'x-admin-secret': DECOY }), ENV), [DECOY]);
});

test('a registered decoy is recognised and recorded with component, route, address hash input and user agent', async () => {
  const d = deps();
  assert.equal(await decoy.presentsDecoy({ 'x-admin-key': DECOY }, ctx, d, ENV), true);
  assert.equal(records(d).length, 1);
  assert.deepEqual(records(d)[0].args, {
    p_fingerprint: fp(DECOY),
    p_component: 'world-hub',
    p_route: '/api/news/digest',
    p_address: '198.51.100.7',
    p_user_agent: 'curl/8.4',
  });
});

test('a value that is not registered, or no credential at all, records nothing', async () => {
  const d = deps();
  assert.equal(await decoy.presentsDecoy({ 'x-admin-key': OTHER }, ctx, d, ENV), false);
  assert.equal(await decoy.presentsDecoy({}, ctx, d, ENV), false);
  assert.equal(records(d).length, 0);
  assert.equal(d.calls.filter((c) => c.fn === 'fn_security_decoy_fingerprints').length, 1, 'no credential, no lookup');
});

test("the real secrets and a player's session never trigger a registry lookup", async () => {
  const d = deps();
  await decoy.presentsDecoy({ authorization: `Bearer ${ENV.CRON_SECRET}` }, ctx, d, ENV);
  await decoy.presentsDecoy({ authorization: `Bearer ${JWT}` }, ctx, d, ENV);
  assert.equal(d.calls.length, 0);
});

test('fingerprints are read once per five minutes; one source is reported at most once per ten seconds', async () => {
  const d = deps();
  for (let i = 0; i < 25; i += 1) assert.equal(await decoy.presentsDecoy({ 'x-admin-key': DECOY }, ctx, d, ENV), true);
  assert.equal(records(d).length, 1);
  assert.equal(d.calls.filter((c) => c.fn === 'fn_security_decoy_fingerprints').length, 1);
  await decoy.presentsDecoy({ 'x-admin-key': DECOY }, { ...ctx, address: '203.0.113.9' }, d, ENV);
  assert.equal(records(d).length, 2);
  d.advance(decoy.REPORT_THROTTLE_MS);
  await decoy.presentsDecoy({ 'x-admin-key': DECOY }, ctx, d, ENV);
  assert.equal(records(d).length, 3);
});

test('a registry failure never throws and never lets a request through', async () => {
  const d = { now: () => 0, rpc: async () => { throw new Error('down'); } };
  assert.equal(await decoy.presentsDecoy({ 'x-admin-key': DECOY }, ctx, d, ENV), false);
});

test('refuseIfDecoy answers the normal 401 for a decoy and leaves anything else to the route', async () => {
  const d = deps();
  const res = fakeRes();
  assert.equal(await decoy.refuseIfDecoy({ url: '/api/news/digest', headers: { 'x-admin-key': DECOY } }, res, '/api/news/digest', d), true);
  assert.equal(res.statusCode, 401);
  assert.deepEqual(res.body, { error: 'Unauthorized' });
  const res2 = fakeRes();
  assert.equal(await decoy.refuseIfDecoy({ url: '/api/news/digest', headers: { 'x-admin-key': OTHER } }, res2, '/api/news/digest', d), false);
  assert.equal(res2.statusCode, 200);
});

test('withCronHealth: a decoy bearer never reaches the cron handler (grants nothing) and is recorded', async () => {
  const saved = { fetch: globalThis.fetch, url: process.env.NEXT_PUBLIC_SUPABASE_URL, key: process.env.SUPABASE_SERVICE_ROLE_KEY, cron: process.env.CRON_SECRET };
  const seen = [];
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://registry.example.invalid';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'synthetic-service-key';
  process.env.CRON_SECRET = ENV.CRON_SECRET;
  globalThis.fetch = async (url, init) => {
    seen.push(String(url));
    const fn = String(url).split('/rpc/')[1];
    const body = fn === 'fn_security_decoy_fingerprints' ? [fp(DECOY)] : fn === 'fn_security_decoy_record_use' ? { decoy: true, alerted: true } : {};
    return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  try {
    let ran = 0;
    const wrapped = withCronHealth('synthetic-job', async (req, res) => {
      ran += 1;
      return res.status(200).json({ ok: true });
    });
    const res = fakeRes();
    await wrapped({ url: '/api/cron/synthetic-job', headers: { authorization: `Bearer ${DECOY}`, 'x-forwarded-for': '198.51.100.7' } }, res);
    assert.equal(ran, 0, 'the handler never ran');
    assert.equal(res.statusCode, 401);
    assert.ok(seen.some((u) => u.endsWith('/rpc/fn_security_decoy_record_use')), 'the use was recorded');
  } finally {
    globalThis.fetch = saved.fetch;
    for (const [k, v] of [['NEXT_PUBLIC_SUPABASE_URL', saved.url], ['SUPABASE_SERVICE_ROLE_KEY', saved.key], ['CRON_SECRET', saved.cron]]) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
});

test('wiring: the middleware admin gate and every x-admin-key route refuse a decoy before anything else', () => {
  const mw = readFileSync(join(ROOT, 'middleware.ts'), 'utf8');
  const gate = mw.indexOf('if (!hasAdminSecret) {');
  const check = mw.indexOf('presentsDecoy(', gate);
  const human = mw.indexOf('// No admin secret = must be a human session.', gate);
  assert.ok(gate > 0 && check > gate && check < human, 'the decoy check is the first thing the admin gate does on a missing admin secret');
  for (const f of [
    'promo-campaign', 'magazine', 'magazine-vault', 'show-images', 'digest', 'refetch-images', 'notify-new',
    'fix-images', 'sync-poy', 'magazine-rooms', 'magazine-pdf', 'cleanup-google', 'lifecycle',
  ]) {
    const src = readFileSync(join(ROOT, `pages/api/news/${f}.js`), 'utf8');
    const start = src.indexOf('export default async function handler(req, res) {');
    const firstLine = src.slice(start).split('\n').slice(1).find((l) => l.trim() && !l.trim().startsWith('//'));
    assert.match(firstLine, /if \(await refuseIfDecoy\(req, res, '\/api\/news\//, f);
  }
  const ch = readFileSync(join(ROOT, 'src/lib/cronHealth.js'), 'utf8');
  assert.match(ch, /cronHealthWrapped\(req, res\) \{[\s\S]{0,400}refuseIfDecoy\(req, res,/);
});
});
