/**
 * The admin second factor is verified, not looked at (2026-12-08).
 *
 * Review findings F6.1 / F1.3 / F2.4: the edge accepted any cookie shaped
 * `a.<recent number>.b` on admin writes and left the signature "to the
 * handler"; about forty handlers, the SQL console among them, never checked.
 * One copied admin token plus a made-up cookie reached every admin write.
 *
 * These cases run the real middleware.ts, the real wrapper and the real route
 * files (see helpers/admin-second-factor-harness.mjs). The restricted cases
 * fail on the code before the fix:
 *   H2_SOURCE_ROOT=<origin/main checkout> node --experimental-vm-modules --test __tests__/admin-second-factor.test.mjs
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import crypto from 'node:crypto';

import {
  ADMIN,
  ADMIN_ROUTE_SECRET,
  BASE_ENV,
  CRON_SECRET,
  ON_FIXED_SOURCE,
  OTHER,
  ROOT,
  SIGNING_SECRET,
  bearerFor,
  fakeReq,
  fakeRes,
  guardDeps,
  loadMiddleware,
  loadRoute,
  withEnv,
} from './helpers/admin-second-factor-harness.mjs';
import {
  MFA_SESSION_TTL_MS,
  MFA_TRUSTED_DEVICE_TTL_MS,
  constantTimeSecretEquals,
  mintMfaProofToken,
  resolveMfaSigningSecret,
  unverifiedBearerSubject,
  verifyMfaProofCookies,
  verifyMfaProofToken,
} from '../src/lib/adminMfaProof.js';
import {
  _setAdminSecondFactorDepsForTests,
  verifyAdminSecondFactor,
  verifyOperatorSecondFactor,
  withAdminSecondFactor,
} from '../src/lib/adminSecondFactor.js';
import { withOperatorRoute } from '../src/lib/horses/operatorRoute.js';

const NOW = Date.now();
const mint = (userId, issuedAt = NOW, secret = SIGNING_SECRET) => mintMfaProofToken(userId, issuedAt, secret);
/** What an attacker without the signing secret can produce: right shape, wrong signature. */
const forgedShape = (userId = 'a') => `${userId}.${NOW}.b`;
const forgedHex = (userId = ADMIN) => `${userId}.${NOW}.${'ab'.repeat(32)}`;

// ---------------------------------------------------------------- the token

test('the proof format is the one the mint routes sign (node crypto hex hmac)', async () => {
  // Since 2026-12-10 (F2.12) the factor's proof epoch is part of the signed payload.
  const token = await mintMfaProofToken(ADMIN, 1765200000000, SIGNING_SECRET, 3);
  const expected = crypto.createHmac('sha256', SIGNING_SECRET).update(`${ADMIN}.1765200000000.3`).digest('hex');
  assert.equal(token, `${ADMIN}.1765200000000.3.${expected}`);
  assert.equal(await mint(ADMIN, 1765200000000), `${ADMIN}.1765200000000.0.${crypto.createHmac('sha256', SIGNING_SECRET).update(`${ADMIN}.1765200000000.0`).digest('hex')}`);
  // And both mint routes sign through mfaGate's node twin, with the factor's epoch.
  for (const file of ['pages/api/auth/mfa/challenge.js', 'pages/api/auth/mfa/check-trusted.js']) {
    const mintSource = readFileSync(join(ROOT, file), 'utf8');
    assert.match(mintSource, /signMfaProofToken\(user\.id, \w+, secret, proofEpoch\)/, file);
  }
  const gateSource = readFileSync(join(ROOT, 'src/lib/mfaGate.js'), 'utf8');
  assert.match(gateSource, /const payload = `\$\{userId\}\.\$\{issuedAt\}\.\$\{proofEpoch\}`/);
  assert.match(gateSource, /createHmac\('sha256', secret\)\.update\(payload\)\.digest\('hex'\)/);
});

test('a valid proof for the right user is accepted; every other token is refused with its reason', async () => {
  const opts = { secret: SIGNING_SECRET, expectedUserId: ADMIN, ttlMs: MFA_SESSION_TTL_MS, now: NOW };
  assert.deepEqual(await verifyMfaProofToken(await mint(ADMIN), opts), { ok: true, userId: ADMIN, issuedAt: NOW, epoch: 0 });

  const refused = async (token, overrides = {}) => (await verifyMfaProofToken(token, { ...opts, ...overrides })).code;
  assert.equal(await refused(undefined), 'missing');
  assert.equal(await refused(forgedShape()), 'malformed', 'the cookie the old edge check accepted');
  assert.equal(await refused(forgedHex()), 'bad_signature');
  assert.equal(await refused(await mint(ADMIN, NOW, 'another-secret-another-secret-0000')), 'bad_signature');
  assert.equal(await refused(await mint(OTHER)), 'wrong_user', 'a real proof for another account');
  assert.equal(await refused(await mint(ADMIN, NOW - MFA_SESSION_TTL_MS - 1)), 'expired');
  assert.equal(await refused(await mint(ADMIN, NOW + 60 * 60 * 1000)), 'future', 'a future date used to pass the age check');
  assert.equal(await refused(await mint(ADMIN), { secret: '' }), 'not_configured');
  assert.equal(await refused(await mint(ADMIN), { expectedUserId: '' }), 'no_subject', 'no expected user is a refusal, not a wildcard');
  // One flipped character anywhere in the payload breaks the signature.
  const real = await mint(ADMIN);
  assert.equal(await refused(real.replace(String(NOW), String(NOW + 1))), 'bad_signature');
});

test('either cookie satisfies the gate; the trusted device keeps its 30 days and the session its 12 hours', async () => {
  const opts = { secret: SIGNING_SECRET, expectedUserId: ADMIN, now: NOW };
  const oldButTrusted = await mint(ADMIN, NOW - MFA_SESSION_TTL_MS - 60_000);
  assert.equal((await verifyMfaProofCookies({ trustedToken: oldButTrusted }, opts)).trustedDevice, true);
  assert.equal((await verifyMfaProofCookies({ sessionToken: oldButTrusted }, opts)).code, 'expired');
  const tooOld = await mint(ADMIN, NOW - MFA_TRUSTED_DEVICE_TTL_MS - 60_000);
  assert.equal((await verifyMfaProofCookies({ trustedToken: tooOld }, opts)).ok, false);
  assert.equal((await verifyMfaProofCookies({}, opts)).code, 'missing');
  const viaSession = await verifyMfaProofCookies({ sessionToken: await mint(ADMIN), trustedToken: forgedShape() }, opts);
  assert.equal(viaSession.ok, true);
  assert.equal(viaSession.trustedDevice, false);
});

test('the signing secret resolves in the mint order, the service-role key never signs, and nothing configured is a refusal', () => {
  assert.equal(resolveMfaSigningSecret({}), null);
  assert.equal(resolveMfaSigningSecret({ MFA_SESSION_SECRET: 'short' }), null);
  const all = { MFA_SESSION_SECRET: 'm'.repeat(32), SUPABASE_JWT_SECRET: 'j'.repeat(32), SUPABASE_SERVICE_ROLE_KEY: 's'.repeat(32) };
  assert.equal(resolveMfaSigningSecret(all).source, 'MFA_SESSION_SECRET', 'the dedicated secret always wins');
  assert.equal(resolveMfaSigningSecret({ ...all, MFA_SESSION_SECRET: '' }).source, 'SUPABASE_JWT_SECRET');
  assert.equal(
    resolveMfaSigningSecret({ SUPABASE_SERVICE_ROLE_KEY: 's'.repeat(32) }),
    null,
    'a database credential is never a proof signing key (2026-12-10)'
  );
  // The verifier and every mint must agree, or every admin is locked out: they all call the one resolver.
  for (const file of ['pages/api/auth/mfa/challenge.js', 'pages/api/auth/mfa/check-trusted.js', 'src/lib/mfaGate.js', 'middleware.ts']) {
    const source = readFileSync(join(ROOT, file), 'utf8');
    assert.match(source, /resolveMfaSigningSecret\(/, `${file} resolves the signing secret through adminMfaProof.js`);
    assert.doesNotMatch(source, /SECRET\s*\|\|\s*process\.env\.SUPABASE_SERVICE_ROLE_KEY/, `${file} never offers the service-role key as a signing key`);
    assert.doesNotMatch(source, /resolveMfaSigningSecret\(\{[^}]*SERVICE_ROLE/, `${file} never hands the service-role key to the resolver`);
    assert.doesNotMatch(source, /process\.env\.MFA_SESSION_SECRET\s*\|\|/, `${file} keeps no private copy of the order`);
  }
});

test('secret comparison is exact, and empty never equals empty', async () => {
  assert.equal(await constantTimeSecretEquals('abc12345', 'abc12345'), true);
  assert.equal(await constantTimeSecretEquals('abc12345', 'abc12346'), false);
  assert.equal(await constantTimeSecretEquals('abc1234', 'abc12345'), false);
  assert.equal(await constantTimeSecretEquals('', ''), false, 'an unset secret matches nothing');
  assert.equal(await constantTimeSecretEquals(undefined, undefined), false);
  assert.equal(unverifiedBearerSubject(bearerFor(ADMIN)), ADMIN);
  assert.equal(unverifiedBearerSubject('Bearer not-a-jwt-at-all-0123456789'), null);
  assert.equal(unverifiedBearerSubject(undefined), null);
});

// ---------------------------------------------------------------- the edge

async function edgePost(headers) {
  const { call } = await loadMiddleware();
  return call({ path: '/api/admin/execute-sql', method: 'POST', headers });
}

test('edge: a made-up cookie no longer passes an admin write (FAILS on the code before the fix)', async () => {
  await withEnv(BASE_ENV, async () => {
    for (const cookie of [forgedShape(), forgedShape(ADMIN), forgedHex(ADMIN), `a.9999999999999.b`]) {
      const answer = await edgePost({ authorization: bearerFor(ADMIN), cookie: `mfa_session=${cookie}` });
      assert.equal(answer.passed, false, `forged cookie ${cookie} must not reach the handler`);
      assert.equal(answer.status, 403);
      assert.equal(answer.body.requiresMfa, true);
    }
    const trusted = await edgePost({ authorization: bearerFor(ADMIN), cookie: `mfa_trusted_device=${forgedShape()}` });
    assert.equal(trusted.passed, false);
    assert.equal(trusted.status, 403);
  });
});

test('edge: a real proof for the signed-in admin passes; another user\'s proof and an expired one do not', async () => {
  await withEnv(BASE_ENV, async () => {
    const ok = await edgePost({ authorization: bearerFor(ADMIN), cookie: `mfa_session=${await mint(ADMIN)}` });
    assert.equal(ok.passed, true, 'the legitimate admin write reaches the handler');
    const trusted = await edgePost({
      authorization: bearerFor(ADMIN),
      cookie: `mfa_trusted_device=${await mint(ADMIN, NOW - 20 * 24 * 60 * 60 * 1000)}`,
    });
    assert.equal(trusted.passed, true, 'a 20-day-old trusted device still covers the gate');
    if (!ON_FIXED_SOURCE) return; // the cases below are the ones the old check let through
    const other = await edgePost({ authorization: bearerFor(ADMIN), cookie: `mfa_session=${await mint(OTHER)}` });
    assert.equal(other.passed, false, 'a proof signed for another account');
    assert.equal(other.status, 403);
    const future = await edgePost({ authorization: bearerFor(ADMIN), cookie: `mfa_session=${await mint(ADMIN, NOW + 3_600_000)}` });
    assert.equal(future.passed, false, 'a proof dated in the future');
    const notJwt = await edgePost({ authorization: 'Bearer plain-secret-plain-secret-0123', cookie: `mfa_session=${await mint(ADMIN)}` });
    assert.equal(notJwt.passed, false, 'a bearer that names no user cannot borrow a proof');
  });
  await withEnv(BASE_ENV, async () => {
    const expired = await edgePost({
      authorization: bearerFor(ADMIN),
      cookie: `mfa_session=${await mint(ADMIN, NOW - MFA_SESSION_TTL_MS - 60_000)}`,
    });
    assert.equal(expired.passed, false);
    assert.equal(expired.status, 403);
    assert.equal(expired.body.requiresMfa, true);
  });
});

test('edge: a paid training landing is a 307 to the Academy with the same query, and no API path is ever redirected', async () => {
  const { call } = await loadMiddleware();
  const q = '?utm_source=google&utm_medium=cpc&utm_campaign=Learn_Poker&utm_content=ad%201&gclid=AbC-123';
  for (const path of ['/', '/hub', '/hub/training', '/learn']) {
    const res = await call({ path: `${path}${q}` });
    assert.equal(res.status, 307, path);
    assert.equal(res.headers.get('location'), `https://smarter.poker/hub/training/academy${q}`, path);
    assert.equal(res.headers.get('cache-control'), 'private, no-store');
  }
  // A restricted region is still sent on: the Academy is on the jurisdiction allow list.
  assert.equal((await call({ path: `/hub/training${q}`, geo: { country: 'US', region: 'WA' } })).status, 307);
  // The paid query changes nothing on an admin API path: the same refusal with and without it.
  await withEnv(BASE_ENV, async () => {
    const plain = await call({ path: '/api/admin/users', method: 'POST' });
    const tagged = await call({ path: `/api/admin/users${q}`, method: 'POST' });
    assert.equal(plain.passed, false);
    assert.equal(tagged.passed, false);
    assert.equal(tagged.status, plain.status);
    assert.notEqual(tagged.status, 307);
    const read = await call({ path: `/api/admin/users${q}` });
    assert.notEqual(read.status, 307);
    assert.equal(read.headers.get('location'), null);
  });
});

test('edge: no signing secret refuses; the admin route secret and reads behave as before', async () => {
  await withEnv({ ...BASE_ENV, MFA_SESSION_SECRET: undefined, SUPABASE_SERVICE_ROLE_KEY: undefined }, async () => {
    const answer = await edgePost({ authorization: bearerFor(ADMIN), cookie: `mfa_session=${await mint(ADMIN)}` });
    assert.equal(answer.passed, false, 'a missing secret fails closed');
    if (ON_FIXED_SOURCE) assert.equal(answer.status, 503);
  });
  await withEnv(BASE_ENV, async () => {
    const { call } = await loadMiddleware();
    const machine = await call({ path: '/api/admin/execute-sql', method: 'POST', headers: { 'x-admin-secret': ADMIN_ROUTE_SECRET } });
    assert.equal(machine.passed, true, 'the headless caller with the admin route secret is unaffected');
    const wrong = await call({ path: '/api/admin/execute-sql', method: 'POST', headers: { 'x-admin-secret': `${ADMIN_ROUTE_SECRET}x` } });
    assert.equal(wrong.status, 401);
    const read = await call({ path: '/api/admin/cron-health', method: 'GET', headers: { authorization: bearerFor(ADMIN) } });
    assert.equal(read.passed, true, 'a read needs no second factor at the edge');
    const anonymous = await call({ path: '/api/admin/cron-health', method: 'GET' });
    assert.equal(anonymous.status, 401);
    const noCookie = await call({ path: '/api/admin/daily-content', method: 'POST', headers: { authorization: bearerFor(ADMIN) } });
    assert.equal(noCookie.status, 403);
    assert.equal(noCookie.body.requiresMfa, true);
  });
  await withEnv({ ...BASE_ENV, ADMIN_ROUTE_SECRET: undefined }, async () => {
    const { call } = await loadMiddleware();
    const empty = await call({ path: '/api/admin/execute-sql', method: 'POST', headers: { 'x-admin-secret': '' } });
    assert.equal(empty.passed, false, 'an unset admin route secret matches nothing');
  });
});

// ---------------------------------------------------------------- the wrapper

async function runWrapped({ options, deps = guardDeps(), req }) {
  let reached = 0;
  const route = withAdminSecondFactor(async (request, res) => {
    reached += 1;
    return res.status(200).json({ ok: true, seen: request.adminSecondFactor });
  }, options, deps);
  const res = fakeRes();
  await route(req, res);
  return { res, reached, deps };
}

test('wrapper: an admin write needs a proof signed for the verified user', async () => {
  await withEnv(BASE_ENV, async () => {
    const legit = await runWrapped({
      req: fakeReq({ method: 'POST', headers: { authorization: bearerFor(ADMIN), cookie: `mfa_session=${await mint(ADMIN)}` } }),
    });
    assert.equal(legit.res.statusCode, 200);
    assert.equal(legit.reached, 1);
    assert.deepEqual(legit.res.body.seen, { kind: 'mfa', userId: ADMIN, trustedDevice: false, issuedAt: NOW, method: 'cookie' });

    const cases = {
      'forged shape': `mfa_session=${forgedShape(ADMIN)}`,
      'forged hex': `mfa_session=${forgedHex(ADMIN)}`,
      'another user': `mfa_session=${await mint(OTHER)}`,
      'expired': `mfa_session=${await mint(ADMIN, NOW - MFA_SESSION_TTL_MS - 60_000)}`,
      'future': `mfa_trusted_device=${await mint(ADMIN, NOW + 3_600_000)}`,
      'none': '',
    };
    for (const [name, cookie] of Object.entries(cases)) {
      const out = await runWrapped({
        req: fakeReq({ method: 'POST', headers: { authorization: bearerFor(ADMIN), cookie } }),
      });
      assert.equal(out.reached, 0, `${name}: the handler never runs`);
      assert.equal(out.res.statusCode, 403, name);
      assert.equal(out.res.body.requiresMfa, true, name);
      assert.equal(out.res.body.success, false, name);
    }
  });
});

test('wrapper: fails closed on no secret, no session, an unreadable factor and a factor that was turned off', async () => {
  const cookie = `mfa_session=${await mint(ADMIN)}`;
  const post = () => fakeReq({ method: 'POST', headers: { authorization: bearerFor(ADMIN), cookie } });
  await withEnv({ ...BASE_ENV, MFA_SESSION_SECRET: undefined, SUPABASE_SERVICE_ROLE_KEY: undefined }, async () => {
    const out = await runWrapped({ req: post() });
    assert.equal(out.reached, 0);
    assert.equal(out.res.statusCode, 503, 'a missing signing secret is a refusal');
    assert.equal(out.res.body.code, 'mfa_not_configured');
  });
  await withEnv(BASE_ENV, async () => {
    const anonymous = await runWrapped({ req: fakeReq({ method: 'POST', headers: { cookie } }) });
    assert.equal(anonymous.res.statusCode, 401);
    assert.equal(anonymous.reached, 0);

    const unknownBearer = await runWrapped({
      req: fakeReq({ method: 'POST', headers: { authorization: 'Bearer junk-junk-junk-junk-junk-junk', cookie } }),
    });
    assert.equal(unknownBearer.res.statusCode, 401, 'a bearer the session check rejects');

    const unreadable = await runWrapped({ req: post(), deps: guardDeps({ factors: { [ADMIN]: new Error('db down') } }) });
    assert.equal(unreadable.res.statusCode, 503, 'could not tell is not allowed');
    assert.equal(unreadable.reached, 0);

    // F2.12: turning the factor off revokes every outstanding cookie here.
    for (const factors of [{ [ADMIN]: { enabled: false } }, {}]) {
      const revoked = await runWrapped({ req: post(), deps: guardDeps({ factors }) });
      assert.equal(revoked.res.statusCode, 403);
      assert.equal(revoked.res.body.requiresEnrollment, true);
      assert.equal(revoked.reached, 0);
    }

    const throwing = guardDeps();
    throwing.getUser = async () => { throw new Error('auth service down'); };
    const down = await runWrapped({ req: post(), deps: throwing });
    assert.equal(down.res.statusCode, 503);
    assert.equal(down.reached, 0);
  });
});

test('wrapper: machine credentials are header-only, constant-time, and only the ones a route lists', async () => {
  await withEnv(BASE_ENV, async () => {
    const adminSecret = await runWrapped({ req: fakeReq({ method: 'POST', headers: { 'x-admin-secret': ADMIN_ROUTE_SECRET } }) });
    assert.equal(adminSecret.res.statusCode, 200);
    assert.deepEqual(adminSecret.res.body.seen, { kind: 'machine', credential: 'admin-route-secret' });
    assert.equal(adminSecret.deps.calls.getUser, 0);

    const wrong = await runWrapped({ req: fakeReq({ method: 'POST', headers: { 'x-admin-secret': 'nope-nope-nope' } }) });
    assert.equal(wrong.res.statusCode, 401);

    const inQuery = await runWrapped({ req: fakeReq({ method: 'POST', query: { secret: ADMIN_ROUTE_SECRET, key: CRON_SECRET } }) });
    assert.equal(inQuery.res.statusCode, 401, 'a secret in the query string is not a credential');

    const cronNotListed = await runWrapped({ req: fakeReq({ method: 'POST', headers: { authorization: `Bearer ${CRON_SECRET}` } }) });
    assert.equal(cronNotListed.res.statusCode, 401, 'the cron secret opens only routes that list it');

    const cronListed = await runWrapped({
      options: { machine: ['admin-route-secret', 'cron-secret'] },
      req: fakeReq({ method: 'POST', headers: { authorization: `Bearer ${CRON_SECRET}` } }),
    });
    assert.equal(cronListed.res.statusCode, 200);
  });
  await withEnv({ ...BASE_ENV, ADMIN_ROUTE_SECRET: undefined, CRON_SECRET: undefined }, async () => {
    const unset = await runWrapped({
      options: { machine: ['admin-route-secret', 'cron-secret'] },
      req: fakeReq({ method: 'POST', headers: { 'x-admin-secret': '', authorization: 'Bearer undefined' } }),
    });
    assert.equal(unset.res.statusCode, 401, 'an unset secret never authorises "undefined" or empty');
    assert.equal(unset.reached, 0);
  });
});

test('wrapper: only the explicit handler opt-out passes a read untouched; the default (always) requires a verified platform admin on every method', async () => {
  await withEnv(BASE_ENV, async () => {
    // 2026-12-10: the default became 'always'. A read passes untouched only for
    // a route that says adminSession 'handler' (the staff routes pinned in
    // admin-wrapper-requires-the-admin-role.law.test.mjs).
    const read = await runWrapped({ options: { adminSession: 'handler' }, req: fakeReq({ method: 'GET' }) });
    assert.equal(read.res.statusCode, 200, 'the handler keeps its own read authorisation');
    assert.equal(read.deps.calls.getUser, 0);
    const bare = await runWrapped({ req: fakeReq({ method: 'GET' }) });
    assert.equal(bare.res.statusCode, 401, 'with no options an anonymous read is refused by the wrapper');
    assert.equal(bare.reached, 0);

    const options = { adminSession: 'always' };
    const junk = await runWrapped({ options, req: fakeReq({ method: 'GET', headers: { authorization: 'Bearer xxxxxxxxxxxxxxxxxxxxx' } }) });
    assert.equal(junk.res.statusCode, 401, 'a 21-character Authorization header is not a session');
    const player = await runWrapped({ options, req: fakeReq({ method: 'GET', headers: { authorization: bearerFor(OTHER) } }) });
    assert.equal(player.res.statusCode, 403);
    assert.equal(player.reached, 0);
    const admin = await runWrapped({ options, req: fakeReq({ method: 'GET', headers: { authorization: bearerFor(ADMIN) } }) });
    assert.equal(admin.res.statusCode, 200);
    const flagged = await runWrapped({
      options,
      deps: guardDeps({ profiles: { [OTHER]: { role: 'player', is_admin: true } } }),
      req: fakeReq({ method: 'GET', headers: { authorization: bearerFor(OTHER) } }),
    });
    assert.equal(flagged.res.statusCode, 200, 'is_admin is honoured as the other admin routes honour it');
    const unreadable = await runWrapped({
      options,
      deps: guardDeps({ profiles: { [ADMIN]: new Error('db down') } }),
      req: fakeReq({ method: 'GET', headers: { authorization: bearerFor(ADMIN) } }),
    });
    assert.equal(unreadable.res.statusCode, 503);

    const all = await runWrapped({ options: { secondFactor: 'all' }, req: fakeReq({ method: 'GET', headers: { authorization: bearerFor(ADMIN) } }) });
    assert.equal(all.res.statusCode, 403, "secondFactor 'all' asks for the proof on a GET as well");
  });
});

// ---------------------------------------------------------------- the SQL console

function sqlConsoleDoubles({ userId = ADMIN, holdsPermission = true } = {}) {
  const calls = { connections: 0, queries: [], audits: [] };
  const profileDb = {
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { role: 'god' } }) }) }) }),
    rpc: async () => ({ data: null, error: null }),
  };
  class Pool {
    constructor(config) { this.config = config; }
    async connect() {
      calls.connections += 1;
      return {
        async query(text) {
          calls.queries.push(String(text).trim().split('\n')[0]);
          if (/^select 1 as one/i.test(String(text).trim())) return { command: 'SELECT', rowCount: 1, rows: [{ one: 1 }] };
          return { command: 'OK', rowCount: 0, rows: [] };
        },
        release() {},
      };
    }
    async end() {}
  }
  return {
    calls,
    doubles: {
      '../../../src/lib/serverAuth': {
        getServerUserWithFallback: async (req) => (
          req.headers.authorization === bearerFor(userId) ? { user: { id: userId }, error: null } : { user: null, error: 'Invalid Token' }
        ),
      },
      '../../../src/lib/supabaseServerClient': { createClient: () => profileDb },
      pg: { Pool },
      '../../../src/lib/apiErrorHandler': { reportApiError: () => {} },
      '../../../src/lib/apiRateLimit': { applyRateLimit: () => true, LIMITS: { write: {} } },
      '../../../src/lib/horses/operatorAudit.js': { auditOperatorAction: async (...args) => { calls.audits.push(args[2]); return { ok: true }; } },
      '../../../src/lib/horses/operatorGate.js': { operatorHoldsPermission: async () => ({ ok: holdsPermission }) },
    },
    real: ['crypto', '../../../src/lib/horses/apiEnvelope.js', '../../../src/lib/horses/permissions.js'],
  };
}

async function runSqlConsole({ headers, body = { sql: 'select 1 as one' }, doubles = sqlConsoleDoubles() }) {
  _setAdminSecondFactorDepsForTests(guardDeps());
  try {
    const route = await loadRoute('pages/api/admin/execute-sql.js', doubles);
    const res = fakeRes();
    await route.default(fakeReq({ method: 'POST', headers, body }), res);
    return { res, calls: doubles.calls };
  } finally {
    _setAdminSecondFactorDepsForTests(null);
  }
}

const SQL_ENV = { ...BASE_ENV, SUPABASE_DB_PASSWORD: 'unit-test-db-password', POSTGRES_PASSWORD: undefined };

test('SQL console: an enrolled operator with a real proof runs a SELECT and gets rows', async () => {
  await withEnv(SQL_ENV, async () => {
    const { res, calls } = await runSqlConsole({
      headers: { authorization: bearerFor(ADMIN), cookie: `mfa_session=${await mint(ADMIN)}` },
    });
    assert.equal(res.statusCode, 200, JSON.stringify(res.body));
    assert.equal(res.body.success, true);
    assert.deepEqual(res.body.rows, [{ one: 1 }]);
    assert.equal(calls.connections, 1);
    assert.ok(calls.queries.includes('select 1 as one'));
  });
});

test('SQL console: an admin token with a made-up or borrowed cookie runs no SQL (FAILS on the code before the fix)', async () => {
  await withEnv(SQL_ENV, async () => {
    const cookies = [
      `mfa_session=${forgedShape()}`,
      `mfa_session=a.9999999999999.b`,
      `mfa_session=${forgedHex(ADMIN)}`,
      `mfa_session=${await mint(OTHER)}`,
      `mfa_session=${await mint(ADMIN, NOW - MFA_SESSION_TTL_MS - 60_000)}`,
      '',
    ];
    for (const cookie of cookies) {
      const { res, calls } = await runSqlConsole({ headers: { authorization: bearerFor(ADMIN), cookie } });
      assert.equal(res.statusCode, 403, `cookie "${cookie}" -> ${JSON.stringify(res.body)}`);
      assert.equal(res.body.requiresMfa, true);
      assert.equal(calls.connections, 0, 'no database connection is opened');
      assert.deepEqual(calls.queries, [], 'no SQL is executed');
      assert.deepEqual(calls.audits, [], 'nothing is audited as run');
    }
  });
});

test('SQL console: the service-role key is no longer a bearer password, with or without the admin route secret', async () => {
  await withEnv(SQL_ENV, async () => {
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    for (const headers of [
      { authorization: `Bearer ${key}`, cookie: `mfa_session=${forgedShape()}` },
      { authorization: `Bearer ${key}`, 'x-admin-secret': ADMIN_ROUTE_SECRET },
      { 'x-admin-secret': ADMIN_ROUTE_SECRET },
    ]) {
      const { res, calls } = await runSqlConsole({ headers });
      assert.ok([401, 403].includes(res.statusCode), `${JSON.stringify(headers)} -> ${res.statusCode}`);
      assert.equal(calls.connections, 0);
      assert.deepEqual(calls.queries, []);
    }
  });
});

test('SQL console: the permission check still decides after the proof', async () => {
  await withEnv(SQL_ENV, async () => {
    const { res, calls } = await runSqlConsole({
      headers: { authorization: bearerFor(ADMIN), cookie: `mfa_session=${await mint(ADMIN)}` },
      doubles: sqlConsoleDoubles({ holdsPermission: false }),
    });
    assert.equal(res.statusCode, 403);
    assert.equal(calls.connections, 0);
  });
});

test('verifyAdminSecondFactor refuses a missing user id outright', async () => {
  await withEnv(BASE_ENV, async () => {
    const req = fakeReq({ method: 'POST', headers: { cookie: `mfa_session=${await mint(ADMIN)}` } });
    assert.equal((await verifyAdminSecondFactor(req, '', guardDeps())).status, 401);
    assert.equal((await verifyAdminSecondFactor(req, undefined, guardDeps())).ok, false);
    assert.equal((await verifyAdminSecondFactor(req, ADMIN, guardDeps())).ok, true);
  });
});

// ---------------------------------------------------------------- the operator console

function operatorRouteDeps(extra = {}) {
  return {
    LIMITS: { read: {}, write: {}, default: {} },
    applyRateLimit: () => true,
    applyDurableRateLimit: async () => true,
    reportApiError: () => {},
    requireOperator: async (req) => ({ user: { id: ADMIN }, role: 'god', db: {}, requestId: 'r1', permissions: [] }),
    ...extra,
  };
}

async function operatorWrite({ guard = guardDeps(), cookie = '', method = 'POST' } = {}) {
  const deps = operatorRouteDeps({ verifySecondFactor: (req, userId) => verifyOperatorSecondFactor(req, userId, guard) });
  let ran = 0;
  const route = withOperatorRoute(
    { name: 'horses.test', methods: ['GET', 'POST'], permission: 'console.read' },
    async () => { ran += 1; return { done: true }; },
    deps
  );
  const res = fakeRes();
  const warnings = [];
  const realWarn = console.warn;
  console.warn = (...args) => { warnings.push(args.map(String).join(' ')); };
  try {
    await route(fakeReq({ method, headers: { authorization: bearerFor(ADMIN), cookie }, body: {} }), res);
  } finally {
    console.warn = realWarn;
  }
  return { res, ran, warnings };
}

const OPERATOR_ENV = { ...BASE_ENV, HORSES_OPERATOR_REQUIRE_SECOND_FACTOR: undefined };

test('operator console (/api/horses): an ENROLLED operator needs the proof on a write; a read does not', async () => {
  await withEnv(OPERATOR_ENV, async () => {
    const read = await operatorWrite({ method: 'GET' });
    assert.equal(read.res.statusCode, 200);
    assert.equal(read.res.headers['x-second-factor'], undefined);

    const refusals = [forgedShape(ADMIN), forgedHex(ADMIN), await mint(OTHER), await mint(ADMIN, NOW - MFA_SESSION_TTL_MS - 60_000)];
    for (const cookie of ['', ...refusals.map((c) => `mfa_session=${c}`)]) {
      const { res, ran } = await operatorWrite({ cookie });
      assert.equal(res.statusCode, 403, cookie);
      assert.equal(res.body.code, 'mfa_required');
      assert.equal(res.body.requiresMfa, true, 'the signal the console and the admin pages act on');
      assert.equal(res.body.success, false);
      assert.equal(ran, 0, 'the mint, economy or floor handler never runs');
    }

    const ok = await operatorWrite({ cookie: `mfa_trusted_device=${await mint(ADMIN)}` });
    assert.equal(ok.res.statusCode, 200);
    assert.equal(ok.res.body.done, true);
    assert.equal(ok.res.headers['x-second-factor'], undefined, 'a proven write is not marked');
    assert.deepEqual(ok.warnings, []);
  });
});

// An operator who holds a named console permission but is NOT a platform
// god/admin. Since 2026-12-10 (lane W3-B) a platform god/admin is refused
// unenrolled; see __tests__/platform-admin-second-factor-everywhere.test.mjs.
const NAMED_OPERATOR = { [ADMIN]: { role: 'user', is_admin: false } };

test('operator console: an UNENROLLED named-permission operator is allowed and made visible while the switch is off', async () => {
  await withEnv(OPERATOR_ENV, async () => {
    for (const factors of [{}, { [ADMIN]: { enabled: false } }]) {
      // A forged cookie buys nothing either way; the header and the log still say what happened.
      for (const cookie of ['', `mfa_session=${forgedShape(ADMIN)}`]) {
        const { res, ran, warnings } = await operatorWrite({ guard: guardDeps({ factors, profiles: NAMED_OPERATOR }), cookie });
        assert.equal(res.statusCode, 200, JSON.stringify(res.body));
        assert.equal(ran, 1, 'the live-operations write still works');
        assert.equal(res.headers['x-second-factor'], 'not-enrolled');
        assert.equal(warnings.length, 1, 'one log line per request');
        assert.match(warnings[0], new RegExp(`operator ${ADMIN} with no enabled second factor`));
      }
    }
  });
  // Only the exact string 'true' is strict.
  for (const value of ['1', 'TRUE', 'yes', 'on', ' true', '']) {
    await withEnv({ ...OPERATOR_ENV, HORSES_OPERATOR_REQUIRE_SECOND_FACTOR: value }, async () => {
      const { res } = await operatorWrite({ guard: guardDeps({ factors: {}, profiles: NAMED_OPERATOR }) });
      assert.equal(res.statusCode, 200, `"${value}" is not the switch`);
      assert.equal(res.headers['x-second-factor'], 'not-enrolled');
    });
  }
});

test("operator console: HORSES_OPERATOR_REQUIRE_SECOND_FACTOR='true' refuses an unenrolled operator with requiresMfa", async () => {
  await withEnv({ ...OPERATOR_ENV, HORSES_OPERATOR_REQUIRE_SECOND_FACTOR: 'true' }, async () => {
    for (const factors of [{}, { [ADMIN]: { enabled: false } }]) {
      const { res, ran } = await operatorWrite({ guard: guardDeps({ factors }) });
      assert.equal(res.statusCode, 403);
      assert.equal(res.body.requiresMfa, true);
      assert.equal(res.body.requiresEnrollment, true);
      assert.equal(res.body.code, 'mfa_required');
      assert.equal(ran, 0);
      assert.equal(res.headers['x-second-factor'], undefined);
    }
    // Strict mode changes nothing for an enrolled operator: proof in, 200; no proof, 403.
    assert.equal((await operatorWrite({ cookie: `mfa_session=${await mint(ADMIN)}` })).res.statusCode, 200);
    assert.equal((await operatorWrite({})).res.statusCode, 403);
    // And reads stay open.
    assert.equal((await operatorWrite({ guard: guardDeps({ factors: {} }), method: 'GET' })).res.statusCode, 200);
  });
});

test('operator console: a factor that cannot be read is 503, never "not enrolled"', async () => {
  for (const strict of [undefined, 'true']) {
    await withEnv({ ...OPERATOR_ENV, HORSES_OPERATOR_REQUIRE_SECOND_FACTOR: strict }, async () => {
      const guard = guardDeps({ factors: { [ADMIN]: new Error('db down') } });
      for (const cookie of ['', `mfa_session=${await mint(ADMIN)}`]) {
        const { res, ran } = await operatorWrite({ guard, cookie });
        assert.equal(res.statusCode, 503);
        assert.equal(res.body.code, 'mfa_unavailable');
        assert.equal(ran, 0);
        assert.equal(res.headers['x-second-factor'], undefined);
      }
    });
  }
});

test('operator console: a deps object that forgets the check refuses, and production wires the operator rule', async () => {
  await withEnv(OPERATOR_ENV, async () => {
    let ran = 0;
    const route = withOperatorRoute({ name: 'horses.test', methods: ['POST'], permission: 'console.read' }, async () => { ran += 1; return {}; }, operatorRouteDeps());
    const res = fakeRes();
    await route(fakeReq({ method: 'POST', headers: { authorization: bearerFor(ADMIN), cookie: `mfa_session=${await mint(ADMIN)}` }, body: {} }), res);
    assert.equal(res.statusCode, 503);
    assert.equal(ran, 0);
  });
  const source = readFileSync(join(ROOT, 'src/lib/horses/operatorRoute.js'), 'utf8');
  assert.match(source, /import \{ verifyOperatorSecondFactor \} from '\.\.\/adminSecondFactor\.js';/);
  assert.match(source, /verifySecondFactor: \(req, userId\) => verifyOperatorSecondFactor\(req, userId\),/);
  assert.match(source, /if \(method !== 'GET'\) \{[\s\S]{0,400}d\.verifySecondFactor\(req, op\.user\?\.id\)/);
});

test('admin routes do not get the operator allowance: an unenrolled admin is still refused there', async () => {
  await withEnv({ ...OPERATOR_ENV }, async () => {
    const out = await runWrapped({
      deps: guardDeps({ factors: {} }),
      req: fakeReq({ method: 'POST', headers: { authorization: bearerFor(ADMIN), cookie: `mfa_session=${await mint(ADMIN)}` } }),
    });
    assert.equal(out.res.statusCode, 403);
    assert.equal(out.reached, 0);
  });
  const wrapper = readFileSync(join(ROOT, 'src/lib/adminSecondFactor.js'), 'utf8');
  const wrapperBody = wrapper.slice(wrapper.indexOf('export function withAdminSecondFactor('));
  assert.doesNotMatch(wrapperBody, /verifyOperatorSecondFactor|HORSES_STRICT_SWITCH|notEnrolled/, 'the admin wrapper never takes the operator path');
  for (const dir of ['pages/api/admin', 'pages/api/clawbot']) {
    for (const file of readdirSync(join(ROOT, dir), { recursive: true })) {
      if (!String(file).endsWith('.js')) continue;
      assert.doesNotMatch(readFileSync(join(ROOT, dir, String(file)), 'utf8'), /verifyOperatorSecondFactor/, `${dir}/${file}`);
    }
  }
});

test('the /horses console sends a requiresMfa refusal to the challenge through the shared redirect', async () => {
  const hook = readFileSync(join(ROOT, 'src/components/horses/useOperatorFetch.js'), 'utf8');
  assert.match(hook, /import \{ getFreshAccessToken, redirectToMfaChallenge \} from '\.\.\/\.\.\/lib\/authUtils';/);
  assert.match(hook, /if \(res\.status === 403 && body && body\.requiresMfa === true\) \{\s*redirectToMfaChallenge\(\);\s*throw operatorError\(body, res\.status\);/);
  assert.doesNotMatch(hook, /\/auth\/mfa/, 'the console does not carry its own copy of the redirect');
  const auth = readFileSync(join(ROOT, 'src/lib/authUtils.ts'), 'utf8');
  assert.equal((auth.match(/\/auth\/mfa\?stepup=1&next=/g) || []).length, 1, 'the redirect is written once');
  assert.match(auth, /if \(peek && peek\.requiresMfa === true\) redirectToMfaChallenge\(\);/, 'the admin fetch uses the same function');
  assert.match(auth, /const next = encodeURIComponent\(window\.location\.pathname \+ window\.location\.search\);/, 'with a return path');

  // Run the real redirect and the real error builder.
  const { createRequire } = await import('node:module');
  const ts = createRequire(import.meta.url)('typescript');
  const fnSource = auth.slice(auth.indexOf('export function redirectToMfaChallenge'), auth.indexOf('export async function authedFetch'));
  const js = ts.transpileModule(fnSource.replace('export function', 'function'), { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  const assigned = [];
  const windowDouble = { location: { pathname: '/horses', search: '?tab=mint&x=1', assign: (url) => assigned.push(url) } };
  const redirect = new Function('window', `${js}; return redirectToMfaChallenge;`)(windowDouble);
  assert.equal(redirect(), true);
  assert.deepEqual(assigned, ['/auth/mfa?stepup=1&next=%2Fhorses%3Ftab%3Dmint%26x%3D1']);
  const errSource = hook.slice(hook.indexOf('export function operatorError'), hook.indexOf('/**\n * The default deadline'));
  const operatorError = new Function(`${errSource.replace('export function', 'function')}; return operatorError;`)();
  const err = operatorError({ error: 'Second Factor Expired', code: 'mfa_required', requiresMfa: true, requestId: 'r1' }, 403);
  assert.equal(err.requiresMfa, true);
  assert.equal(err.status, 403);
  assert.equal(operatorError({ error: 'Forbidden' }, 403).requiresMfa, undefined);
});
