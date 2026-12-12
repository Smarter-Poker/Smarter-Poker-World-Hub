/**
 * Authenticator app (Supabase Auth MFA TOTP) as World Hub's second factor
 * (2026-12-11, security wave 2).
 *
 * The gap: World Hub's only second factor was a texted code (defeated by a
 * SIM swap) and it never reached the Supabase token. These cases prove, on
 * the REAL route files, the REAL admin wrapper and the REAL middleware:
 *
 *   1. an aal2 authenticator sign-in is accepted by the admin wrapper and the
 *      edge as a platform admin's second factor, is preferred over the text
 *      code cookies, and is void once the factor row changed after it (the
 *      proof epoch: password change, factor change, Sign Out Everywhere);
 *      the text code proof still works on its own;
 *   2. POST /api/auth/mfa/authenticator: turning the app on (backup codes
 *      generated, hashed at rest, shown once; epoch raised; cookies minted),
 *      the sign-in proof, and removal (a current code or a backup code; the
 *      factor deleted in Supabase Auth; epoch raised; two-factor off only when
 *      the app was the only factor);
 *   3. the text-code routes leave an authenticator-only account alone: no
 *      code is texted to a profile phone that was never its factor, a phone
 *      change does not move it, and turning the text code off beside the app
 *      keeps two-factor on.
 *
 * The cases marked (FAILS before the fix) fail on origin/main:
 *   H2_SOURCE_ROOT=<main tree> API_ROUTE_VM_ROOT=<main tree> \
 *     node --experimental-vm-modules --test __tests__/authenticator-app-second-factor.test.mjs
 *
 * Run: node --experimental-vm-modules --test __tests__/authenticator-app-second-factor.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadSmsStack, loadModule, response, fakeSupabase, strictLimiter } from './helpers/api-route-vm.mjs';
import { ADMIN, BASE_ENV, SIGNING_SECRET, SOURCE_ROOT, fakeReq, loadMiddleware, withEnv } from './helpers/admin-second-factor-harness.mjs';

const proofLib = await import(pathToFileURL(join(SOURCE_ROOT, 'src/lib/adminMfaProof.js')).href);
const wrapperLib = await import(pathToFileURL(join(SOURCE_ROOT, 'src/lib/adminSecondFactor.js')).href);

const NOW = Date.UTC(2026, 11, 11, 20, 0, 0);
const sec = (ms) => Math.floor(ms / 1000);

function claimsFor(sub, { aal = 'aal2', totpAt = NOW - 60_000, extraAmr = [{ method: 'password', timestamp: sec(NOW - 3_600_000) }] } = {}) {
  const amr = [...extraAmr];
  if (totpAt !== null) amr.unshift({ method: 'totp', timestamp: sec(totpAt) });
  return { sub, aal, amr, role: 'authenticated', aud: 'authenticated', exp: sec(NOW + 3_600_000) };
}

/** An unsigned bearer carrying `claims` (the edge only reads them; the handler double verifies). */
function bearerWith(claims) {
  const enc = (v) => Buffer.from(JSON.stringify(v)).toString('base64url');
  return `Bearer ${enc({ alg: 'ES256', typ: 'JWT', kid: 'k1' })}.${enc(claims)}.c2lnbmF0dXJl`;
}

// ------------------------------------------------ 1. the proof itself

test('totpProofFromClaims: only an aal2 TOTP sign-in for this user, inside its window and after the factor last changed', () => {
  const f = proofLib.totpProofFromClaims;
  assert.equal(typeof f, 'function', 'the authenticator proof exists (FAILS before the fix)');
  assert.deepEqual(f(claimsFor(ADMIN), { expectedUserId: ADMIN, now: NOW }), { ok: true, verifiedAt: sec(NOW - 60_000) * 1000 });
  assert.equal(f(claimsFor(ADMIN, { aal: 'aal1' }), { expectedUserId: ADMIN, now: NOW }).ok, false, 'aal1 is not a second factor');
  assert.equal(f(claimsFor(ADMIN, { totpAt: null }), { expectedUserId: ADMIN, now: NOW }).ok, false, 'an aal2 without a totp amr is not this factor');
  assert.equal(f(claimsFor('someone-else'), { expectedUserId: ADMIN, now: NOW }).ok, false, 'another account');
  assert.equal(f(claimsFor(ADMIN), { expectedUserId: '', now: NOW }).ok, false, 'no expected user is refused');
  assert.equal(f(claimsFor(ADMIN, { totpAt: NOW - 13 * 3_600_000 }), { expectedUserId: ADMIN, now: NOW }).code, 'expired');
  assert.equal(f(claimsFor(ADMIN, { totpAt: NOW + 10 * 60_000 }), { expectedUserId: ADMIN, now: NOW }).code, 'future');
  assert.equal(f(claimsFor(ADMIN), { expectedUserId: ADMIN, now: NOW, notBefore: NOW - 1000 }).code, 'superseded', 'verified before the factor changed');
  assert.equal(f(claimsFor(ADMIN), { expectedUserId: ADMIN, now: NOW, notBefore: NaN }).code, 'superseded', 'an unreadable change time is refused');
  assert.equal(f(null, { expectedUserId: ADMIN, now: NOW }).ok, false);
});

// ------------------------------------------------ 1b. the admin wrapper

function wrapperDeps({ claims = null, factor = { enabled: true, proof_epoch: 2, updated_at: new Date(NOW - 86_400_000).toISOString() }, factorThrows = false } = {}) {
  return {
    env: { ...BASE_ENV },
    now: () => NOW,
    verifiedBearerClaims: async () => claims,
    loadFactor: async () => { if (factorThrows) throw new Error('down'); return factor; },
    loadProfile: async () => ({ role: 'god', is_admin: true }),
    loadPolicy: async () => ({ enforce: true }),
    getUser: async () => ({ user: { id: ADMIN } }),
  };
}

async function sessionCookie(epoch = 2, issuedAt = NOW - 60_000) {
  return `mfa_session=${await proofLib.mintMfaProofToken(ADMIN, issuedAt, SIGNING_SECRET, epoch)}`;
}

test('admin wrapper: an authenticator (aal2) sign-in is a platform admin second factor, no text code needed (FAILS before the fix)', async () => {
  await withEnv(BASE_ENV, async () => {
    const r = await wrapperLib.verifyAdminSecondFactor(fakeReq({ method: 'POST' }), ADMIN, wrapperDeps({ claims: claimsFor(ADMIN) }));
    assert.equal(r.ok, true, JSON.stringify(r.body || r));
    assert.equal(r.method, 'authenticator');
    assert.equal(r.trustedDevice, false);

    // Through the whole wrapper, as a route sees it.
    let seen = null;
    const route = wrapperLib.withAdminSecondFactor(async (req, res) => { seen = req.adminSecondFactor; res.status(200).json({ ok: true }); }, {}, wrapperDeps({ claims: claimsFor(ADMIN) }));
    const res = { statusCode: 200, headers: {}, setHeader() {}, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; this.headersSent = true; return this; } };
    await route(fakeReq({ method: 'POST', headers: { authorization: bearerWith(claimsFor(ADMIN)) } }), res);
    assert.equal(res.statusCode, 200);
    assert.equal(seen.kind, 'mfa');
    assert.equal(seen.method, 'authenticator');
  });
});

test('admin wrapper: the authenticator is preferred over the text-code cookie, and the text code still works alone', async () => {
  await withEnv(BASE_ENV, async () => {
    const cookie = await sessionCookie();
    const both = await wrapperLib.verifyAdminSecondFactor(fakeReq({ method: 'POST', headers: { cookie } }), ADMIN, wrapperDeps({ claims: claimsFor(ADMIN) }));
    assert.equal(both.ok, true);
    assert.equal(both.method, 'authenticator', 'preferred when both are present');
    const smsOnly = await wrapperLib.verifyAdminSecondFactor(fakeReq({ method: 'POST', headers: { cookie } }), ADMIN, wrapperDeps({ claims: claimsFor(ADMIN, { aal: 'aal1', totpAt: null }) }));
    assert.equal(smsOnly.ok, true, 'the text code proof keeps working');
    assert.equal(smsOnly.method, 'cookie');
  });
});

test('admin wrapper: an authenticator sign-in made before the factor last changed (epoch raised) is void', async () => {
  await withEnv(BASE_ENV, async () => {
    const changedAfter = { enabled: true, proof_epoch: 3, updated_at: new Date(NOW - 30_000).toISOString() };
    const r = await wrapperLib.verifyAdminSecondFactor(fakeReq({ method: 'POST' }), ADMIN, wrapperDeps({ claims: claimsFor(ADMIN, { totpAt: NOW - 60_000 }), factor: changedAfter }));
    assert.equal(r.ok, false);
    assert.equal(r.status, 403);
    assert.equal(r.body.requiresMfa, true);
    const noStamp = await wrapperLib.verifyAdminSecondFactor(fakeReq({ method: 'POST' }), ADMIN, wrapperDeps({ claims: claimsFor(ADMIN), factor: { enabled: true, proof_epoch: 0 } }));
    assert.equal(noStamp.ok, false, 'a row with no change time cannot prove ordering: refused');
  });
});

test('admin wrapper: aal2 is refused for a turned-off factor, another user, an aal1 token, or an unverifiable token; an unreadable row is 503', async () => {
  await withEnv(BASE_ENV, async () => {
    const req = fakeReq({ method: 'POST' });
    assert.equal((await wrapperLib.verifyAdminSecondFactor(req, ADMIN, wrapperDeps({ claims: claimsFor(ADMIN), factor: { enabled: false, updated_at: new Date(0).toISOString() } }))).ok, false);
    assert.equal((await wrapperLib.verifyAdminSecondFactor(req, ADMIN, wrapperDeps({ claims: claimsFor('22222222-2222-4222-8222-222222222222') }))).ok, false);
    assert.equal((await wrapperLib.verifyAdminSecondFactor(req, ADMIN, wrapperDeps({ claims: claimsFor(ADMIN, { aal: 'aal1' }) }))).ok, false);
    assert.equal((await wrapperLib.verifyAdminSecondFactor(req, ADMIN, wrapperDeps({ claims: null }))).ok, false, 'a token that does not verify gives no claims');
    const down = await wrapperLib.verifyAdminSecondFactor(req, ADMIN, wrapperDeps({ claims: claimsFor(ADMIN), factorThrows: true }));
    assert.equal(down.ok, false);
    assert.equal(down.status, 503);
  });
});

// ------------------------------------------------ 1c. the edge

test('edge: an admin write with an aal2 authenticator bearer and no cookie reaches the handler; aal1 does not (FAILS before the fix)', async () => {
  await withEnv(BASE_ENV, async () => {
    const { call } = await loadMiddleware();
    const fresh = claimsFor(ADMIN, { totpAt: Date.now() - 60_000 });
    fresh.exp = sec(Date.now() + 3_600_000);
    const passed = await call({ path: '/api/admin/execute-sql', method: 'POST', headers: { authorization: bearerWith(fresh) } });
    assert.equal(passed.passed, true, `status ${passed.status} ${JSON.stringify(passed.body)}`);
    const aal1 = await call({ path: '/api/admin/execute-sql', method: 'POST', headers: { authorization: bearerWith({ ...fresh, aal: 'aal1' }) } });
    assert.equal(aal1.passed, false);
    assert.equal(aal1.status, 403);
    const stale = await call({ path: '/api/admin/execute-sql', method: 'POST', headers: { authorization: bearerWith(claimsFor(ADMIN, { totpAt: Date.now() - 13 * 3_600_000 })) } });
    assert.equal(stale.passed, false, 'an authenticator sign-in older than 12 hours is not a proof');
  });
});

// ------------------------------------------------ 2. the route

const USER = '33333333-3333-4333-8333-333333333333';
const EMAIL = 'holder@example.invalid';
const PHONE = '+13125550002';
const sha = (c) => crypto.createHash('sha256').update(c).digest('hex');

function world({ factor = null, apps = [{ id: '44444444-4444-4444-8444-444444444444', factor_type: 'totp', status: 'verified' }], consumable = [] } = {}) {
  const left = new Set(consumable.map((c) => sha(c)));
  return fakeSupabase({
    rpc: {
      check_rate_limit_strict: strictLimiter(),
      fn_consume_mfa_backup_code: async ({ p_hashed_code }) => {
        const ok = left.delete(p_hashed_code);
        return { data: [{ consumed: ok, remaining_count: left.size }], error: null };
      },
    },
    authUsers: { [USER]: { id: USER, email: EMAIL, user_metadata: {} } },
    authFactors: { [USER]: apps },
    tables: {
      sms_otp_codes: [],
      profiles: [{ id: USER, phone: PHONE, phone_verified: true }],
      user_mfa_factors: factor ? [{ id: 'factor-1', user_id: USER, backup_codes: [], ...factor }] : [],
    },
  });
}

async function routes(db, { claims = () => claimsFor(USER, { totpAt: Date.now() - 30_000 }) } = {}) {
  const stack = await loadSmsStack({ env: { NEXT_PUBLIC_SUPABASE_URL: 'https://fixture.invalid' } });
  const common = {
    ...stack.shared,
    supabaseServerClient: { createClient: () => db },
    serverAuth: {
      getServerUserWithFallback: async () => ({ user: { id: USER, email: EMAIL }, error: null }),
      verifySupabaseJwt: async () => claims(),
    },
    apiRateLimit: { applyRateLimit: () => true, LIMITS: {}, applyDurableRateLimit: async () => true },
    apiErrorHandler: { reportApiError() {} },
    mfaSmsCode: stack.mfaSmsCode,
    mfaGate: stack.mfaGate,
  };
  const call = async (path, body) => {
    const route = await loadModule(path, common, stack.context);
    const res = response();
    await route.namespace.default({ method: 'POST', headers: { authorization: 'Bearer local-test-token-0000000000' }, body, socket: {} }, res);
    return res;
  };
  return {
    stack,
    authenticator: (body) => call('pages/api/auth/mfa/authenticator.js', body),
    sendCode: () => call('pages/api/auth/mfa/send-code.js', {}),
    disable: (body) => call('pages/api/auth/mfa/disable.js', body),
    checkTrusted: () => call('pages/api/auth/mfa/check-trusted.js', {}),
    enrolled: (cookie) => stack.mfaGate.namespace.requireMfaEnrolled({ headers: { cookie } }, db, { id: USER }),
  };
}

const row = (db) => db.tables.user_mfa_factors[0];
const cookies = (res) => [].concat(res.headers['Set-Cookie'] || []);
const cookieValue = (res, name) => cookies(res).find((c) => c.startsWith(`${name}=`))?.split(';')[0].slice(name.length + 1);

test('route: turning the app on as the first factor issues one-time backup codes, stores only their hashes, raises the epoch and mints proof cookies (FAILS before the fix)', async () => {
  const db = world();
  const r = await routes(db);
  const res = await r.authenticator({ action: 'activate' });
  assert.equal(res.statusCode, 200, JSON.stringify(res.body));
  assert.equal(res.body.backupCodes.length, 10);
  assert.ok(res.body.backupCodes.every((c) => /^[0-9A-F]{8}$/.test(c)));
  const stored = row(db);
  assert.equal(stored.enabled, true);
  assert.equal(stored.secret, 'totp');
  assert.deepEqual(Array.from(stored.backup_codes), res.body.backupCodes.map(sha), 'stored hashed, never in plain text');
  assert.ok(!JSON.stringify(stored).includes(res.body.backupCodes[0]));
  assert.equal(stored.proof_epoch, 1, 'the (re-)enrolment raised the epoch');
  const session = cookieValue(res, 'mfa_session');
  assert.ok(session && session.split('.').length === 4 && session.split('.')[2] === '1', 'cookie minted at the new epoch');
  assert.equal((await r.enrolled(`mfa_session=${session}`)).ok, true, 'every text-code gate honours the app');
});

test('route: a stale or missing authenticator code cannot turn the app on, mint a proof or remove it', async () => {
  const stale = () => claimsFor(USER, { totpAt: Date.now() - 6 * 60_000 });
  for (const claims of [stale, () => claimsFor(USER, { aal: 'aal1', totpAt: null }), () => null]) {
    const db = world({ factor: { enabled: true, secret: 'totp', proof_epoch: 1, updated_at: new Date(Date.now() - 3_600_000).toISOString() } });
    const r = await routes(db, { claims });
    for (const action of ['proof', 'remove']) {
      const res = await r.authenticator({ action });
      assert.equal(res.statusCode, 403, `${action}: ${JSON.stringify(res.body)}`);
      assert.equal(res.body.requiresAuthenticatorCode, true);
    }
    assert.equal(cookies(await r.authenticator({ action: 'proof' })).length, 0);
    assert.equal(row(db).enabled, true, 'nothing changed');
  }
  const db = world();
  const r = await routes(db, { claims: stale });
  assert.equal((await r.authenticator({ action: 'activate' })).statusCode, 403);
  assert.equal(db.tables.user_mfa_factors.length, 0);
});

test('route: adding the app beside the text code keeps the phone, the backup codes and the epoch', async () => {
  const db = world({ factor: { enabled: true, secret: `sms:${PHONE}`, proof_epoch: 4, backup_codes: ['h1'], updated_at: new Date(Date.now() - 3_600_000).toISOString() } });
  const r = await routes(db);
  const res = await r.authenticator({ action: 'activate' });
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body.backupCodes, []);
  assert.equal(row(db).secret, `sms:${PHONE}`);
  assert.deepEqual(Array.from(row(db).backup_codes), ['h1']);
  assert.equal(row(db).proof_epoch, 4);
  const trusted = await r.checkTrusted();
  assert.deepEqual(trusted.body.methods, { sms: true, authenticator: true, preferred: 'authenticator' });
});

test('route: the sign-in proof needs a code verified after the factor last changed (Sign Out Everywhere / password change)', async () => {
  const changed = new Date(Date.now() - 10_000).toISOString();
  const db = world({ factor: { enabled: true, secret: 'totp', proof_epoch: 2, updated_at: changed } });
  const before = await (await routes(db, { claims: () => claimsFor(USER, { totpAt: Date.now() - 60_000 }) })).authenticator({ action: 'proof' });
  assert.equal(before.statusCode, 403, 'a code from before the change does not mint a proof');
  const after = await (await routes(db, { claims: () => claimsFor(USER, { totpAt: Date.now() - 1_000 }) })).authenticator({ action: 'proof', rememberDevice: true });
  assert.equal(after.statusCode, 200, JSON.stringify(after.body));
  assert.equal(after.body.method, 'authenticator');
  assert.ok(cookieValue(after, 'mfa_trusted_device'), '30-day device trust, as with a text code');
  assert.equal(cookieValue(after, 'mfa_session').split('.')[2], '2');
});

test('route: removing the only factor with a current code deletes it in Supabase Auth, turns two-factor off, raises the epoch and clears cookies', async () => {
  const db = world({ factor: { enabled: true, secret: 'totp', proof_epoch: 1, backup_codes: ['x'], updated_at: new Date(Date.now() - 3_600_000).toISOString() } });
  const r = await routes(db);
  const res = await r.authenticator({ action: 'remove' });
  assert.equal(res.statusCode, 200, JSON.stringify(res.body));
  assert.equal(res.body.twoFactorOff, true);
  assert.equal(db.calls.writes.filter((w) => w.table === 'auth.mfa_factors' && w.op === 'delete').length, 1);
  assert.equal(row(db).enabled, false);
  assert.deepEqual(Array.from(row(db).backup_codes), []);
  assert.equal(row(db).proof_epoch, 2);
  assert.ok(cookies(res).some((c) => c.startsWith('mfa_trusted_device=;') && c.includes('Max-Age=0')));
  assert.equal(r.stack.emails.length, 1, 'the account holder is told');
});

test('route: a lost phone - one backup code removes the app; a used or wrong one does not; the text code stays on', async () => {
  const db = world({ factor: { enabled: true, secret: `sms:${PHONE}`, proof_epoch: 0, updated_at: new Date(Date.now() - 3_600_000).toISOString() }, consumable: ['ABCD1234'] });
  const r = await routes(db, { claims: () => claimsFor(USER, { aal: 'aal1', totpAt: null }) });
  assert.equal((await r.authenticator({ action: 'remove', backupCode: 'FFFF0000' })).statusCode, 400);
  const ok = await r.authenticator({ action: 'remove', backupCode: 'abcd-1234'.replace('-', '') });
  assert.equal(ok.statusCode, 200, JSON.stringify(ok.body));
  assert.equal(ok.body.twoFactorOff, false);
  assert.equal(row(db).enabled, true);
  assert.equal(row(db).secret, `sms:${PHONE}`);
  assert.equal((await r.authenticator({ action: 'remove', backupCode: 'ABCD1234' })).statusCode, 404, 'nothing left to remove');
});

// ------------------------------------------------ 3. the text-code routes

test('text code: an authenticator-only account is never texted at its profile phone (FAILS before the fix)', async () => {
  const db = world({ factor: { enabled: true, secret: 'totp', proof_epoch: 1 } });
  const r = await routes(db);
  const res = await r.sendCode();
  assert.equal(res.statusCode, 409);
  assert.equal(res.body.code, 'AUTHENTICATOR_ONLY');
  assert.equal(r.stack.texts.length, 0, 'no text was sent');
  const standing = await r.stack.sms.readStandingPhoneFactor(db, USER);
  assert.equal(standing.mfaOn, false, 'a phone change does not move an authenticator-only factor');
});

test('text code: turning it off beside the app keeps two-factor on with the app and keeps the backup codes (FAILS before the fix)', async () => {
  const db = world({ factor: { enabled: true, secret: `sms:${PHONE}`, proof_epoch: 0, backup_codes: ['keep'] } });
  const r = await routes(db);
  await r.stack.sms.sendMfaCode(db, PHONE, { userId: USER });
  const res = await r.disable({ code: r.stack.lastCodeTo(PHONE) });
  assert.equal(res.statusCode, 200, JSON.stringify(res.body));
  assert.equal(res.body.twoFactorOn, true);
  assert.equal(row(db).enabled, true);
  assert.equal(row(db).secret, 'totp');
  assert.deepEqual(Array.from(row(db).backup_codes), ['keep']);
  assert.equal(row(db).proof_epoch, 1, 'proofs minted with the text code are void');
});

// ------------------------------------------------ 4. Settings > Account Security

test('settings: the Authenticator App modal enrols (QR + manual key + code), turns two-factor on with the aal2 token and shows the backup codes once; removal needs a current code', async () => {
  const { createRequire } = await import('node:module');
  const { readFileSync } = await import('node:fs');
  const vm = (await import('node:vm')).default;
  const require = createRequire(import.meta.url);
  const React = require('react');
  const ts = require('typescript');
  const { create, act } = require('react-test-renderer');
  const totp = await import(pathToFileURL(join(SOURCE_ROOT, 'src/lib/secondFactor/totp.js')).href);
  const src = readFileSync(join(SOURCE_ROOT, 'src/components/settings/modals/AuthenticatorAppModal.js'), 'utf8');
  const compiled = ts.transpileModule(src, { compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS } }).outputText;
  const mod = { exports: {} };
  vm.runInNewContext(compiled, {
    exports: mod.exports, module: mod, console, setTimeout: () => 1, clearTimeout: () => {}, navigator: {},
    require: (name) => {
      if (name === 'react' || name === 'react/jsx-runtime') return require(name);
      if (name.endsWith('/authUtils')) return { getAccessToken: () => 'aal1-token' };
      if (name.endsWith('/secondFactor/totp')) return totp;
      throw new Error(`unexpected import ${name}`);
    },
  });
  const Modal = mod.exports.default;

  const calls = [];
  const factors = [];
  const mfa = {
    listFactors: async () => ({ data: { all: [...factors] }, error: null }),
    unenroll: async () => ({ data: null, error: null }),
    enroll: async () => ({ data: { id: 'f1', totp: { qr_code: 'data:image/svg+xml;utf-8,<svg fill="#000"></svg>', secret: 'ABCDEFGHIJKLMNOP' } }, error: null }),
    challenge: async () => ({ data: { id: 'c1' }, error: null }),
    verify: async ({ code }) => (code === '123456' ? { data: { access_token: 'aal2-token' }, error: null } : { data: null, error: { message: 'bad' } }),
  };
  const fetchImpl = async (url, init) => {
    calls.push({ url, auth: init.headers.Authorization, body: JSON.parse(init.body) });
    const body = JSON.parse(init.body).action === 'activate' ? { success: true, backupCodes: ['AAAA1111', 'BBBB2222'] } : { success: true, twoFactorOff: true };
    return { ok: true, status: 200, json: async () => body };
  };
  const text = (tree) => JSON.stringify(tree.toJSON());
  const button = (tree, label) => tree.root.findAll((n) => n.type === 'button' && JSON.stringify(n.props.children).includes(label))[0];
  const changes = [];

  let tree;
  await act(async () => { tree = create(React.createElement(Modal, { mfa, fetchImpl, enabled: false, onChanged: (on) => changes.push(on) })); });
  assert.ok(text(tree).includes('Set Up Authenticator App'));
  await act(async () => { button(tree, 'Set Up Authenticator App').props.onClick(); });
  assert.ok(text(tree).includes('ABCD EFGH IJKL MNOP'), 'the manual key, grouped');
  const img = tree.root.findByType('img');
  assert.ok(img.props.src.startsWith('data:image/svg+xml;charset=utf-8,%3Csvg'), 'the QR draws (re-encoded)');
  const input = tree.root.findByType('input');
  await act(async () => { input.props.onChange({ target: { value: '999999' } }); });
  await act(async () => { button(tree, 'Verify And Turn On').props.onClick(); });
  assert.equal(calls.length, 0, 'a wrong code never reaches the server');
  await act(async () => { tree.root.findByType('input').props.onChange({ target: { value: '123456' } }); });
  await act(async () => { button(tree, 'Verify And Turn On').props.onClick(); });
  assert.deepEqual(calls[0], { url: '/api/auth/mfa/authenticator', auth: 'Bearer aal2-token', body: { action: 'activate', rememberDevice: true } });
  assert.ok(text(tree).includes('AAAA1111') && text(tree).includes('Shown Once'), 'backup codes shown once');
  assert.deepEqual(changes, [true]);
  await act(async () => { tree.unmount(); });

  // Removal: needs a current code; the fresh aal2 token goes with it.
  factors.push({ id: 'f1', factor_type: 'totp', status: 'verified' });
  await act(async () => { tree = create(React.createElement(Modal, { mfa, fetchImpl, enabled: true, onChanged: (on) => changes.push(on) })); });
  await act(async () => { button(tree, 'Remove Authenticator App').props.onClick(); });
  await act(async () => { tree.root.findByType('input').props.onChange({ target: { value: '123456' } }); });
  await act(async () => { button(tree, 'Remove').props.onClick(); });
  assert.deepEqual(calls[1], { url: '/api/auth/mfa/authenticator', auth: 'Bearer aal2-token', body: { action: 'remove' } });
  assert.deepEqual(changes, [true, false]);
  await act(async () => { tree.unmount(); });
});
