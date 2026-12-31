// Renders what a paying VIP member meets around a charge: the cancel screen,
// the failed payment banner (Manage and Settings), and the value statement with
// its quiet line. Answers are fixtures for pictures only. The cancel screen is
// reached by clicking, and the run fails unless Cancel VIP is inside the first
// screen both times.
//
//   node scripts/render-marketplace/vip-retention-states.mjs --base http://localhost:3410 --out /tmp/shots --widths 390,1280
import * as F from './fixtures.mjs';
import { launchBrowser, parseArgs, selected, settleForShot, supabaseUrl } from './common.mjs';

const END = '2027-01-11T21:30:37+00:00';
const PRICES = { rabbit_hunt: 5, time_bank_seconds: 5, throwable: 1, bankroll_pro: 25, poker_near_me: 25, personal_assistant: 100, lives: 25, gto_training: 25, custom_avatar: 25 };
const events = [{ kind: 'Signup', at: '2026-12-11T21:30:37.000Z', cents: 100, chips: 25, diamonds: 500, club: null, followUp: null }];
const renewal = { kind: 'Renewal', at: '2027-01-11T21:30:37.000Z', cents: 2000, chips: 25, diamonds: 500 };
const billing = (extra) => ({ invoices: [{ date: '2026-12-11T21:30:37.000Z', status: 'Paid', cents: 100, pdf: null }], partial: false, nextAttempt: null, nextAmountCents: 2000,
  switchLocked: true, currentSince: '2026-12-11T21:30:37.000Z', subscriptionStart: '2026-12-11T21:30:37.000Z', tier: 'monthly', periodEnd: END, cancelAtPeriodEnd: false, cancelAt: null, status: 'active', ...extra });
const member = (extra, bill, list = events) => ({
  isVip: true, tier: 'monthly', expiresAt: END, source: 'card', subscriptionStatus: 'active', currentPeriodEnd: END, cancelAtPeriodEnd: false,
  recurring: true, canSwitch: false, canCancel: true, partial: false, billingPending: false, paymentDue: false, renewalFailed: false,
  history: { partial: false, reference: null, originalSignup: '2026-12-11T21:30:37.000Z', signupAnniversary: 0, usage: [{ label: 'Rabbit Hunts', count: 20 }], events: list, billing: billing(bill) }, ...extra });
const failed = member({ isVip: false, recurring: false, subscriptionStatus: null, source: 'none', paymentDue: true, renewalFailed: true, currentPeriodEnd: '2027-02-11T21:30:37+00:00' },
  { status: 'past_due', periodEnd: '2027-02-11T21:30:37+00:00', nextAttempt: '2027-01-14T21:30:37.000Z', nextAmountCents: null });
const wall = { success: true, groups: [], prices: PRICES, coveredSpend: 0, trial: null, asOf: '2026-12-24T18:00:00.000Z',
  usage: { rabbitHunts: 20, timeBanks: 38, throwables: 142, resetsAt: '2027-01-01T00:00:00.000Z' }, nextCharge: { at: END, cents: 2000, first: true } };
const MANAGE = '/hub/vip-membership/manage';

const openCancel = async (page, fail) => {
  const inView = (box, height) => box && box.y >= 0 && box.y + box.height <= height;
  const { height } = page.viewportSize();
  const first = page.getByRole('button', { name: 'Cancel VIP' }).first();
  await first.waitFor({ timeout: 60000 });
  if (!inView(await first.boundingBox(), height)) fail('Cancel VIP is not on the first screen of Manage');
  await page.screenshot({ path: `${page.shotName}-before.png` });
  await first.click();
  const confirm = page.getByRole('dialog').getByRole('button', { name: 'Cancel VIP' });
  await confirm.waitFor();
  if (!inView(await confirm.boundingBox(), height)) fail('Cancel VIP is not on the first view of the cancel screen');
};
const seeUpdate = async (page, fail) => {
  const button = page.locator('[data-vip-payment-banner]').getByRole('button', { name: 'Update Card' });
  await button.waitFor({ timeout: 60000 });
  const box = await button.boundingBox();
  if (box.y + box.height > page.viewportSize().height - 72) fail('Update Card is not on the first screen of Manage');
};
const tapCancel = async (page, fail) => {
  await openCancel(page, fail);
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel VIP' }).click();
  const receipt = page.getByRole('status', { name: 'VIP Cancellation Confirmed' });
  await receipt.waitFor({ timeout: 20000 });
  if (!await receipt.evaluate(el => el === document.activeElement && el.getBoundingClientRect().top >= 0 &&
    el.getBoundingClientRect().bottom <= innerHeight)) fail('Receipt did not take focus in view');
  if (!/Will Not Be Charged For Another Renewal.*Until January 11, 2027/.test(await receipt.innerText())) fail('Receipt missing renewal or end date');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await receipt.waitFor({ timeout: 20000 });
};

const STATES = [
  { name: 'cancel-first-charge', path: MANAGE, membership: member(), act: openCancel },
  { name: 'cancel-later-charge', path: MANAGE, membership: member({}, { switchLocked: false }, [renewal, ...events]), act: openCancel },
  { name: 'cancel-done', path: MANAGE, membership: member(), act: tapCancel },
  { name: 'cancel-payment-failed', path: MANAGE, membership: failed, act: openCancel },
  { name: 'payment-failed-manage', path: MANAGE, membership: failed, act: seeUpdate },
  { name: 'payment-failed-settings', path: '/hub/settings?section=billing', membership: failed, ready: '[data-vip-payment-banner]' },
  { name: 'payment-failed-vip-page', path: '/hub/vip-membership', membership: failed, ready: '[data-vip-wall-state="payment_failed"]' },
  { name: 'value-statement', path: '/hub/vip-membership', membership: member(), ready: '[data-vip-usage-nudge]' },
  { name: 'value-statement-unread', path: '/hub/vip-membership', membership: member(), wall: { ...wall, prices: null, nextCharge: null, usage: { ...wall.usage, throwables: null } }, ready: '[data-vip-wall-state="member"]' },
];

const opts = parseArgs(process.argv.slice(2), 'usage: vip-retention-states.mjs --base URL --out DIR [--only name,name] [--widths 390,1280]');
const browser = await launchBrowser();
let bad = 0;
for (const width of opts.widths) {
  const phone = width < 768;
  for (const s of STATES.filter((entry) => selected(entry.name, opts.only))) {
    const ctx = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, deviceScaleFactor: phone ? 2 : 1, colorScheme: 'dark', bypassCSP: true });
    // Anything the fixtures do not answer is refused here: a dev server that
    // compiles every route the page touches runs a small machine out of memory.
    await ctx.route(/localhost:\d+\/(?:api|hub\/club-arena)\//, (r) => r.fulfill({ status: 503, json: { success: false } }));
    await F.prep(ctx, { auth: true, role: 'player', populated: true, supabase: supabaseUrl() });
    const status = { success: true, phoneOffer: { eligible: false, reason: 'claimed' },
      menuOffer: { version: 1, state: s.membership.renewalFailed ? 'update_card' : 'member', regularCents: 2000, firstPeriodCents: null, termEndsAt: null, afterTermState: null },
      introOffer: { firstPeriodCents: 100, regularCents: 2000, interval: 'month', eligible: false, reason: 'already_subscribed', checkoutOpensAt: null, bankrollChallenge: null },
      membership: s.membership };
    await ctx.route('**/api/store/vip-membership-status**', (r) => r.fulfill({ json: status }));
    await ctx.route('**/api/store/vip-wall**', (r) => r.fulfill({ json: s.wall || wall }));
    await ctx.route('**/api/store/cancel-vip', (r) => {
      status.membership = member({ cancelAtPeriodEnd: true, canCancel: false }, { cancelAtPeriodEnd: true });
      return r.fulfill({ json: { success: true, cancelAtPeriodEnd: true, currentPeriodEnd: END, notification: 'recorded' } });
    });
    await ctx.route('**/rest/v1/rpc/get_my_full_profile**', (r) => r.fulfill({
      headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' },
      json: [{ id: F.USER_ID, username: 'DanB', diamonds: F.BALANCE, is_vip: s.membership.isVip, vip_tier: s.membership.tier, vip_expires_at: s.membership.expiresAt }],
    }));
    const page = await ctx.newPage();
    const problems = [];
    page.shotName = `${opts.out}/${s.name}-${phone ? 'phone' : 'desktop'}`;
    page.on('pageerror', (error) => problems.push(error.message.split('\n')[0]));
    await page.goto(`${opts.base}${s.path}`, { waitUntil: 'domcontentloaded', timeout: 240000 });
    try {
      if (s.ready) await page.waitForSelector(s.ready, { timeout: 90000 });
      if (s.act) await s.act(page, (line) => problems.push(line));
      if (s.path.includes('settings')) await page.locator(s.ready).scrollIntoViewIfNeeded();
    } catch (error) { problems.push(error.message.split('\n')[0]); }
    await page.waitForTimeout(1200);
    if (!s.act) await settleForShot(page, { fullPage: false }).catch(() => {});
    await page.screenshot({ path: `${page.shotName}.png` });
    if (problems.length) bad += 1;
    console.log(s.name, width, problems.length ? problems : 'ok');
    await ctx.close();
  }
}
await browser.close();
process.exitCode = bad ? 1 : 0;
