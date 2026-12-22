import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

import {
  EMAIL_CODE_TTL_MS,
  EMAIL_CODE_MAX_ATTEMPTS,
  EMAIL_CODE_RESEND_COOLDOWN_MS,
  generateSixDigitEmailCode,
  normalizeSixDigitEmailCode,
  hashEmailVerifyCode,
  verifyEmailVerifyCodeHash,
  maskEmailAddress,
} from '../src/lib/email/emailVerifyCode.mjs';
import {
  ensureDeviceIdCookie,
  readDeviceIdFromRequest,
} from '../src/lib/acquisition/deviceIdCookie.mjs';
import { isDisposableEmail } from '../src/lib/antiAbuse.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const ts = require('typescript');

/**
 * Compile and load the real `pages/api/email/verify-code.js` route handler
 * inside an isolated VM with controllable Supabase + helper doubles so every
 * security invariant (auth, attempt increment before compare, lockout, expiry,
 * cooldown, typo-fix bypass + disposable block + lead re-match, sp_did device
 * forwarding, and valid-code payout) is executed end to end.
 */
function loadVerifyCodeHandler({
  supabase,
  sendEmailVerificationImpl,
  attemptPayoutImpl,
  seedOfferImpl,
  resolveOfferImpl,
  lookupNextTournamentImpl,
  lookupAndMatchLeadIdImpl,
  countDurableImpl,
} = {}) {
  const src = fs.readFileSync(path.join(ROOT, 'pages/api/email/verify-code.js'), 'utf8');
  const transpiled = ts.transpileModule(src, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  }).outputText;

  const stubModules = {
    '../../../src/lib/server/serviceRoleKey': {
      requireServiceRoleKey: () => 'test-service-role-key',
      sendServiceKeyMissing: () => false,
    },
    '../../../src/lib/supabaseServerClient': {
      createClient: () => supabase,
    },
    '../../../src/lib/apiRateLimit': {
      applyRateLimit: () => true,
      LIMITS: { read: {}, write: {} },
    },
    '../../../src/lib/security/frontDoorGate.mjs': {
      countDurable: countDurableImpl || (async () => 'ok'),
    },
    '../../../src/lib/security/crossServerCaps.mjs': {
      emailCodeSendLimit: (uid) => ({ key: `email-code:${uid}`, limit: 10, windowSeconds: 3600 }),
    },
    '../../../src/lib/apiErrorHandler': {
      reportApiError: () => {},
    },
    '../../../src/lib/antiAbuse': {
      isDisposableEmail,
    },
    '../../../src/lib/email/sendEmailVerification.mjs': {
      sendEmailVerification: sendEmailVerificationImpl || (async () => ({ ok: true })),
    },
    '../../../src/lib/email/emailVerifyCode.mjs': {
      EMAIL_CODE_TTL_MS,
      EMAIL_CODE_MAX_ATTEMPTS,
      EMAIL_CODE_RESEND_COOLDOWN_MS,
      generateSixDigitEmailCode,
      normalizeSixDigitEmailCode,
      hashEmailVerifyCode,
      verifyEmailVerifyCodeHash,
      maskEmailAddress,
    },
    '../../../src/lib/acquisition/kingsClubAdOfferPayout.mjs': {
      resolveUserKingsClubAdOffer: resolveOfferImpl || (async () => null),
      seedKingsClubAdOffer: seedOfferImpl || (async () => ({ seeded: false })),
      attemptKingsClubAdOfferAutoPayout: attemptPayoutImpl || (async () => ({
        attempted: true,
        success: true,
        status: 'auto_issued',
        offerType: 'chips25',
        amount: 25,
        playUrl: '/hub/club-arena/?welcome=chips',
      })),
      lookupNextKingsClub35Tournament: lookupNextTournamentImpl || (async () => null),
    },
    '../../../src/lib/acquisition/deviceIdCookie.mjs': {
      readDeviceIdFromRequest,
      ensureDeviceIdCookie,
    },
    '../../../src/lib/meta/capiReceipts.mjs': {
      lookupAndMatchLeadId: lookupAndMatchLeadIdImpl || (async () => ''),
    },
  };

  const mod = { exports: {} };
  const sandbox = {
    module: mod,
    exports: mod.exports,
    require: (id) => {
      if (Object.prototype.hasOwnProperty.call(stubModules, id)) return stubModules[id];
      return require(id);
    },
    process: { ...process, env: { ...process.env, EMAIL_VERIFY_SECRET: 'test-verify-code-secret-32chars!' } },
    console,
    Date,
    Math,
    Number,
    String,
    Boolean,
    Array,
    Object,
    Promise,
    Set,
    Map,
    RegExp,
    Error,
    Buffer,
    setTimeout,
    clearTimeout,
  };
  vm.runInNewContext(transpiled, sandbox, { filename: 'pages/api/email/verify-code.js' });
  return mod.exports.default;
}

function makeRes() {
  const headers = {};
  const res = {
    statusCode: 200,
    body: null,
    headersSent: false,
    setHeader(k, v) { headers[k.toLowerCase()] = v; },
    getHeader(k) { return headers[k.toLowerCase()]; },
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.body = payload; this.headersSent = true; return this; },
  };
  return res;
}

function createFakeDb({
  user = { id: '11111111-1111-4111-8111-111111111111', email: 'player@gmail.com', app_metadata: {}, email_confirmed_at: null },
  profile = { id: '11111111-1111-4111-8111-111111111111', username: 'RiverShark', phone_verified: true, email_verified: false },
  offerRow = null,
  clubMemberRow = { club_id: 'a41434bb-8d0c-400a-8f0d-e8b3d65afed4', status: 'active', is_active: true },
} = {}) {
  const state = {
    user: user ? { ...user } : null,
    profile: profile ? { ...profile } : null,
    offerRow: offerRow ? { ...offerRow } : null,
    clubMemberRow: clubMemberRow ? { ...clubMemberRow } : null,
    updates: [],
    authUpdates: [],
  };

  const supabase = {
    state,
    auth: {
      async getUser(token) {
        if (!token || token === 'bad-token' || !state.user) {
          return { data: { user: null }, error: { message: 'invalid token' } };
        }
        return { data: { user: state.user }, error: null };
      },
      admin: {
        async updateUserById(uid, patch) {
          state.authUpdates.push({ uid, patch });
          if (patch.email) state.user.email = patch.email;
          if (patch.email_confirm === true) state.user.email_confirmed_at = new Date().toISOString();
          return { data: { user: state.user }, error: null };
        },
      },
    },
    from(table) {
      let pendingUpdate = null;
      const chain = {
        select() { return chain; },
        eq() { return chain; },
        update(patch) {
          pendingUpdate = patch;
          state.updates.push({ table, patch });
          if (table === 'club_invite_promo_offers' && state.offerRow) {
            Object.assign(state.offerRow, patch);
          }
          if (table === 'profiles' && state.profile) {
            Object.assign(state.profile, patch);
          }
          return chain;
        },
        async maybeSingle() {
          if (table === 'profiles') return { data: state.profile, error: null };
          if (table === 'club_invite_promo_offers') return { data: state.offerRow, error: null };
          if (table === 'club_members') return { data: state.clubMemberRow, error: null };
          return { data: null, error: null };
        },
        then(resolve) {
          if (pendingUpdate && table === 'profiles') {
            return resolve({ data: [{ id: state.profile?.id }], error: null });
          }
          return resolve({ data: [], error: null });
        },
      };
      return chain;
    },
  };

  return supabase;
}

test('verify-code route refuses unauthenticated callers with 401', async () => {
  const db = createFakeDb();
  const handler = loadVerifyCodeHandler({ supabase: db });
  const res = makeRes();
  await handler({ method: 'GET', headers: {}, socket: {} }, res);
  assert.equal(res.statusCode, 401);
  assert.equal(res.body.ok, false);
});

test('verify-code GET derives needsAlias/needsClubJoin from LIVE state (ignoring stale hold_reason) and auto-unlocks ready players', async () => {
  // 1. Placeholder username + no club membership => needsAlias: true, needsClubJoin: true
  const dbPlaceholder = createFakeDb({
    profile: { id: '11111111-1111-4111-8111-111111111111', username: 'Player95c2123d1', phone_verified: true, email_verified: true },
    clubMemberRow: null,
    offerRow: {
      offer_type: 'chips25',
      status: 'pending',
      amount: 25,
      hold_reason: 'waiting_alias',
      email_code_sent_at: null,
      email_bounce_reason: null,
    },
  });
  const h1 = loadVerifyCodeHandler({ supabase: dbPlaceholder });
  const res1 = makeRes();
  await h1({ method: 'GET', headers: { authorization: 'Bearer valid-jwt' }, socket: {} }, res1);
  assert.equal(res1.statusCode, 200);
  assert.equal(res1.body.needsAlias, true);
  assert.equal(res1.body.needsClubJoin, true);

  // 2. Real alias ("Felted84") + active KINGS CLUB member with STALE hold_reason='waiting_alias'
  //    => needsAlias: false, needsClubJoin: false (never misleads player with stale hold_reason!)
  const dbStaleHold = createFakeDb({
    profile: { id: '11111111-1111-4111-8111-111111111111', username: 'Felted84', phone_verified: true, email_verified: false },
    clubMemberRow: { club_id: 'a41434bb-8d0c-400a-8f0d-e8b3d65afed4', status: 'active', is_active: true },
    offerRow: {
      offer_type: 'chips25',
      status: 'pending',
      amount: 25,
      hold_reason: 'waiting_alias',
      email_code_sent_at: null,
      email_bounce_reason: null,
    },
  });
  const h2 = loadVerifyCodeHandler({ supabase: dbStaleHold });
  const res2 = makeRes();
  await h2({ method: 'GET', headers: { authorization: 'Bearer valid-jwt' }, socket: {} }, res2);
  assert.equal(res2.statusCode, 200);
  assert.equal(res2.body.needsAlias, false);
  assert.equal(res2.body.needsClubJoin, false);
  assert.ok(res2.getHeader('set-cookie'), 'GET /api/email/verify-code must stamp sp_did cookie');

  // 3. Dual-verified player who just cleared alias/club-join => GET auto-releases offer immediately!
  const autoPayoutCalls = [];
  const dbReady = createFakeDb({
    profile: { id: '11111111-1111-4111-8111-111111111111', username: 'Felted84', phone_verified: true, email_verified: true },
    clubMemberRow: { club_id: 'a41434bb-8d0c-400a-8f0d-e8b3d65afed4', status: 'active', is_active: true },
    offerRow: {
      offer_type: 'chips25',
      status: 'pending',
      amount: 25,
      hold_reason: 'waiting_alias',
      email_code_sent_at: null,
      email_bounce_reason: null,
    },
  });
  const h3 = loadVerifyCodeHandler({
    supabase: dbReady,
    attemptPayoutImpl: async (_sb, args) => {
      autoPayoutCalls.push(args);
      return { attempted: true, success: true, status: 'auto_issued', offerType: 'chips25', amount: 25, playUrl: '/hub/club-arena/?welcome=chips' };
    },
  });
  const res3 = makeRes();
  await h3({ method: 'GET', headers: { authorization: 'Bearer valid-jwt' }, socket: {} }, res3);
  assert.equal(res3.statusCode, 200);
  assert.equal(autoPayoutCalls.length, 1);
  assert.equal(res3.body.autoUnlocked, true);
  assert.equal(res3.body.offer.status, 'auto_issued');
});

test('verify-code POST increments attempts BEFORE comparison, rejects expired codes, and locks out at 5 attempts', async () => {
  const prevSecret = process.env.EMAIL_VERIFY_SECRET;
  process.env.EMAIL_VERIFY_SECRET = 'test-verify-code-secret-32chars!';
  try {
    const uid = '11111111-1111-4111-8111-111111111111';
    const goodHash = hashEmailVerifyCode({ userId: uid, email: 'player@gmail.com', code: '482910' });

    // Wrong guess increments attempts before compare
    const db1 = createFakeDb({
      offerRow: {
        offer_type: 'chips25',
        status: 'pending',
        email_code_hash: goodHash,
        email_code_expires_at: new Date(Date.now() + 600_000).toISOString(),
        email_code_attempts: 2,
      },
    });
    const h1 = loadVerifyCodeHandler({ supabase: db1 });
    const res1 = makeRes();
    await h1({
      method: 'POST',
      headers: { authorization: 'Bearer valid-jwt' },
      body: { action: 'verify_code', code: '000000' },
      socket: {},
    }, res1);
    assert.equal(res1.statusCode, 400);
    assert.equal(res1.body.invalid, true);
    assert.equal(res1.body.remainingAttempts, 2);
    assert.equal(db1.state.offerRow.email_code_attempts, 3);

    // 5-attempt lockout returns 429
    const db2 = createFakeDb({
      offerRow: {
        offer_type: 'chips25',
        status: 'pending',
        email_code_hash: goodHash,
        email_code_expires_at: new Date(Date.now() + 600_000).toISOString(),
        email_code_attempts: EMAIL_CODE_MAX_ATTEMPTS,
      },
    });
    const h2 = loadVerifyCodeHandler({ supabase: db2 });
    const res2 = makeRes();
    await h2({
      method: 'POST',
      headers: { authorization: 'Bearer valid-jwt' },
      body: { action: 'verify_code', code: '482910' },
      socket: {},
    }, res2);
    assert.equal(res2.statusCode, 429);
    assert.equal(res2.body.tooManyAttempts, true);

    // Expired code returns 400 expired: true
    const db3 = createFakeDb({
      offerRow: {
        offer_type: 'chips25',
        status: 'pending',
        email_code_hash: goodHash,
        email_code_expires_at: new Date(Date.now() - 1000).toISOString(),
        email_code_attempts: 0,
      },
    });
    const h3 = loadVerifyCodeHandler({ supabase: db3 });
    const res3 = makeRes();
    await h3({
      method: 'POST',
      headers: { authorization: 'Bearer valid-jwt' },
      body: { action: 'verify_code', code: '482910' },
      socket: {},
    }, res3);
    assert.equal(res3.statusCode, 400);
    assert.equal(res3.body.expired, true);
  } finally {
    if (prevSecret === undefined) delete process.env.EMAIL_VERIFY_SECRET;
    else process.env.EMAIL_VERIFY_SECRET = prevSecret;
  }
});

test('verify-code POST resend enforces 60s cooldown, blocks disposable/verified email changes, and re-matches lead on typo fix', async () => {
  const prevSecret = process.env.EMAIL_VERIFY_SECRET;
  process.env.EMAIL_VERIFY_SECRET = 'test-verify-code-secret-32chars!';
  try {
    const sentEmails = [];
    const leadMatches = [];

    // 60s cooldown blocks plain resend
    const db1 = createFakeDb({
      offerRow: {
        offer_type: 'ticket35',
        status: 'pending',
        email_code_sent_at: new Date(Date.now() - 15_000).toISOString(),
        email_bounce_reason: 'bounced',
      },
    });
    const h1 = loadVerifyCodeHandler({
      supabase: db1,
      sendEmailVerificationImpl: async (args) => { sentEmails.push(args); return { ok: true }; },
      lookupAndMatchLeadIdImpl: async (_sb, args) => { leadMatches.push(args); return 'lead-1'; },
    });
    const resCool = makeRes();
    await h1({
      method: 'POST',
      headers: { authorization: 'Bearer valid-jwt' },
      body: { action: 'resend' },
      socket: {},
    }, resCool);
    assert.equal(resCool.statusCode, 429);
    assert.ok(resCool.body.retryAfter > 0);

    // Disposable domain blocked
    const resDisp = makeRes();
    await h1({
      method: 'POST',
      headers: { authorization: 'Bearer valid-jwt' },
      body: { action: 'resend', newEmail: 'throwaway@mailinator.com' },
      socket: {},
    }, resDisp);
    assert.equal(resDisp.statusCode, 400);

    // Typo fix bypasses cooldown, clears email_bounce_reason, re-matches lead, and sends fresh 6-digit code
    const resFix = makeRes();
    await h1({
      method: 'POST',
      headers: { authorization: 'Bearer valid-jwt' },
      body: { action: 'resend', newEmail: 'fixed.player@gmail.com' },
      socket: {},
    }, resFix);
    assert.equal(resFix.statusCode, 200);
    assert.equal(resFix.body.emailChanged, true);
    assert.equal(db1.state.offerRow.email_bounce_reason, null);
    assert.equal(leadMatches.length, 1);
    assert.equal(leadMatches[0].email, 'fixed.player@gmail.com');
    assert.equal(sentEmails.length, 1);
    assert.match(sentEmails[0].emailCode, /^\d{6}$/);

    // Already-verified email returns 409 on typo change attempt
    const dbVerified = createFakeDb({
      profile: { id: '11111111-1111-4111-8111-111111111111', username: 'RiverShark', phone_verified: true, email_verified: true },
    });
    const hVerified = loadVerifyCodeHandler({ supabase: dbVerified });
    const res409 = makeRes();
    await hVerified({
      method: 'POST',
      headers: { authorization: 'Bearer valid-jwt' },
      body: { action: 'resend', newEmail: 'other@gmail.com' },
      socket: {},
    }, res409);
    assert.equal(res409.statusCode, 409);
  } finally {
    if (prevSecret === undefined) delete process.env.EMAIL_VERIFY_SECRET;
    else process.env.EMAIL_VERIFY_SECRET = prevSecret;
  }
});

test('verify-code POST valid code stamps email_verified, forwards signed sp_did deviceId, and triggers auto-payout', async () => {
  const prevSecret = process.env.EMAIL_VERIFY_SECRET;
  process.env.EMAIL_VERIFY_SECRET = 'test-verify-code-secret-32chars!';
  try {
    const uid = '11111111-1111-4111-8111-111111111111';
    const goodHash = hashEmailVerifyCode({ userId: uid, email: 'player@gmail.com', code: '739104' });

    // Mint a valid signed sp_did cookie
    const fakeResForCookie = makeRes();
    const expectedDeviceId = ensureDeviceIdCookie({ headers: {} }, fakeResForCookie, { secure: true });
    const rawSetCookie = fakeResForCookie.getHeader('set-cookie')[0];
    const cookiePair = rawSetCookie.split(';')[0];

    const payoutCalls = [];
    const db = createFakeDb({
      offerRow: {
        offer_type: 'ticket35',
        status: 'pending',
        email_code_hash: goodHash,
        email_code_expires_at: new Date(Date.now() + 600_000).toISOString(),
        email_code_attempts: 0,
      },
    });
    const handler = loadVerifyCodeHandler({
      supabase: db,
      attemptPayoutImpl: async (_sb, args) => {
        payoutCalls.push(args);
        return {
          attempted: true,
          success: true,
          status: 'auto_issued',
          offerType: 'ticket35',
          amount: 35,
          playUrl: '/hub/club-arena/tournaments/nightly-35k',
        };
      },
    });

    const res = makeRes();
    await handler({
      method: 'POST',
      headers: {
        authorization: 'Bearer valid-jwt',
        cookie: cookiePair,
        'x-forwarded-for': '203.0.113.42',
      },
      body: { action: 'verify_code', code: '739104' },
      socket: {},
    }, res);

    assert.equal(res.statusCode, 200);
    assert.equal(res.body.ok, true);
    assert.equal(res.body.verified, true);
    assert.equal(db.state.profile.email_verified, true);
    assert.equal(db.state.offerRow.email_code_hash, null);
    assert.equal(payoutCalls.length, 1);
    assert.equal(payoutCalls[0].deviceId, expectedDeviceId);
    assert.equal(payoutCalls[0].clientIp, '203.0.113.42');
    assert.equal(res.body.playUrl, '/hub/club-arena/tournaments/nightly-35k');
  } finally {
    if (prevSecret === undefined) delete process.env.EMAIL_VERIFY_SECRET;
    else process.env.EMAIL_VERIFY_SECRET = prevSecret;
  }
});
