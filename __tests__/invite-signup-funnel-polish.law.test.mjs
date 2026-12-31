/**
 * LAW: INVITE SIGNUP FUNNEL POLISH & ROOT-CAUSE HARDENING (2026-12-19)
 * ═══════════════════════════════════════════════════════════════════════════
 * Root causes fixed & permanently hardened against regression:
 *
 *   1. Unscoped tournament-ticket copy:
 *      Root cause: every /i/<code> club invite showed "Claim Your Tournament Ticket"
 *      even for unrelated private clubs not running Kings Club's promo.
 *      Hardened: resolveClubInvitePromo scopes ticket copy strictly to Kings Club
 *      (club_id 25450 / KINGS CLUB) and renders accurate non-ticket copy elsewhere.
 *
 *   2. PII in texted personal prefill URLs & Vercel HTTP logs:
 *      Root cause: plain ?fn=&ln=&email=&phone= links expose raw PII in SMS text
 *      and edge request logs before the 307 strips them.
 *      Hardened: server-only AES-256-GCM ?p=<token> (signupPrefillToken.js) with
 *      7-day expiry, fail-closed tamper/expiry/secret rejection, and zero PII in URLs.
 *
 *   3. Messaging preview crawlers hitting a 307 redirect on personal links:
 *      Root cause: /i/[code] redirected bots on hasPrefillParams(query), which can
 *      break iMessage/WhatsApp rich preview cards when a crawler ignores 307s.
 *      Hardened: bots bypass the prefill redirect completely and render the SSR OG
 *      card directly with canonical /i/<code> and zero cookies.
 *
 *   4. Returning cold leads losing Kings Club branding on /auth/login:
 *      Root cause: /auth/login had no getServerSideProps club referral awareness.
 *      Hardened: /auth/login SSRs initialClubReferral and renders the Kings Club
 *      invite banner with host identity above the login form.
 *
 *   5. Cold-lead friction & conversion polish:
 *      - Live club figureLines (member count / floor activity) attached and rendered
 *      - Trust strip ("Free Account · No Card Needed · 18+ · No Real-Money Gambling")
 *      - Step 2 server geo prefill (x-vercel-ip-*) + social alias auto-suggestion
 *      - Meta IAB escape-hatch banner with Copy Signup Link CTA
 *      - Invite context tagging on reportAuthError (zero PII)
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isKingsClubInvite, resolveClubInvitePromo } from '../src/lib/clubInvitePromo.mjs';
import { openPrefillToken, sealPrefillToken } from '../src/lib/signupPrefillToken.js';
import { hasPrefillParams, searchWithoutPrefill } from '../src/lib/signupPrefill.mjs';

const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');

test('Law A: tournament-ticket copy is scoped strictly to Kings Club; other clubs never promise a ticket', () => {
  const kings = {
    kind: 'club',
    code: 'ZG9YGMZ',
    clubNumber: '25450',
    clubName: 'KINGS CLUB',
    inviterName: 'Dan Bekavac',
    alias: 'KingFish',
    playerNumber: '1',
    figureLines: ['2,400 Members', '38 Playing Now'],
  };
  assert.equal(isKingsClubInvite(kings), true);
  const kingsPromo = resolveClubInvitePromo(kings);
  assert.equal(kingsPromo.hasTicketPromo, true);
  assert.match(kingsPromo.step1Promise, /Claim Your Tournament Ticket And Join KINGS CLUB/);
  assert.match(kingsPromo.completionTicketLine, /Send This Username To Your Host \(Dan Bekavac \(KingFish\)\) For Your Tournament Ticket\./);
  assert.match(kingsPromo.smsBody('AceHigh99'), /AceHigh99.*KINGS CLUB tournament ticket/);
  assert.deepEqual(kingsPromo.figureLines, ['2,400 Members', '38 Playing Now']);
  assert.match(kingsPromo.trustLine, /Free Account.*No Card Needed.*18\+.*No Real-Money Gambling/);

  // 2026-12-22: a member's KINGS CLUB link promises no ticket. J3TheGoat's
  // invitee was told to text him for one that only the host issues.
  const member = { ...kings, inviterName: 'Jaylen Robinson', alias: 'J3TheGoat', playerNumber: '1025911' };
  const memberPromo = resolveClubInvitePromo(member);
  assert.equal(memberPromo.hasTicketPromo, false);
  for (const line of [memberPromo.step1Promise, memberPromo.step1Subline, memberPromo.step2Subline,
    memberPromo.completionTicketLine, memberPromo.smsBody('Ciara223')]) {
    assert.doesNotMatch(line, /ticket/i);
  }
  assert.equal(memberPromo.smsBody('Ciara223'),
    'Hey Jaylen, I just joined KINGS CLUB on Smarter.Poker - my username is Ciara223!');
  for (const adOffer of ['ticket35', 'chips25']) {
    assert.equal(resolveClubInvitePromo({ ...member, adOffer }).hasTicketPromo, true);
  }
  assert.equal(resolveClubInvitePromo({ ...kings, playerNumber: undefined }).hasTicketPromo, false);

  const otherClub = {
    kind: 'club',
    code: 'ABC2345',
    clubNumber: '99999',
    clubName: 'The Felt Society',
    inviterName: 'Sam',
    alias: 'SamP',
  };
  assert.equal(isKingsClubInvite(otherClub), false);
  const otherPromo = resolveClubInvitePromo(otherClub);
  assert.equal(otherPromo.hasTicketPromo, false);
  assert.doesNotMatch(otherPromo.step1Promise, /Tournament Ticket/i);
  assert.doesNotMatch(otherPromo.step1Subline, /Ticket/i);
  assert.doesNotMatch(otherPromo.completionTicketLine, /Tournament Ticket/i);
  assert.doesNotMatch(otherPromo.smsBody('AceHigh99'), /ticket/i);
  assert.match(otherPromo.step1Promise, /Join The Felt Society/);
});

test('Law B: encrypted ?p= prefill tokens round-trip via AES-256-GCM, contain zero plaintext PII, and fail closed on tamper/expiry', () => {
  const secret = 'unit-test-only-signing-secret-32-bytes';
  const now = Date.parse('2026-12-19T18:00:00Z');
  const token = sealPrefillToken(
    { firstName: 'Jane', lastName: 'Doe', email: 'Jane.Doe@Example.COM', phone: '(512) 555-0199' },
    { now, ttlSeconds: 3600, secret }
  );
  assert.ok(typeof token === 'string' && token.length > 40);
  // Zero plaintext PII inside the URL token, as written or once decoded. Random
  // text spells a three-letter name now and then, so only whole values count.
  for (const text of [token, Buffer.from(token, 'base64url').toString('latin1')]) assert.doesNotMatch(text, /jane\.doe|example\.com|5125550199|firstName|lastName/i);
  assert.equal(hasPrefillParams({ p: token }), true);
  assert.equal(searchWithoutPrefill({ p: token, utm_source: 'sms' }), '?utm_source=sms');

  const opened = openPrefillToken(token, { now: now + 60_000, secret });
  assert.deepEqual(opened, {
    firstName: 'Jane',
    lastName: 'Doe',
    email: 'jane.doe@example.com',
    phone: '+15125550199',
  });

  // Tampered token fails closed
  // Change a character in the middle. The last base64url character can carry
  // unused bits, so changing it sometimes changed nothing and this test failed
  // at random (blocked an unrelated release 2026-12-23).
  const mid = Math.floor(token.length / 2);
  const tampered = token.slice(0, mid) + (token[mid] === 'A' ? 'B' : 'A') + token.slice(mid + 1);
  assert.equal(openPrefillToken(tampered, { now: now + 60_000, secret }), null);

  // Wrong secret fails closed
  assert.equal(openPrefillToken(token, { now: now + 60_000, secret: 'different-secret' }), null);

  // Expired token fails closed
  assert.equal(openPrefillToken(token, { now: now + 3601 * 1000, secret }), null);

  // Malformed or empty inputs fail closed
  assert.equal(openPrefillToken('', { secret }), null);
  assert.equal(openPrefillToken('not!valid!base64', { secret }), null);
  assert.equal(sealPrefillToken({ email: 'bad', phone: '12' }, { secret }), null);
});

test('Law C: link-preview bots render OG directly on prefilled /i/<code> links without redirecting or setting cookies', () => {
  const src = read('pages/i/[code].js');
  assert.match(src, /if \(!bot && hasPrefillParams\(query\)\)/);
  assert.match(src, /openPrefillToken\(rawP\)/);
  // Server-only crypto token module must only be dynamically imported inside gSSP, never top-level
  assert.doesNotMatch(src, /^import .*signupPrefillToken/m);
});

test('Law D: /auth/login SSRs initialClubReferral and displays the Kings Club invite banner for returning leads', () => {
  const login = read('pages/auth/login.js');
  assert.match(login, /export async function getServerSideProps\(\{ req, res, query \}\)/);
  assert.match(login, /data-testid="login-club-invite-banner"/);
  assert.match(login, /Sign In To Join \{host\.clubDisplayName\}/);
  assert.match(login, /Invited By \{host\.hostDisplayName\}/);
});

test('Law E: signup wires social proof chips, trust strip, geo Step 2 prefill, social alias suggestion, IAB escape bar, and invite error tagging', () => {
  const signup = read('pages/auth/signup.js');
  assert.match(signup, /function extractServerGeo\(req\)/);
  assert.match(signup, /x-vercel-ip-country-region/);
  assert.match(signup, /data-testid="club-invite-social-proof"/);
  assert.match(signup, /data-testid="signup-trust-strip"/);
  assert.match(signup, /data-testid="signup-iab-escape-banner"/);
  assert.match(signup, /data-testid="signup-iab-copy-link-btn"/);
  assert.match(signup, /openPrefillToken\(rawP\)/);
  assert.doesNotMatch(signup, /^import .*signupPrefillToken/m, 'signupPrefillToken is server-only and must never be statically imported');
  assert.match(signup, /const suggested = chosen\?\.username \|\| suggestSignupAlias\(seedName\)/);

  const binding = read('src/lib/signupReferralBinding.js');
  assert.match(binding, /inviteFigureLines/);
  assert.match(binding, /figureLines/);
  assert.match(binding, /const needsFigures = enriched\.figureLines === undefined/);
  assert.match(binding, /await resolveInviteServer\(enriched\.code, \{ countClick: false \}\)/);

  const authErrors = read('src/lib/authErrors.js');
  assert.match(authErrors, /export function reportAuthError\(flow, err, context = null\)/);
  assert.match(authErrors, /invite_code: inviteCode/);
});
