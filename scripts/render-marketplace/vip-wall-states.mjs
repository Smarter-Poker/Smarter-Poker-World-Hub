// Renders the VIP wall (/hub/vip-membership) in each of its states, phone and
// desktop, full page. The answers below are fixtures for pictures only: no page
// or route holds them, and the free first week they show is not built yet.
//
//   node scripts/render-marketplace/vip-wall-states.mjs --base http://localhost:3410 --out /tmp/shots --widths 390,1440
import * as F from './fixtures.mjs';
import { launchBrowser, parseArgs, selected, settleForShot, supabaseUrl } from './common.mjs';

const DAY = 24 * 3600e3;
const at = (days) => new Date(Date.now() + days * DAY).toISOString();
const nextMonth = () => { const d = new Date(); return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1)).toISOString(); };
const PRICES = { rabbit_hunt: 5, time_bank_seconds: 5, throwable: 1, bankroll_pro: 25, poker_near_me: 25, personal_assistant: 100, lives: 25, gto_training: 25, custom_avatar: 25 };

const offer = (state) => ({ version: 1, state, regularCents: 2000, firstPeriodCents: state === 'intro' ? 100 : null, termEndsAt: null, afterTermState: null });
const status = (membership, state) => ({
  success: true,
  phoneOffer: { eligible: false, reason: 'claimed' },
  menuOffer: offer(state),
  introOffer: { firstPeriodCents: 100, regularCents: 2000, interval: 'month', eligible: state === 'intro', reason: state === 'intro' ? 'eligible' : 'already_subscribed', checkoutOpensAt: null, bankrollChallenge: null },
  comebackOffer: { eligible: false, firstPeriodCents: 1000, regularCents: 2000, reason: 'never_lapsed' },
  membership: {
    isVip: false, tier: null, expiresAt: null, source: 'none', subscriptionStatus: null, currentPeriodEnd: null,
    cancelAtPeriodEnd: false, recurring: false, canSwitch: false, canCancel: false, partial: false,
    billingPending: false, paymentDue: false, renewalFailed: false, ...membership,
  },
});
const wall = (extra) => ({ success: true, groups: [], prices: PRICES, usage: null, coveredSpend: 0, trial: null, ...extra });
const usage = { rabbitHunts: 61, timeBanks: 38, throwables: 142, resetsAt: nextMonth() };
const recap = { rabbitHunts: 34, timeBanks: 21, throwables: 46, handsWithHud: null, diamondCost: 291 };

export const VIP_WALL_STATES = [
  { name: 'non-member', status: status({}, 'intro'), wall: wall({ usage: { rabbitHunts: 0, timeBanks: 0, throwables: 12, resetsAt: nextMonth() }, coveredSpend: 85 }) },
  { name: 'trial', status: status({ isVip: true, tier: 'trial', source: 'trial' }, 'intro'), wall: wall({ trial: { startedAt: at(-4.9), endsAt: at(2.1), recap: { ...recap, diamondCost: null } } }) },
  { name: 'trial-expired', status: status({}, 'intro'), wall: wall({ trial: { startedAt: at(-7.5), endsAt: at(-0.5), recap } }) },
  { name: 'member', status: status({ isVip: true, tier: 'monthly', source: 'card', recurring: true, subscriptionStatus: 'active', currentPeriodEnd: at(19), expiresAt: at(19), canCancel: true, canSwitch: true }, 'member'), wall: wall({ usage }) },
  { name: 'payment-failed', status: status({ paymentDue: true, renewalFailed: true, currentPeriodEnd: at(-1) }, 'update_card'), wall: wall({ usage }) },
];

const opts = parseArgs(process.argv.slice(2), 'usage: vip-wall-states.mjs --base URL --out DIR [--only name,name] [--widths 390,1440]');
const browser = await launchBrowser();
for (const width of opts.widths) {
  const phone = width < 768;
  for (const s of VIP_WALL_STATES.filter((entry) => selected(entry.name, opts.only))) {
    const ctx = await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, deviceScaleFactor: phone ? 2 : 1, colorScheme: 'dark', bypassCSP: true });
    await F.prep(ctx, { auth: true, role: 'player', populated: true, supabase: supabaseUrl() });
    await ctx.route('**/api/store/vip-membership-status**', (r) => r.fulfill({ json: s.status }));
    await ctx.route('**/api/store/vip-wall**', (r) => r.fulfill({ json: s.wall }));
    await ctx.route('**/rest/v1/rpc/get_my_full_profile**', (r) => r.fulfill({
      headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' },
      json: [{ id: F.USER_ID, username: 'DanB', diamonds: F.BALANCE, is_vip: s.status.membership.isVip, vip_tier: s.status.membership.tier, vip_expires_at: s.status.membership.expiresAt }],
    }));
    const page = await ctx.newPage();
    const problems = [];
    page.on('pageerror', (error) => problems.push(error.message.split('\n')[0]));
    await page.goto(`${opts.base}/hub/vip-membership`, { waitUntil: 'domcontentloaded', timeout: 240000 });
    const want = s.name.replace('-', '_');
    await page.waitForSelector(`[data-vip-wall-state="${want}"]`, { timeout: 60000 }).catch(() => problems.push(`state ${want} never appeared`));
    await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {});
    const file = `${opts.out}/${s.name}-${phone ? 'phone' : 'desktop'}`;
    // The first screen as a player meets it, bars and all, then the whole page.
    await settleForShot(page, { fullPage: false });
    await page.screenshot({ path: `${file}-top.png` });
    await settleForShot(page);
    const overflow = await page.evaluate(() => {
      const wide = document.documentElement.clientWidth;
      return [...document.querySelectorAll('[data-store-section="vip"] *')]
        .filter((el) => { const r = el.getBoundingClientRect(); return r.width > 0 && (r.right > wide + 1 || r.left < -1 || (!String(el.className).includes('srOnly') && el.children.length === 0 && el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).display !== 'inline')); })
        .slice(0, 6).map((el) => `${el.tagName}.${String(el.className).slice(0, 40)} "${(el.textContent || '').slice(0, 30)}"`);
    });
    await page.screenshot({ path: `${file}.png`, fullPage: true, timeout: 60000 });
    console.log(s.name, width, problems.length ? problems : 'ok', overflow.length ? overflow : 'no overflow');
    await ctx.close();
  }
}
await browser.close();
