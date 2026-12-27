/**
 * LAW: PHONE VERIFICATION PAYS 500 DIAMONDS, NEVER A VIP MONTH (Dan, 2026-12-17).
 *
 * Two rulings the same evening, 18:55 and 18:57 Chicago:
 *   "eliminate the 'verify your phone number' for one month free vip, that
 *    doesn't exist anymore, its $1 VIP Only."
 *   "no don't retire it completly, they can still get 500 diamonds for
 *    verifying there phone number... make that the promo and thing to do to
 *    get more phone number validations."
 *
 * History, so the next reader knows why the old rule existed:
 *   - 2026-07-26 to 2026-10-07: verify-otp gave a VIP window (90 days, cut to
 *     30) for owning a phone; it was the anti-multi-account carrot.
 *   - 2026-10-07: the phone became the whole welcome package (30-day VIP card
 *     + 500 Diamonds under Mint op signup:<uid>), paid once, first
 *     verification only, never to a throwaway inbox.
 *   - 2026-12-14: "if they verify there phone number they will still get 1
 *     month vip, but only vip." The 500 Diamonds moved to the paid $1 signup.
 *   - 2026-12-17 (this law): the VIP month is gone; the phone pays 500
 *     Diamonds once per account (op signup:<uid>, the same lifetime-once op,
 *     so nobody paid at birth or before 2026-12-14 is paid twice). The $1
 *     signup keeps its own, separate 500 Diamonds (op vip-signup:<uid>) and
 *     25 chips; neither blocks the other.
 *
 * What stays: phone verification itself (the anti-multi-account control),
 * the duplicate-number refusal, number change, second-factor rebind and the
 * code flow. Nobody's VIP time is shortened: verify-otp no longer touches
 * is_vip or vip_expires_at at all, so a month already granted runs out on its
 * own date.
 *
 * Pins:
 *   1. verify-otp writes no VIP column and mints exactly the 500 under
 *      signup:<uid>, first verification only, never for a disposable email,
 *      only when the welcome ledger says the account is unpaid.
 *   2. ensure-profile grants no VIP at birth, phone or not.
 *   3. No page, component, library, email, help answer or public file
 *      advertises a free VIP month (or 30 days of VIP) for verifying a phone.
 *   4. Nothing pays the phone_verified catalog action through
 *      award_diamonds_v2 (app code or SQL), so the catalog's 500 (migration
 *      20261218013911, kept in step for the drift check) can never pay on top
 *      of the Mint's 500.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import assert from 'node:assert/strict';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(root, p), 'utf8');
/** Source with comments removed, so prose cannot satisfy or trip a pin. */
const code = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

test('verify-otp never writes a VIP column', () => {
  const route = code(read('pages/api/sms/verify-otp.js'));
  assert.doesNotMatch(route, /\bis_vip\s*[:=]|updateFields\.(is_vip|vip_expires_at|vip_tier)|vip_expires_at\s*[:=]|vip_tier\s*[:=]/,
    'phone verification grants no VIP and never shortens or revokes existing VIP time');
  assert.doesNotMatch(route, /PHONE_VIP_TRIAL_DAYS/);
  assert.match(route, /const vipGranted\s*=\s*false;/, 'the response keeps vipGranted for older clients, always false');
  assert.match(route, /vipDays: 0,/, 'the response keeps vipDays for older clients, always 0');
});

test('verify-otp pays 500 Diamonds once, first verification only, never to a throwaway inbox', () => {
  const route = code(read('pages/api/sms/verify-otp.js'));
  assert.match(route, /const PHONE_VERIFY_DIAMONDS = 500;/);
  assert.equal((route.match(/rpc\('fn_ca_mint'/g) || []).length, 1, 'exactly one mint');
  assert.match(route, /p_amount: PHONE_VERIFY_DIAMONDS,/);
  assert.match(route, /p_op_id: `signup:\$\{authedUserId\}`,/, 'the lifetime-once welcome op, so a replay pays nothing');
  assert.match(route, /p_class: 'promotional',/);
  assert.doesNotMatch(route, /vip-signup:/, 'the $1 signup op belongs to the Stripe webhook');
  assert.match(route, /const firstVerification = profile\.phone_verified !== true;/);
  assert.match(route, /if \(!isDisposable && firstVerification\) \{/);
  assert.match(route, /welcomePackageAlreadyPaid\(supabase, authedUserId, profile\.created_at\)/,
    'accounts paid at birth or by an older path are never paid twice');
  assert.match(route, /reason: 'unknown'/, 'an unreadable ledger fails closed and pays nothing');
  // The mint comes after the verified row is saved, never before.
  assert.ok(route.indexOf("rpc('fn_ca_mint'") > route.indexOf(".from('profiles')\n                  .update(updateFields)"),
    'the Diamonds are minted only after the verification is saved');
});

test('ensure-profile grants no VIP at birth, phone or not', () => {
  const route = code(read('pages/api/auth/ensure-profile.js'));
  assert.match(route, /is_vip: false,\s*\n\s*vip_tier: null,\s*\n\s*vip_expires_at: null,/);
  assert.doesNotMatch(route, /is_vip: !isDisposable && phoneVerified/);
  assert.doesNotMatch(route, /vipDays: \(!isDisposable && phoneVerified\) \? 30/);
});

/* Every way a surface has said "verify your phone for a free VIP month". */
const PHONE_VIP_MONTH_COPY = [
  /free VIP month/i,
  /VIP month on phone/i,
  /month of VIP free/i,
  /1 month free VIP/i,
  /free 30-day VIP/i,
  /30-day free VIP/i,
  /30 days free VIP/i,
  /30-day VIP on phone/i,
  /\+ 30-day VIP/i,
];
/* Separate promotions that do grant VIP and are not about phone verification. */
const ALLOWED = [
  /welcome.?back/i, // the Welcome-Back Offer (25 chips + 500 Diamonds + 1-Month VIP)
  /reddit/i, // the Reddit /start bonus
  // A complimentary term a member already holds (a promotion, or a phone
  // month granted before 2026-12-17) is described as it runs out; that is a
  // status, not an offer for verifying a phone (#4269's membership screens).
  /complimentary/i,
  /free VIP month ends on its own/i,
  /^\s*title = 'Your Free VIP Month Has Ended';$/, // the same term, once it is over: the $1 card (2026-12-26)
];

function walk(dir, out) {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name.startsWith('.')) continue;
    const full = join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) walk(full, out);
    else if (/\.(js|jsx|mjs|cjs|ts|tsx|json|md|html|txt)$/.test(name) && st.size < 3_000_000) out.push(full);
  }
  return out;
}

test('no surface advertises a free VIP month for verifying a phone', () => {
  const hits = [];
  for (const top of ['pages', 'src', 'public']) {
    for (const file of walk(join(root, top), [])) {
      const rel = relative(root, file);
      const text = /\.(md|json|html|txt)$/.test(rel) ? readFileSync(file, 'utf8') : code(readFileSync(file, 'utf8'));
      text.split('\n').forEach((line, i) => {
        if (!PHONE_VIP_MONTH_COPY.some((re) => re.test(line))) return;
        if (ALLOWED.some((re) => re.test(line) || re.test(rel))) return;
        hits.push(`${rel}:${i + 1}: ${line.trim().slice(0, 160)}`);
      });
    }
  }
  assert.deepEqual(hits, [], 'phone verification pays 500 Diamonds, never a VIP month (Dan, 2026-12-17)');
});

test('the shared offer terms and copy promise 500 Diamonds and no VIP', async () => {
  const terms = await import('../src/lib/store/phoneWelcomeOfferTerms.mjs');
  assert.equal(terms.PHONE_WELCOME_DIAMONDS, 500);
  assert.equal(terms.PHONE_WELCOME_VIP_DAYS, 0);
  const words = terms.phoneOfferCopy({});
  assert.match(words.title, /500 Free Diamonds/);
  for (const key of ['title', 'copy', 'amount', 'unit', 'note']) assert.doesNotMatch(words[key], /VIP|Month/, key);
  const promo = await import('../src/lib/store/vipSignupPromo.mjs');
  assert.equal(promo.VIP_SIGNUP_PROMO.phoneDiamonds, 500);
  assert.equal(promo.VIP_SIGNUP_PROMO.phoneVipDays, 0);
  // The $1 signup's own 500 Diamonds and 25 chips are unchanged and separate.
  assert.equal(promo.VIP_SIGNUP_PROMO.diamonds, 500);
  assert.equal(promo.VIP_SIGNUP_PROMO.chips, 25);
});

/* The catalog action phone_verified shows 500 to match what the Mint pays
 * (migration 20261218013911 keeps the catalog in step for
 * scripts/check-reward-catalog-drift.mjs). Nothing may also pay it through
 * award_diamonds_v2, or a verification would be paid 500 twice. */
test('no source file pays the phone_verified catalog action through award_diamonds_v2', async () => {
  const hits = [];
  const sources = [];
  for (const top of ['pages', 'src', 'scripts', 'lib']) {
    try { walk(join(root, top), sources); } catch { /* directory absent */ }
  }
  for (const file of sources) {
    if (!/\.(js|jsx|mjs|cjs|ts|tsx)$/.test(file)) continue;
    const rel = relative(root, file);
    if (rel === 'src/config/diamondRewards.js') continue; // the display catalog itself
    const text = code(readFileSync(file, 'utf8'));
    if (!/phone_verified['"`]/.test(text)) continue;
    if (/award_diamonds_v2|awardDiamonds|p_action_key|actionKey/.test(text)) hits.push(rel);
  }
  assert.deepEqual(hits, [], 'the 500 phone Diamonds are paid by the Mint in verify-otp only');
  const otp = code(read('pages/api/sms/verify-otp.js'));
  assert.doesNotMatch(otp, /award_diamonds_v2|p_action_key/);
  const claim = code(read('pages/api/rewards/claim.js'));
  assert.match(claim, /if \(reward\.serverOnly\)/, 'the generic claim door still refuses server-only actions');
  const { REWARDS } = await import('../src/config/diamondRewards.js');
  assert.equal(REWARDS.phone_verified.serverOnly, true);
  assert.equal(REWARDS.phone_verified.diamonds, 500);
});

test('no installed-function migration pays phone_verified through award_diamonds_v2', () => {
  const dir = join(root, 'supabase/migrations');
  const offenders = readdirSync(dir)
    .filter((f) => /^\d{14}_.*\.sql$/.test(f))
    .filter((f) => {
      const sql = readFileSync(join(dir, f), 'utf8').replace(/--[^\n]*/g, '');
      return /award_diamonds_v2\s*\([^;]*'phone_verified'/s.test(sql);
    });
  assert.deepEqual(offenders, []);
});
