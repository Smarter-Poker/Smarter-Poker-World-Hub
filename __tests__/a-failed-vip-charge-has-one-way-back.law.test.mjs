/**
 * A FAILED VIP CHARGE HAS ONE WAY BACK (2026-12-24).
 *
 * VIP from the card is off while a charge is unpaid. The VIP page said so, but
 * Manage put the button in its second panel and Settings told the same member
 * "No Active Membership" and offered a second signup that checkout refuses.
 * One banner, one button, one set of words; and one notification for each
 * failed invoice however often Stripe retries it.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createElement, loadJsx, renderToStaticMarkup } from './helpers/render-jsx.mjs';
import { buildVipPaymentFailedNotice, deliverVipLifecycleNotice } from '../src/lib/store/vipLifecycleNotices.mjs';
import { VIP_PAYMENT_FAILED_COPY as copy } from '../src/lib/store/vipPaymentFailedCopy.mjs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const { VipPaymentBanner } = await loadJsx('src/components/vip/VipPaymentBanner.jsx');
const draw = (props) => renderToStaticMarkup(createElement(VipPaymentBanner, props));

const USER = '11111111-1111-4111-8111-111111111111';
const subscription = (invoice) => ({ id: 'sub_1', customer: 'cus_1', livemode: false, latest_invoice: invoice });
const invoice = (id, extra = {}) => ({
  id, subscription: 'sub_1', customer: 'cus_1', livemode: false, currency: 'usd', status: 'open', paid: false,
  billing_reason: 'subscription_cycle', amount_due: 2000, next_payment_attempt: 1800000000, ...extra,
});
const failed = (id, extra) => buildVipPaymentFailedNotice({ subscription: subscription(id), invoice: invoice(id, extra), status: 'past_due' });

/** notifications as a table with a primary key; nothing leaves the test. */
function database() {
  const rows = new Map();
  const chain = (answer) => {
    const q = new Proxy({}, { get: (_, name) => (name === 'then' ? (ok) => ok(answer()) : name === 'maybeSingle' ? async () => answer() : () => q) });
    return q;
  };
  return {
    rows,
    from: (table) => table === 'profiles' ? chain(() => ({ data: { email: 'member@example.test' }, error: null })) : {
      select: () => ({ eq: () => ({ eq: () => ({ in: (_, keys) => ({ limit: async () => ({
        data: [...rows.values()].filter((row) => keys.includes(row.data.dedupe_key)).map(({ id }) => ({ id })), error: null }) }) }) }) }),
      insert: (row) => chain(() => {
        if (rows.has(row.id)) return { data: null, error: { code: '23505', message: 'duplicate key notifications_pkey' } };
        rows.set(row.id, row);
        return { data: { id: row.id }, error: null };
      }),
      update: () => ({ eq: async () => ({ error: null }) }),
    },
  };
}

test('the banner has one button and says access is off until the charge clears', () => {
  for (const html of [draw({}), draw({ onUpdateCard() {}, detail: 'Your Card Is Tried Again On January 14, 2027.' })]) {
    assert.equal((html.match(/<button|<a /g) || []).length, 1);
    assert.match(html, /VIP Access From Your Card Is Off Until The Charge Clears\./);
    assert.match(html, />Update Card</);
  }
  assert.match(draw({}), /href="\/hub\/vip-membership\/manage"/);
  assert.doesNotMatch(draw({}), /null|undefined|Tried Again/);
});

test('Manage opens the existing card page from it, and Settings shows it in place of a signup', () => {
  const manage = read('pages/hub/vip-membership/manage.js');
  assert.match(manage, /showPaymentBanner && \(\s*<VipPaymentBanner\s+onUpdateCard=\{openBillingPortal\}/);
  assert.ok(manage.indexOf('<VipPaymentBanner') < manage.indexOf('<VipLead'), 'straight under the page title');
  const settings = read('pages/hub/settings.js');
  assert.match(settings, /payment_failed && <VipPaymentBanner \/>/);
  assert.match(settings, /\) : vipResolved && !billingVipSub\?\.payment_failed && \(\s*<VipUpgradePrompt/);
  assert.match(read('src/components/vip/VipWall.jsx'), /line = `\$\{VIP_PAYMENT_FAILED_COPY\.accessOff\}/);
});

test('the notification: the amount, that access is off until the charge clears, and the card', () => {
  assert.equal(failed('in_1').message,
    'Your $20 VIP Renewal Did Not Go Through. VIP Access From Your Card Is Off Until The Charge Clears. Update Your Card To Get VIP Back, With This Month\'s 20 Promo Chips And 500 Diamonds.');
  assert.ok(failed('in_1').email.text.includes(copy.accessOff));
});

test('three attempts on one invoice, two at once, are one notification; the next invoice is a second', async () => {
  const supabase = database();
  let emails = 0;
  const send = (notice) => deliverVipLifecycleNotice({ supabase, userId: USER, notice, sendEmail: async () => { emails += 1; return { ok: true }; } });
  await Promise.all([send(failed('in_1')), send(failed('in_1'))]);
  await send(failed('in_1', { next_payment_attempt: 1800300000 }));
  await send(failed('in_1', { next_payment_attempt: null }));
  assert.equal(supabase.rows.size, 1);
  assert.equal(emails, 1);
  await send(failed('in_2'));
  assert.equal(supabase.rows.size, 2);
});
