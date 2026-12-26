/**
 * NEW SIGNUPS START THE POKER ACADEMY (2026-12-10)
 *
 * The rule, in order (src/lib/signupExperience.mjs defaultSignupNext):
 *   1. a club invite path wins,
 *   2. then an explicit safe ?next= / ?redirect=,
 *   3. then paid first-touch traffic (/hub/training, unchanged),
 *   4. then a referral flow (friend, arena or club code, promo token or code,
 *      Reddit offer) keeps the club lobby it always had,
 * Since 2026-12-25 a brand-new player with no referral sees /hub/welcome first
 * (CLAUDE.md 10.73, firstStops.mjs newPlayerFirstScreen); these stay the rule
 * for where they continue.
 *   5. every other brand-new player lands on the Academy home with
 *      welcome=signup: Lesson 1 first, and a Skip To The World Hub button.
 * A provider sign-in (/auth/callback) applies step 5 only to an account
 * created in the last half hour; a returning player still lands on /hub.
 */
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import { isInvitedDestination, newPlayerFirstScreen, playerHasReferral } from '../src/lib/firstStops.mjs';
import vm from 'node:vm';

import {
  ACADEMY_SIGNUP_NEXT,
  ACADEMY_SIGNUP_SKIP,
  BRAND_NEW_ACCOUNT_MS,
  CLUB_LOBBY_NEXT,
  PAID_SIGNUP_NEXT,
  defaultSignupNext,
  isBrandNewAccount,
  signupCameFromReferral,
} from '../src/lib/signupExperience.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(root, p), 'utf8');

test('an organic brand-new signup lands on the Academy start', () => {
  assert.equal(ACADEMY_SIGNUP_NEXT, '/hub/training/academy?welcome=signup');
  assert.equal(ACADEMY_SIGNUP_SKIP, '/hub');
  assert.equal(defaultSignupNext({}), ACADEMY_SIGNUP_NEXT);
  assert.equal(defaultSignupNext({ firstTouch: { utm_medium: 'social' } }), ACADEMY_SIGNUP_NEXT);
  assert.equal(defaultSignupNext({ referral: false }), ACADEMY_SIGNUP_NEXT);
});

test('explicit return paths, invites, paid traffic and referral flows are unchanged', () => {
  const invite = '/hub/club-arena/invite/shark-club?ref=1&i=ZG9YGMZ';
  assert.equal(defaultSignupNext({ invitePath: invite }), invite);
  assert.equal(defaultSignupNext({ invitePath: invite, referral: true }), invite);
  assert.equal(defaultSignupNext({ redirect: '/hub/series/5001355' }), '/hub/series/5001355');
  assert.equal(defaultSignupNext({ redirect: '/h/abc123' }), '/h/abc123');
  assert.equal(defaultSignupNext({ redirect: '/g/xyz' }), '/g/xyz');
  assert.equal(defaultSignupNext({ firstTouch: { utm_medium: 'paid' } }), PAID_SIGNUP_NEXT);
  assert.equal(defaultSignupNext({ referral: true }), CLUB_LOBBY_NEXT);
  assert.equal(defaultSignupNext({ firstTouch: { utm_medium: 'social' }, referral: true }), CLUB_LOBBY_NEXT);
});

test('referral signals come from the page or the account metadata', () => {
  assert.equal(signupCameFromReferral({}), false);
  assert.equal(signupCameFromReferral({ signals: [false, null, '', undefined] }), false);
  assert.equal(signupCameFromReferral({ signals: [true] }), true);
  assert.equal(signupCameFromReferral({ signals: ['PROMO25'] }), true);
  assert.equal(signupCameFromReferral({ metadata: { utm_source: 'google', poker_alias: 'Ace123' } }), false);
  for (const key of ['referral_player_number', 'arena_invite_code', 'signup_referral_expected',
    'promo_signup_token', 'promo_code', 'club_invite_code', 'club_join_path', 'growth_reddit_welcome']) {
    assert.equal(signupCameFromReferral({ metadata: { [key]: 'x' } }), true, key);
  }
  assert.equal(signupCameFromReferral({ metadata: { referral_player_number: '' } }), false);
});

test('only an account created in the last half hour is brand new', () => {
  const now = Date.parse('2026-12-10T12:00:00Z');
  const at = (ms) => ({ created_at: new Date(now - ms).toISOString() });
  assert.equal(BRAND_NEW_ACCOUNT_MS, 30 * 60 * 1000);
  assert.equal(isBrandNewAccount(at(0), now), true);
  assert.equal(isBrandNewAccount(at(29 * 60 * 1000), now), true);
  assert.equal(isBrandNewAccount(at(31 * 60 * 1000), now), false);
  assert.equal(isBrandNewAccount(at(40 * 86_400_000), now), false);
  assert.equal(isBrandNewAccount({}, now), false);
  assert.equal(isBrandNewAccount(null, now), false);
});

// 2026-12-25 (owner): a brand-new account with no referral code goes straight to
// the tutorial and the Welcome Aboard card (/hub/welcome), not to the Academy.
test('the callback sends only a brand-new, unreferred account to the welcome page', () => {
  const callback = read('pages/auth/callback.js');
  assert.match(callback, /import \{ ACADEMY_SIGNUP_NEXT, defaultSignupNext, isBrandNewAccount, signupCameFromReferral \}/);
  const start = callback.indexOf('const brandNewAcademyStart =');
  const end = callback.indexOf('try {\n                    if (typeof window', start);
  assert.ok(start > 0 && end > start);
  const block = callback.slice(start, end);
  const now = Date.now();
  const fresh = { created_at: new Date(now - 60_000).toISOString(), user_metadata: {}, app_metadata: {} };
  const old = { created_at: new Date(now - 90 * 86_400_000).toISOString(), user_metadata: {}, app_metadata: {} };
  const referred = { ...fresh, user_metadata: { referral_player_number: '1001' } };
  const club = '/hub/club-arena/invite/shark-club?ref=1&i=ZG9YGMZ';
  const run = ({ user, nextPath = null, inviteDest = null, needsPhone = false, paid = false, query = {}, ask = null, carried = null }) => vm.runInNewContext(`${block}\ndest`, {
    user, nextPath, inviteDest, newPlayerNeedsPhone: needsPhone, isCommanderOrigin: false, encodeURIComponent,
    router: { query }, askFirstScreen: ask, carriedOffer: carried,
    ACADEMY_SIGNUP_NEXT, newPlayerFirstScreen, isInvitedDestination, playerHasReferral, isBrandNewAccount, signupCameFromReferral, defaultSignupNext,
    firstTouchMetadata: () => (paid ? { utm_medium: 'paid' } : null),
    isSafeRelativePath: (p) => typeof p === 'string' && p.startsWith('/') && !p.startsWith('//'),
    safeClubArenaPath: (p) => (p?.startsWith('/hub/club-arena/') ? p : null),
  });
  assert.equal(run({ user: fresh }), '/hub/welcome');
  assert.equal(run({ user: fresh, needsPhone: true }), '/hub/welcome', 'the welcome page comes before the phone offer');
  assert.equal(run({ user: old }), '/hub', 'a returning player keeps the World Hub');
  assert.equal(run({ user: referred }), '/hub', 'a referral signup keeps its old destination');
  assert.equal(run({ user: fresh, query: { signup_referral: 'ABC' } }), '/hub');
  assert.equal(run({ user: fresh, carried: 'SUMMER' }), '/hub', 'a promo code carried through Google is an offer');
  assert.equal(run({ user: fresh, nextPath: '/hub/series/1' }), '/hub/welcome?next=%2Fhub%2Fseries%2F1', 'the welcome comes first and remembers where they were headed');
  assert.equal(run({ user: { ...fresh, user_metadata: { club_join_path: '/hub/club-arena/' } }, nextPath: '/hub/club-arena/' }), '/hub/welcome?next=%2Fhub%2Fclub-arena%2F', 'a plain Club Arena address is not a referral');
  assert.equal(run({ user: old, nextPath: '/hub/series/1' }), '/hub/series/1');
  assert.equal(run({ user: fresh, inviteDest: club }), club);
  assert.equal(run({ user: fresh, paid: true }), '/hub/welcome?next=%2Fhub%2Ftraining', 'an ad keeps its promised page');
});

test('the signup page passes every referral signal to the rule', () => {
  const signup = read('pages/auth/signup.js');
  assert.match(signup, /signupCameFromReferral\(\{\s*signals: \[\s*referralEntry\?\.hasInput,\s*arenaInviteOffer,\s*redditOffer,/);
  assert.match(signup, /readPendingPromoSignupToken\(\) : null,\s*\],\s*metadata,/);
  assert.match(signup, /signupContinueNext\(clubNext, authData\?\.user\?\.user_metadata\)/);
  assert.match(signup, /signupContinueNext\(clubNext, data\?\.user\?\.user_metadata\)/);
  assert.match(signup, /referral,\s*\}\);/);
});

test('the Academy home shows Lesson 1 first and a Skip To The World Hub button for a new signup', () => {
  const home = read('pages/hub/training/academy/index.js');
  assert.match(home, /<AcademyCourseDesk lang=\{courseLang\} signupWelcome=\{router\.query\.welcome === 'signup'\}/);
  const desk = read('src/components/training/academy/AcademyCourseDesk.jsx');
  assert.match(desk, /import \{ ACADEMY_SIGNUP_SKIP \} from '..\/..\/..\/lib\/signupExperience\.mjs';/);
  assert.match(desk, /\{signupWelcome && <Link href=\{ACADEMY_SIGNUP_SKIP\}[^>]*data-academy-signup-skip=""[^>]*>\s*Skip To The World Hub\s*<\/Link>\}/);
  const css = read('src/components/training/academy/AcademyCourseDesk.module.css');
  assert.match(css, /\.skip\.skip \{[^}]*min-height: 48px;/, 'the skip button is a full touch target');
});

test('the phone welcome step names the Academy as the destination', async () => {
  const src = read('pages/hub/verify-phone.js');
  const at = src.indexOf("pathname === '/hub/training/academy'");
  assert.ok(at > 0 && at < src.indexOf("pathname === '/hub/training' ||"), 'the Academy rule precedes the training rule');
  assert.match(src, /return 'Your Free Poker Academy';/);
});

test('the /start browser copy stays byte-identical to the source module', () => {
  const hash = (p) => createHash('sha256').update(read(p)).digest('hex');
  assert.equal(hash('public/start/lib/signupExperience.mjs'), hash('src/lib/signupExperience.mjs'));
});
