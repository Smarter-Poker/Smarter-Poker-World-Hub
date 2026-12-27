/**
 * WAVE 10 — EMAIL DELIVERY RECIPIENT NORMALIZATION, STEP-2 OAUTH RECOVERY,
 * GOOGLE ONE TAP AUTH-PAGE ACTIVATION & PARITY HARDENING (2026-12-21)
 *
 * Permanent anti-regression laws for the 4 root-cause fixes & upgrades in Wave 10:
 *   LAW 1: delivery.mjs:sendEmail / sendBulkEmail AND transactionalEmail.mjs
 *          both normalize `to` (accepting either a single string or string[])
 *          so no caller (kingsClubAdOfferPayout, step2Recovery, etc.) can ever
 *          fail silently with "DAILY_DIGEST_TO not configured" or "invalid_recipient".
 *   LAW 2: kingsClubAdOfferPayout.mjs verification/expiry/first-hand nudges
 *          deliver cleanly through real sendBulkEmail (with mocked fetchImpl)
 *          and stamp verify_nudge_sent_at only on { ok: true }.
 *   LAW 3: step2Recovery.mjs recovers ALL real OAuth Step-2 abandoners (club
 *          invite, player referral, AND organic/direct Google/Facebook), passes
 *          idempotencyKey + array `to`, never counts `{ ok: false }` as sent,
 *          and rolls back `step2_recovery_email_sent_at` on failed delivery.
 *   LAW 4: SmarterGoogleOneTap.jsx + GuestConversionBar.jsx mount Google One Tap
 *          on /auth/signup (non-social Step 1) and /auth/login with fast 400ms
 *          delay, preserve ?redirect=/?next= return paths, respect
 *          phone_prompt_dismissed_at, never trap returning users on transient
 *          ensure-profile error, and wire claimInvite + redeemPendingSignupCodes
 *          + reportSignInDevice + Step-2 enrollment for club-invited fresh signups.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

import { sendEmail, sendBulkEmail } from '../src/lib/dailyDigest/delivery.mjs';
import { sendTransactionalEmail } from '../src/lib/email/transactionalEmail.mjs';
import {
  isEligibleForStep2Recovery,
  buildStep2RecoveryEmail,
  runStep2AbandonmentRecovery,
} from '../src/lib/acquisition/step2Recovery.mjs';
import { runKingsClubAdOfferSweep } from '../src/lib/acquisition/kingsClubAdOfferPayout.mjs';

const require = createRequire(import.meta.url);
const ts = require('typescript');

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function compileCjs(relPath, customRequire, extraGlobals = {}) {
  const source = read(relPath);
  const { outputText } = ts.transpileModule(source, {
    fileName: relPath,
    compilerOptions: {
      jsx: ts.JsxEmit.ReactJSX,
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      esModuleInterop: true,
    },
  });
  const mod = { exports: {} };
  vm.runInNewContext(outputText, {
    module: mod,
    exports: mod.exports,
    require: customRequire,
    console: { log() {}, warn() {}, error() {} },
    process,
    URLSearchParams,
    ...extraGlobals,
  });
  return mod.exports;
}

// ── LAW 1: Email adapter recipient normalization ────────────────────────────
test('WAVE 10 LAW 1: delivery.mjs and transactionalEmail.mjs both accept string and array recipients cleanly', async () => {
  const capturedPayloads = [];
  const mockFetch = async (_url, init) => {
    capturedPayloads.push(JSON.parse(init.body));
    return { ok: true, status: 200, json: async () => ({ id: 're_wave10_ok' }) };
  };

  // delivery.mjs: single string `to`
  const rStr = await sendEmail({
    to: '  player@gmail.com  ',
    subject: 'Test String To',
    html: '<p>Hi</p>',
    text: 'Hi',
    apiKey: 're_test_key',
    fetchImpl: mockFetch,
  });
  assert.equal(rStr.ok, true);
  assert.deepEqual(capturedPayloads[0].to, ['player@gmail.com']);

  // delivery.mjs: array `to` with whitespace / blanks
  const rArr = await sendBulkEmail({
    to: ['  a@gmail.com ', '', 'b@yahoo.com'],
    subject: 'Test Array To',
    html: '<p>Hi</p>',
    text: 'Hi',
    apiKey: 're_test_key',
    fetchImpl: mockFetch,
  });
  assert.equal(rArr.ok, true);
  assert.deepEqual(capturedPayloads[1].to, ['a@gmail.com', 'b@yahoo.com']);

  // delivery.mjs: empty / missing recipient still fails cleanly
  const rEmptyStr = await sendEmail({
    to: '   ',
    subject: 'Empty',
    html: '<p>Hi</p>',
    text: 'Hi',
    apiKey: 're_test_key',
    fetchImpl: mockFetch,
  });
  assert.equal(rEmptyStr.ok, false);
  assert.equal(rEmptyStr.error, 'DAILY_DIGEST_TO not configured');

  const rEmptyArr = await sendEmail({
    to: [],
    subject: 'Empty',
    html: '<p>Hi</p>',
    text: 'Hi',
    apiKey: 're_test_key',
    fetchImpl: mockFetch,
  });
  assert.equal(rEmptyArr.ok, false);
  assert.equal(rEmptyArr.error, 'DAILY_DIGEST_TO not configured');

  // transactionalEmail.mjs: accepts both string and 1-element array
  const txEnv = { RESEND_API_KEY: 're_tx_key' };
  const txStr = await sendTransactionalEmail({
    to: 'tx1@gmail.com',
    subject: 'Tx String',
    html: '<p>Tx</p>',
    text: 'Tx',
    idempotencyKey: 'tx-wave10-1',
    fetchImpl: mockFetch,
    env: txEnv,
  });
  assert.equal(txStr.ok, true);
  assert.deepEqual(capturedPayloads[2].to, ['tx1@gmail.com']);

  const txArr = await sendTransactionalEmail({
    to: ['tx2@gmail.com'],
    subject: 'Tx Array',
    html: '<p>Tx</p>',
    text: 'Tx',
    idempotencyKey: 'tx-wave10-2',
    fetchImpl: mockFetch,
    env: txEnv,
  });
  assert.equal(txArr.ok, true);
  assert.deepEqual(capturedPayloads[3].to, ['tx2@gmail.com']);
});

// ── LAW 2: Kings Club ad-offer sweep works end-to-end with real sendBulkEmail ─
test('WAVE 10 LAW 2: runKingsClubAdOfferSweep delivers 45m phone-verify nudge through real sendBulkEmail and stamps verify_nudge_sent_at', async () => {
  const nowMs = Date.parse('2026-12-21T16:00:00Z');
  const created2hAgo = new Date(nowMs - 2 * 60 * 60 * 1000).toISOString();
  const sentPayloads = [];
  const stampedUsers = [];

  const mockSb = {
    async rpc() { return { data: { expired_count: 0, failed_count: 0 }, error: null }; },
    from(table) {
      if (table === 'club_invite_promo_offers') {
        const chain = {
          _mode: 'select',
          _patch: null,
          _eqUser: null,
          select() { return chain; },
          update(patch) { chain._mode = 'update'; chain._patch = patch; return chain; },
          eq(col, val) {
            if (col === 'user_id') chain._eqUser = val;
            chain._statusFilter = col === 'status' ? val : chain._statusFilter;
            return chain;
          },
          not() { return chain; },
          is() { return chain; },
          gt() { return chain; },
          lte() { return chain; },
          gte() { return chain; },
          order() { return chain; },
          limit() { return chain; },
          then(resolve) {
            if (chain._mode === 'update') {
              if (chain._patch?.verify_nudge_sent_at) stampedUsers.push(chain._eqUser);
              return resolve({ data: null, error: null });
            }
            if (chain._statusFilter === 'pending') {
              return resolve({
                data: [{
                  user_id: 'u-unverified-1',
                  offer_type: 'chips25',
                  created_at: created2hAgo,
                  verify_nudge_sent_at: null,
                  email_bounce_reason: null,
                }],
                error: null,
              });
            }
            return resolve({ data: [], error: null });
          },
        };
        return chain;
      }
      if (table === 'profiles') {
        const chain = {
          select() { return chain; },
          in() { return chain; },
          eq() { return chain; },
          maybeSingle: async () => ({ data: null, error: null }),
          then(resolve) {
            return resolve({
              data: [{
                id: 'u-unverified-1',
                username: 'RiverShark99',
                email: 'rivershark99@gmail.com',
                phone: null,
                phone_verified: false,
                email_verified: false,
              }],
              error: null,
            });
          },
        };
        return chain;
      }
      const noop = {
        select() { return noop; },
        eq() { return noop; },
        in() { return noop; },
        is() { return noop; },
        gte() { return noop; },
        lte() { return noop; },
        gt() { return noop; },
        not() { return noop; },
        order() { return noop; },
        limit() { return noop; },
        maybeSingle: async () => ({ data: null, error: null }),
        then(resolve) { return resolve({ data: [], error: null, count: 0 }); },
      };
      return noop;
    },
  };

  const realSendBulkWithMockFetch = (opts) => sendBulkEmail({
    ...opts,
    apiKey: 're_test_bulk',
    fetchImpl: async (_url, init) => {
      sentPayloads.push(JSON.parse(init.body));
      return { ok: true, status: 200, json: async () => ({ id: 're_nudge_1' }) };
    },
  });

  const out = await runKingsClubAdOfferSweep(mockSb, {
    sendEmail: realSendBulkWithMockFetch,
    nowMs,
  });

  assert.equal(out.verifyNudgesSent, 1, 'Phone-missing pending ad offer must send 45m verification nudge through real sendBulkEmail');
  assert.equal(sentPayloads.length, 1);
  assert.deepEqual(sentPayloads[0].to, ['rivershark99@gmail.com']);
  assert.deepEqual(stampedUsers, ['u-unverified-1']);
});

// ── LAW 3: Step-2 recovery covers all OAuth users & rolls back on delivery fail ─
test('WAVE 10 LAW 3: step2Recovery recovers organic/Google/player-referred OAuth users and rolls back marker when delivery returns { ok: false }', async () => {
  const now = Date.parse('2026-12-21T16:00:00Z');
  const created1hAgo = new Date(now - 60 * 60 * 1000).toISOString();

  const organicGoogleUser = {
    id: 'u-google-organic',
    email: 'googleplayer@gmail.com',
    created_at: created1hAgo,
    app_metadata: {
      provider: 'google',
      signup_profile_details_pending: true,
    },
    user_metadata: { given_name: 'Alex' },
  };
  const playerReferredUser = {
    id: 'u-player-ref',
    email: 'refplayer@gmail.com',
    created_at: created1hAgo,
    app_metadata: {
      provider: 'google',
      signup_profile_details_pending: true,
      signup_referral: { kind: 'player', code: '1022644', inviterName: 'KingFish' },
    },
    user_metadata: { first_name: 'Sam' },
  };

  assert.equal(isEligibleForStep2Recovery(organicGoogleUser, now), true, 'Organic Google Step-2 abandoner must be eligible');
  assert.equal(isEligibleForStep2Recovery(playerReferredUser, now), true, 'Player-referred Google Step-2 abandoner must be eligible');

  const organicEmail = buildStep2RecoveryEmail(organicGoogleUser);
  assert.match(organicEmail.subject, /Finish Your Smarter\.Poker Account/);
  assert.match(organicEmail.text, /500 Free Diamonds/);
  assert.equal(organicEmail.resumeUrl, 'https://smarter.poker/auth/signup?profile=social');

  const refEmail = buildStep2RecoveryEmail(playerReferredUser);
  assert.match(refEmail.text, /KingFish/);
  assert.equal(refEmail.resumeUrl, 'https://smarter.poker/auth/signup?profile=social&signup_referral=1022644');

  // Behavioral check: when sendEmail returns { ok: false }, step2Recovery does NOT count as sent and rolls back the metadata stamp
  const metadataWrites = [];
  const fakeSbFail = {
    auth: {
      admin: {
        async listUsers() { return { data: { users: [organicGoogleUser] }, error: null }; },
        async updateUserById(id, patch) {
          metadataWrites.push({ id, sentAt: patch.user_metadata.step2_recovery_email_sent_at });
          organicGoogleUser.user_metadata = { ...patch.user_metadata };
          return { data: {}, error: null };
        },
      },
    },
  };

  const failedRun = await runStep2AbandonmentRecovery(fakeSbFail, {
    nowMs: now,
    sendEmail: async () => ({ ok: false, error: 'simulated_provider_reject' }),
  });
  assert.equal(failedRun.sent, 0, 'Must never count { ok: false } as sent');
  assert.equal(failedRun.errors, 1);
  assert.equal(metadataWrites.length, 2, 'Must stamp before send and roll back on { ok: false }');
  assert.equal(metadataWrites[1].sentAt, null, 'Rollback must clear step2_recovery_email_sent_at so next hourly run can retry');

  // Retry succeeds with real sendBulkEmail (passing array `to` + idempotencyKey)
  const delivered = [];
  const retryRun = await runStep2AbandonmentRecovery(fakeSbFail, {
    nowMs: now,
    sendEmail: (opts) => sendBulkEmail({
      ...opts,
      apiKey: 're_step2_key',
      fetchImpl: async (_url, init) => {
        delivered.push({ headers: init.headers, body: JSON.parse(init.body) });
        return { ok: true, status: 200, json: async () => ({ id: 're_step2_ok' }) };
      },
    }),
  });
  assert.equal(retryRun.sent, 1);
  assert.equal(retryRun.errors, 0);
  assert.deepEqual(delivered[0].body.to, ['googleplayer@gmail.com']);
  assert.equal(delivered[0].headers['Idempotency-Key'], 'step2-recovery:u-google-organic');
});

// ── LAW 4: Google One Tap auth-page mount, fast delay & full callback parity ─
test('WAVE 10 LAW 4: GuestConversionBar mounts One Tap on /auth/signup & /auth/login (not Step 2) and SmarterGoogleOneTap extracts return paths & wires invite/device parity', () => {
  const oneTapSrc = read('src/components/seo/SmarterGoogleOneTap.jsx');
  const postAuthSrc = read('src/lib/seo/googleOneTapPostAuth.js');
  const guestBarSrc = read('src/components/seo/GuestConversionBar.jsx');

  // #SMARTERDESIGN hygiene: zero em/en dashes
  assert.doesNotMatch(oneTapSrc, /[\u2013\u2014]/, 'SmarterGoogleOneTap.jsx must not contain em/en dashes');
  assert.doesNotMatch(postAuthSrc, /[\u2013\u2014]/, 'googleOneTapPostAuth.js must not contain em/en dashes');
  assert.doesNotMatch(guestBarSrc, /[\u2013\u2014]/, 'GuestConversionBar.jsx must not contain em/en dashes');

  // Auth-callback parity hooks live in lazy googleOneTapPostAuth.js so initial bundles stay lean
  assert.match(oneTapSrc, /GOOGLE_ONE_TAP_AUTH_DELAY_MS\s*=\s*400/);
  assert.match(oneTapSrc, /phone_prompt_dismissed_at/);
  assert.match(oneTapSrc, /import\('\.\.\/\.\.\/lib\/seo\/googleOneTapPostAuth'\)/);
  assert.match(postAuthSrc, /reportSignInDevice/);
  assert.match(postAuthSrc, /redeemPendingSignupCodes/);
  assert.match(postAuthSrc, /claimInvite/);
  assert.match(postAuthSrc, /\/api\/profile\/signup-details/);

  // Load pure helpers from GuestConversionBar
  const guestMod = compileCjs('src/components/seo/GuestConversionBar.jsx', (name) => {
    if (name === 'react' || name === 'react/jsx-runtime') return require(name);
    if (name === 'next/dynamic') return () => () => null;
    if (name === 'next/link') return () => null;
    if (name === 'next/router') return { useRouter: () => ({ asPath: '/', pathname: '/', query: {} }) };
    if (name.endsWith('/quickSignup')) return { openQuickSignup: () => {} };
    if (name.endsWith('/guestOffers.mjs')) return {};
    if (name.endsWith('/seoExperiment')) return { getAiWelcomeContext: () => null };
    throw new Error(`Unexpected GuestConversionBar import: ${name}`);
  });

  assert.deepEqual({ ...guestMod.shouldMountGoogleOneTapOnHiddenRoute('/auth/signup', {}) }, { mount: true, authFast: true });
  assert.deepEqual({ ...guestMod.shouldMountGoogleOneTapOnHiddenRoute('/auth/login?redirect=%2Fhub', {}) }, { mount: true, authFast: true });
  assert.deepEqual({ ...guestMod.shouldMountGoogleOneTapOnHiddenRoute('/auth/signup?profile=social', { profile: 'social' }) }, { mount: false, authFast: false });
  assert.deepEqual({ ...guestMod.shouldMountGoogleOneTapOnHiddenRoute('/auth/callback', {}) }, { mount: false, authFast: false });
  assert.deepEqual({ ...guestMod.shouldMountGoogleOneTapOnHiddenRoute('/', {}) }, { mount: true, authFast: false });
  assert.deepEqual({ ...guestMod.shouldMountGoogleOneTapOnHiddenRoute('/auth/signup?embed=1', { embed: '1' }) }, { mount: false, authFast: false });

  // Load extractGoogleOneTapReturnPath from SmarterGoogleOneTap
  const oneTapMod = compileCjs('src/components/seo/SmarterGoogleOneTap.jsx', (name) => {
    if (name === 'react' || name === 'react/jsx-runtime') return require(name);
    if (name.endsWith('/supabase')) return { supabase: { auth: {} } };
    if (name.endsWith('/seoFunnelTelemetry')) return { trackSeoFunnelEvent: () => {} };
    if (name.endsWith('/seoExperiment')) return { getSeoOfferExperiment: () => 'control-gto', getAiWelcomeContext: () => null };
    if (name.endsWith('/guestOffers.mjs')) return { dismissGuestOffers: () => {} };
    if (name.endsWith('/firstTouch.mjs')) return { recordFirstTouch: () => null, recordUnlockIntent: () => null, firstTouchMetadata: () => ({}) };
    if (name.endsWith('/SmarterUnlockedWelcomeBanner')) return { recordPendingSeoUnlock: () => {}, promotePendingSeoUnlock: () => {} };
    throw new Error(`Unexpected SmarterGoogleOneTap import: ${name}`);
  });

  assert.equal(oneTapMod.extractGoogleOneTapReturnPath('/auth/signup?redirect=%2Ftools%2Fpreflop-ranges'), '/tools/preflop-ranges');
  assert.equal(oneTapMod.extractGoogleOneTapReturnPath('/auth/login', '?next=%2Fhub%2Fclub-arena'), '/hub/club-arena');
  assert.equal(oneTapMod.extractGoogleOneTapReturnPath('/auth/signup?redirect=https%3A%2F%2Fevil.example'), '/hub');
  assert.equal(oneTapMod.extractGoogleOneTapReturnPath('/auth/signup'), '/hub');
  assert.equal(oneTapMod.extractGoogleOneTapReturnPath('/tools/poker-odds-calculator'), '/tools/poker-odds-calculator');
});
