/**
 * A platform god/admin presents the second factor wherever the platform role
 * is what lets them act (2026-12-10, security lane W3-B).
 *
 * Before: /api/admin/** required the proof, but
 *   - the /horses operator console let an UNENROLLED god/admin write (mint,
 *     economy, floor, fleet, players) on the bearer token alone, and
 *   - six Club Arena routes let a platform admin move money or decide for a
 *     club or union they do not belong to with no second factor at all:
 *     bbj (jackpot on/off), union-invoice (issue/send), union-wallet (every
 *     fund transfer), spin-activation (activate/fund), union-application
 *     (approve/reject joins and leaves), anti-cheat (review, kick).
 * After: the public.staff_second_factor_policy row wh_platform_admin decides
 * (installed ON; a missing or unreadable row is ON). The refusal carries
 * requiresMfa (and requiresEnrollment when no factor is on), and /auth/mfa
 * now offers Turn On Two-Factor, which opens the enrolment modal in Settings
 * and returns to /auth/mfa and then the original page.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { ADMIN, BASE_ENV, OTHER, ROOT, SIGNING_SECRET, bearerFor, fakeReq, fakeRes, guardDeps, withEnv } from './helpers/admin-second-factor-harness.mjs';
import { mintMfaProofToken } from '../src/lib/adminMfaProof.js';
import {
  PLATFORM_ADMIN_POLICY_SCOPE,
  platformAdminFactorRequired,
  requirePlatformAuthoritySecondFactor,
  verifyOperatorSecondFactor,
} from '../src/lib/adminSecondFactor.js';
import { enrollmentReturnUrl, isEnrollmentRequest, twoFactorEnrollmentUrl } from '../src/lib/twoFactorEnrollment.mjs';

const ENV = { ...BASE_ENV, HORSES_OPERATOR_REQUIRE_SECOND_FACTOR: undefined };
const read = (f) => readFileSync(join(ROOT, f), 'utf8');
const req = (cookie = '') => fakeReq({ method: 'POST', headers: { authorization: bearerFor(ADMIN), cookie }, body: {} });

test('the policy row: only an explicit enforce:false turns it off', async () => {
  assert.equal(PLATFORM_ADMIN_POLICY_SCOPE, 'wh_platform_admin');
  assert.equal(await platformAdminFactorRequired(guardDeps()), true, 'no row (table not installed yet) is ON');
  assert.equal(await platformAdminFactorRequired(guardDeps({ policies: { wh_platform_admin: { enforce: true } } })), true);
  assert.equal(await platformAdminFactorRequired(guardDeps({ policies: { wh_platform_admin: new Error('down') } })), true, 'unreadable is ON');
  assert.equal(await platformAdminFactorRequired(guardDeps({ policies: { wh_platform_admin: { enforce: false } } })), false);
});

test('operator console: an UNENROLLED platform god/admin is refused with the enrolment signal', async () => {
  await withEnv(ENV, async () => {
    for (const profile of [{ role: 'god', is_admin: false }, { role: 'admin', is_admin: false }, { role: 'user', is_admin: true }]) {
      for (const factors of [{}, { [ADMIN]: { enabled: false } }]) {
        const out = await verifyOperatorSecondFactor(req(), ADMIN, guardDeps({ factors, profiles: { [ADMIN]: profile } }));
        assert.equal(out.ok, false, JSON.stringify(profile));
        assert.equal(out.status, 403);
        assert.equal(out.body.requiresMfa, true);
        assert.equal(out.body.requiresEnrollment, true);
      }
    }
    // The row turned off restores the enrolment-aware rule for admins too.
    const off = await verifyOperatorSecondFactor(req(), ADMIN, guardDeps({ factors: {}, policies: { wh_platform_admin: { enforce: false } } }));
    assert.deepEqual(off, { ok: true, userId: ADMIN, notEnrolled: true });
    // A named-permission operator (not a platform admin) keeps it either way.
    const named = await verifyOperatorSecondFactor(req(), ADMIN, guardDeps({ factors: {}, profiles: { [ADMIN]: { role: 'user', is_admin: false } } }));
    assert.equal(named.ok, true);
    assert.equal(named.notEnrolled, true);
    // An unreadable profile is 503, never "not an admin".
    const down = await verifyOperatorSecondFactor(req(), ADMIN, guardDeps({ factors: {}, profiles: { [ADMIN]: new Error('db') } }));
    assert.equal(down.status, 503);
    // An ENROLLED admin with a valid proof passes.
    const proof = await mintMfaProofToken(ADMIN, Date.now(), SIGNING_SECRET);
    const good = await verifyOperatorSecondFactor(req(`mfa_session=${proof}`), ADMIN, guardDeps());
    assert.equal(good.ok, true);
    assert.equal(good.notEnrolled, undefined);
  });
});

test('requirePlatformAuthoritySecondFactor: refuses without a proof, passes with one, and honours the row', async () => {
  await withEnv(ENV, async () => {
    let res = fakeRes();
    assert.equal(await requirePlatformAuthoritySecondFactor(req(), res, ADMIN, guardDeps()), false);
    assert.equal(res.statusCode, 403);
    assert.equal(res.body.requiresMfa, true);

    res = fakeRes();
    assert.equal(await requirePlatformAuthoritySecondFactor(req(), res, ADMIN, guardDeps({ factors: {} })), false);
    assert.equal(res.body.requiresEnrollment, true, 'no factor on: the browser is sent to enrol');

    res = fakeRes();
    const otherProof = await mintMfaProofToken(OTHER, Date.now(), SIGNING_SECRET);
    assert.equal(await requirePlatformAuthoritySecondFactor(req(`mfa_session=${otherProof}`), res, ADMIN, guardDeps()), false, 'a proof for someone else');

    res = fakeRes();
    const r = req(`mfa_session=${await mintMfaProofToken(ADMIN, Date.now(), SIGNING_SECRET)}`);
    assert.equal(await requirePlatformAuthoritySecondFactor(r, res, ADMIN, guardDeps()), true);
    assert.equal(res.headersSent, false);
    assert.equal(r.adminSecondFactor.kind, 'mfa');

    res = fakeRes();
    assert.equal(await requirePlatformAuthoritySecondFactor(req(), res, ADMIN, guardDeps({ policies: { wh_platform_admin: { enforce: false } } })), true);
  });
});

// Each route asks only when the PLATFORM role is the authority, and only on a write.
const ROUTES = {
  'pages/api/club-arena/bbj.js': /action !== 'get_config' && !\(await requirePlatformAuthoritySecondFactor\(req, res, user\.id\)\)\) return;/,
  'pages/api/club-arena/union-invoice.js': /auth\.viaPlatformAdmin && action !== 'preview' && !dryRun\s+&& !\(await requirePlatformAuthoritySecondFactor\(req, res, auth\.user\.id\)\)\) return;/,
  'pages/api/club-arena/union-wallet.js': /if \(auth\.isPlatformAdmin && !\(await requirePlatformAuthoritySecondFactor\(req, res, auth\.user\.id\)\)\) return;/,
  'pages/api/club-arena/spin-activation.js': /if \(auth\.viaPlatformAdmin && !\(await requirePlatformAuthoritySecondFactor\(req, res, auth\.user\.id\)\)\) return;/,
  'pages/api/club-arena/union-application.js': /platformAdmin && !\(await isUnionLead\(user\.id, (app|lr)\.union_id\)\)\s+&& !\(await requirePlatformAuthoritySecondFactor\(req, res, user\.id\)\)\) return;/g,
  'pages/api/club-arena/anti-cheat.js': /isPlatformAdmin && \(action === 'review_flag' \|\| action === 'kick_player'\)\s+&& !\(await requirePlatformAuthoritySecondFactor\(req, res, userId\)\)\) return;/,
};

test('every platform-authority write route outside the admin wrapper asks for the second factor', () => {
  for (const [file, re] of Object.entries(ROUTES)) {
    const src = read(file);
    assert.match(src, /import \{ requirePlatformAuthoritySecondFactor \} from '\.\.\/\.\.\/\.\.\/src\/lib\/adminSecondFactor\.js';/, file);
    if (re.global) assert.equal(src.match(re)?.length, 4, `${file}: approve, reject, approve_leave, reject_leave`);
    else assert.match(src, re, file);
  }
  // The money moves in spin-activation come after the check.
  const spin = read('pages/api/club-arena/spin-activation.js');
  assert.ok(spin.indexOf('requirePlatformAuthoritySecondFactor(req, res, auth.user.id)') < spin.indexOf("if (action === 'activate')"));
  assert.match(spin, /viaPlatformAdmin: club\.owner_id !== user\.id && isPlatformAdmin/);
  // union-wallet: the check sits after the lead-only gate, before any transfer.
  const wallet = read('pages/api/club-arena/union-wallet.js');
  assert.ok(wallet.indexOf('requirePlatformAuthoritySecondFactor(req, res, auth.user.id)') < wallet.indexOf("action === 'send_to_club'"));
});

test('the enrolment path is not a dead end', () => {
  assert.equal(twoFactorEnrollmentUrl('/horses?tab=economy'), '/hub/settings?section=account&enroll=2fa&next=%2Fhorses%3Ftab%3Deconomy');
  assert.equal(twoFactorEnrollmentUrl('//evil.example'), '/hub/settings?section=account&enroll=2fa', 'an off-site next is dropped');
  assert.equal(twoFactorEnrollmentUrl('https://evil.example/'), '/hub/settings?section=account&enroll=2fa');
  assert.equal(isEnrollmentRequest('?section=account&enroll=2fa'), true);
  assert.equal(isEnrollmentRequest('?section=account'), false);
  assert.equal(enrollmentReturnUrl('?section=account&enroll=2fa&next=%2Fhorses'), '/auth/mfa?next=%2Fhorses');
  assert.equal(enrollmentReturnUrl('?enroll=2fa&next=%2F%2Fevil.example'), '/auth/mfa');
  assert.equal(enrollmentReturnUrl('?section=account'), null);

  const mfa = read('pages/auth/mfa.js');
  assert.match(mfa, /onClick=\{\(\) => router\.push\(twoFactorEnrollmentUrl\(getNextUrl\(\)\)\)\}/);
  assert.match(mfa, /Turn On Two-Factor/);
  const settings = read('pages/hub/settings.js');
  assert.match(settings, /const back = enrollmentReturnUrl\(window\.location\.search\);[\s\S]{0,200}setShow2FAModal\(true\);/);
  assert.match(settings, /if \(!enrollReturnRef\.current \|\| !twoFactorEnabled \|\| show2FAModal\) return;[\s\S]{0,160}window\.location\.assign\(back\);/);
});
