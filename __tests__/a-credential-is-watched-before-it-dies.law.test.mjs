/**
 * LAW: A CREDENTIAL IS WATCHED BEFORE IT DIES (2026-12-25).
 *
 * The World Hub's VERCEL_TOKEN and Printful token both stopped working and were
 * found by whatever broke next. The daily provider account watch now asks every
 * provider about the credential this deployment holds.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  askProviders,
  credentialAlerts,
  CREDENTIALS,
  evaluateExpiryLeadTime,
  EXPIRING_SOON_DAYS,
  parseJwtExpMs,
  runCredentialWatch,
} from '../src/lib/security/credentialWatch.mjs';
import { runProviderAccountWatch } from '../src/lib/security/providerAccountWatch.mjs';

const NOW = Date.parse('2026-12-25T18:00:00Z');
const DAY = 86_400_000;
const SECRET = 'value-that-must-never-leave';
const ENV = {
  ...Object.fromEntries(Object.keys(CREDENTIALS).map((n) => [n, `${SECRET}-${n}`])),
  TWILIO_ACCOUNT_SID: 'AC1', NEXT_PUBLIC_SUPABASE_URL: 'https://db.example', SUPABASE_SERVICE_ROLE_KEY: `${SECRET}-db`,
};
const json = (status, body, headers = {}) => new Response(JSON.stringify(body), { status, headers });
const ask = async (name, answer, env = {}) => (await askProviders({ env: { [name]: SECRET, ...env }, now: NOW, confirmMs: 0, fetchImpl: async (...a) => answer(...a) }))[0];

test('each answer is read as what it means', async () => {
  assert.equal((await ask('PRINTFUL_API_TOKEN', () => json(200, {}))).verdict, 'accepted');
  assert.equal((await ask('PRINTFUL_API_TOKEN', () => json(401, {}))).verdict, 'rejected');
  assert.equal((await ask('STRIPE_SECRET_KEY', () => json(403, {}))).verdict, 'accepted', 'a limited key is alive');
  for (const status of [429, 500, 503]) assert.equal((await ask('PRINTFUL_API_TOKEN', () => json(status, {}))).verdict, 'unknown');
  assert.equal((await ask('XAI_API_KEY', () => { throw new Error(SECRET); })).verdict, 'unknown');
  assert.equal((await ask('RESEND_API_KEY', () => json(401, { name: 'restricted_api_key' }))).verdict, 'accepted', 'a send-only key is alive');
  assert.equal((await ask('RESEND_API_KEY', () => json(401, { name: 'invalid_api_key' }))).verdict, 'rejected');
  assert.equal((await ask('VERCEL_TOKEN', () => json(403, { error: { code: 'forbidden', invalidToken: true } }))).verdict, 'rejected');
  assert.equal((await ask('VERCEL_TOKEN', () => json(403, { error: { code: 'forbidden' } }))).verdict, 'unknown');
});

test('one refusal is asked again before it counts', async () => {
  const answers = [json(401, {}), json(200, {})];
  assert.equal((await ask('PRINTFUL_API_TOKEN', () => answers.shift())).verdict, 'accepted');
});

test('an end within 14 days is said while there is time', async () => {
  const vercel = (at) => ask('VERCEL_TOKEN', () => json(200, { token: { id: 't1', expiresAt: at } }));
  assert.equal((await vercel(NOW + 14 * DAY)).verdict, 'expiring');
  assert.equal((await vercel(NOW + 15 * DAY)).verdict, 'accepted');
  assert.equal((await vercel(undefined)).verdict, 'accepted', 'a token with no end');
  for (const [header, expected] of [['2027-01-05 05:00:00 UTC', 'expiring'], ['2027-01-05 05:00:00 -0600', 'expiring'], ['2027-06-01 05:00:00 UTC', 'accepted'], ['', 'accepted']]) {
    assert.equal((await ask('GH_PAT', () => json(200, {}, header ? { 'github-authentication-token-expiration': header } : {}))).verdict, expected, header);
  }
});

test('one credential is one alert, the same one every day, and it closes itself', () => {
  const livePrintfulEnv = { PRINTFUL_AUTO_CONFIRM: 'true' };
  const at = (verdict, open = new Set(), extra = {}, env = livePrintfulEnv) => credentialAlerts([{ name: 'PRINTFUL_API_TOKEN', provider: 'printful', verdict, status: 401, ...extra }], open, env);
  const [first] = at('rejected');
  assert.deepEqual([first.status, first.payload.problem_key, first.payload.state], ['firing', 'credential:world-hub:PRINTFUL_API_TOKEN', 'rejected']);
  assert.deepEqual(at('rejected'), [first], 'nothing in it changes from day to day');
  const [ending] = at('expiring', new Set(), { expiresAt: NOW + 3 * DAY });
  assert.deepEqual([ending.event_key, ending.payload.problem_key], [first.event_key, first.payload.problem_key]);
  assert.match(ending.payload.summary, /expires on 2026-12-28/);
  assert.deepEqual([first.severity, ending.severity], ['critical', 'warning']);
  const [parkedPrintful] = at('rejected', new Set(), {}, { PRINTFUL_AUTO_CONFIRM: 'false' });
  assert.equal(parkedPrintful.severity, 'warning', 'parked Printful fulfillment must not page as critical');
  const dead = (name) => credentialAlerts([{ name, provider: CREDENTIALS[name].provider, verdict: 'rejected', status: 401 }], new Set(), livePrintfulEnv)[0].severity;
  for (const name of ['STRIPE_SECRET_KEY', 'PRINTFUL_API_TOKEN', 'RESEND_API_KEY', 'TWILIO_AUTH_TOKEN', 'GH_PAT']) assert.equal(dead(name), 'critical', name);
  for (const name of ['VERCEL_TOKEN', 'ANTHROPIC_API_KEY', 'XAI_API_KEY']) assert.equal(dead(name), 'warning', name);
  const [closed] = at('accepted', new Set([first.payload.problem_key]));
  assert.deepEqual([closed.status, closed.event_key], ['resolved', first.event_key]);
  assert.deepEqual(at('accepted'), [], 'a healthy credential writes nothing');
  assert.deepEqual(at('unknown', new Set([first.payload.problem_key])), [], 'silence neither opens nor closes');
});

function world({ dead = [], open = [] } = {}) {
  const seen = []; const recorded = [];
  return { seen, recorded, fetchImpl: async (url, init = {}) => {
    const u = String(url); seen.push({ url: u, headers: init.headers ?? {} });
    if (u.includes('/operational_alert_events?')) return json(200, open.map((problem_key) => ({ problem_key })));
    if (u.endsWith('/fn_record_operational_alerts')) { const e = JSON.parse(init.body).p_events; recorded.push(...e); return json(200, e.map((_, i) => i)); }
    if (u.startsWith('https://db.example/')) return json(200, u.endsWith('_roles') ? [] : { run_id: 1 });
    if (dead.some((d) => u.includes(d))) return json(u.includes('vercel') ? 403 : 401, { error: { invalidToken: true, message: SECRET } });
    return json(200, u.endsWith('/tokens/current') ? { token: { id: 'own' } } : {});
  } };
}

test('each key is sent only to the provider that issued it, in a header, and no value comes back', async () => {
  const w = world({ dead: ['api.printful.com'] });
  const result = await runCredentialWatch({ env: ENV, now: NOW, confirmMs: 0, fetchImpl: w.fetchImpl, supabase: { url: 'https://db.example', key: 'k' }, record: async (e) => { w.recorded.push(...e); return e; } });
  for (const { url, headers } of w.seen) {
    assert.doesNotMatch(url, new RegExp(SECRET));
    const sent = JSON.stringify(headers) + Buffer.from(String(headers.Authorization ?? '').replace('Basic ', ''), 'base64').toString();
    const name = Object.keys(CREDENTIALS).filter((n) => sent.includes(`${SECRET}-${n}`));
    for (const n of name) assert.ok(new URL(url).hostname.includes(n === 'XAI_API_KEY' ? 'x.ai' : CREDENTIALS[n].provider), `${n} went to ${url}`);
  }
  assert.deepEqual(w.recorded.map((e) => e.payload.variable), ['PRINTFUL_API_TOKEN']);
  assert.doesNotMatch(JSON.stringify([result, w.recorded]), new RegExp(SECRET));
});

test('the daily watch runs it, and a dead credential is one alert, not two', async () => {
  const w = world({ dead: ['api.vercel.com'], open: ['credential:world-hub:GH_PAT'] });
  const { credentials } = await runProviderAccountWatch({ env: ENV, now: NOW, confirmMs: 0, fetchImpl: w.fetchImpl });
  assert.equal(credentials.answers.find((a) => a.name === 'VERCEL_TOKEN').verdict, 'rejected');
  assert.deepEqual(w.recorded.filter((e) => e.payload.provider === 'vercel').map((e) => e.alertname), ['CredentialNeedsRenewal']);
  assert.deepEqual(w.recorded.filter((e) => e.status === 'resolved').map((e) => e.payload.variable), ['GH_PAT']);
  assert.match(readFileSync(new URL('../scripts/openclaw-cron-dispatcher.py', import.meta.url), 'utf8'), /'\/api\/internal\/provider-account-watch', +dict\(hour=/, 'and it is still scheduled once a day');
});

test('every credential asked about is one the application uses', () => {
  const own = /^src\/lib\/security\/(credentialWatch|providerAccountWatch)\.mjs$/;
  for (const name of Object.keys(CREDENTIALS)) {
    if (name === 'GH_PAT') continue; // the provider account watch itself reads GitHub with it
    const users = execFileSync('git', ['grep', '-lw', name, '--', 'pages', 'src'], { encoding: 'utf8' }).trim().split('\n').filter((f) => !own.test(f));
    assert.ok(users.length, `${name} is asked about and nothing uses it`);
  }
});

function makeJwtWithExp(expSec) {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(JSON.stringify({ sub: 'svc', exp: expSec })).toString('base64url');
  return `${header}.${payload}.sig`;
}

test('proactive 14-day expiring_soon evaluation handles JWT exp claims, explicit metadata, and never downgrades rejected credentials', async () => {
  assert.equal(EXPIRING_SOON_DAYS, 14);
  const expIn5DaysSec = Math.floor((NOW + 5 * DAY) / 1000);
  const expIn30DaysSec = Math.floor((NOW + 30 * DAY) / 1000);
  const jwtSoon = makeJwtWithExp(expIn5DaysSec);
  const jwtLater = makeJwtWithExp(expIn30DaysSec);

  assert.equal(parseJwtExpMs(jwtSoon), expIn5DaysSec * 1000);
  assert.equal(parseJwtExpMs('not-a-jwt'), null);

  // JWT expiring within 14 days emits warning-level expiring_soon verdict.
  const [soonRes] = await askProviders({
    env: { PRINTFUL_API_TOKEN: jwtSoon },
    now: NOW,
    confirmMs: 0,
    fetchImpl: async () => json(200, {}),
  });
  assert.equal(soonRes.verdict, 'expiring');
  assert.equal(soonRes.expiryStatus, 'expiring_soon');
  assert.equal(soonRes.daysRemaining, 5);
  const [soonAlert] = credentialAlerts([soonRes], new Set(), { PRINTFUL_AUTO_CONFIRM: 'true' });
  assert.equal(soonAlert.severity, 'warning');
  assert.equal(soonAlert.payload.expiry_status, 'expiring_soon');

  // JWT expiring in 30 days stays accepted/ok.
  const [laterRes] = await askProviders({
    env: { PRINTFUL_API_TOKEN: jwtLater },
    now: NOW,
    confirmMs: 0,
    fetchImpl: async () => json(200, {}),
  });
  assert.equal(laterRes.verdict, 'accepted');
  assert.equal(laterRes.expiryStatus, 'ok');

  // Explicit expiresAt metadata within 14 days triggers expiring_soon.
  const [metaRes] = await askProviders({
    env: { ANTHROPIC_API_KEY: SECRET },
    now: NOW,
    confirmMs: 0,
    metadataByName: { ANTHROPIC_API_KEY: { expiresAt: new Date(NOW + 7 * DAY).toISOString() } },
    fetchImpl: async () => json(200, {}),
  });
  assert.equal(metaRes.verdict, 'expiring');
  assert.equal(metaRes.expiryStatus, 'expiring_soon');

  // Already-rejected (401/403) credential is NEVER downgraded to expiring_soon even if JWT exp is within 14 days.
  const [rejectedRes] = await askProviders({
    env: { PRINTFUL_API_TOKEN: jwtSoon },
    now: NOW,
    confirmMs: 0,
    fetchImpl: async () => json(401, {}),
  });
  assert.equal(rejectedRes.verdict, 'rejected');
  assert.deepEqual(
    evaluateExpiryLeadTime({ verdict: 'rejected', expiresAt: NOW + 2 * DAY, now: NOW }),
    { verdict: 'rejected', expiryStatus: 'rejected', daysRemaining: null },
  );
  const [rejectedAlert] = credentialAlerts([rejectedRes], new Set(), { PRINTFUL_AUTO_CONFIRM: 'true' });
  assert.equal(rejectedAlert.severity, 'critical');
  assert.equal(rejectedAlert.payload.state, 'rejected');
});
