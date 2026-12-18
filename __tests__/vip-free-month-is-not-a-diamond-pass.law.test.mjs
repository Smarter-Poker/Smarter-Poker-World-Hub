/**
 * LAW: a free VIP month is a free month, never "Paid With Diamonds", and the
 * $1 signup stays on offer to it (Dan, 2026-12-17).
 *
 * WHY THIS BROKE: /api/store/vip-membership-status classified every running
 * VIP term that no Card subscription or Lifetime explained as source
 * 'diamonds'. Phone verification grants a free 30-day term with no paid
 * record, so a member like Capalot was told on Manage My VIP that his
 * "Diamond Pass" expires automatically, and Settings said "Paid With
 * Diamonds", while the store told him he was already a member. The route now
 * asks the database whether the running term has any paid record
 * (vip_running_term_is_complimentary): none means 'complimentary'.
 */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const ROOT = new URL('../', import.meta.url);
const read = (path) => readFile(new URL(path, ROOT), 'utf8');

test('the status route names a free month complimentary, from the checkout rule', async () => {
  const route = await read('pages/api/store/vip-membership-status.js');
  assert.match(route, /readVipRunningTermBlocksCard\(getSupabase\(\), user\.id\)/);
  assert.match(route, /readVipRunningTermIsComplimentary\(getSupabase\(\), user\.id\)/);
  assert.match(
    route,
    /const isComplimentary =\s+termIsComplimentary === true && !subscriptionRef\.startsWith\('diamond_'\);/,
    'only the free-term record makes it complimentary (a never-subscribed Diamond term does not); unknown keeps the old wording'
  );
  assert.match(route, /const isDiamondPass = !isComplimentary && \(/, 'a free month is never a Diamond pass');
  assert.match(route, /\? 'complimentary'/);
  assert.match(
    route,
    /const checkoutOpensAt = termBlocksCard === true \? profile\.vip_expires_at : null;/,
    'checkoutOpensAt only when checkout would really refuse'
  );
});

test('Manage My VIP labels it and offers the $1 signup with the renewal terms', async () => {
  const manage = await read('pages/hub/vip-membership/manage.js');
  const body = manage.match(/function sourceLabel\(source\) \{([\s\S]*?)\n\}/);
  assert.ok(body, 'sourceLabel must stay a pure function');
  const sourceLabel = new Function('source', body[1]);
  assert.equal(sourceLabel('complimentary'), 'Free VIP Month');
  assert.equal(sourceLabel('diamonds'), 'Diamond Pass');
  assert.equal(sourceLabel('card'), 'Card Subscription');
  assert.equal(sourceLabel('lifetime'), 'Lifetime Entitlement');

  assert.match(manage, /signupOffer: body\.introOffer\?\.eligible === true,/, 'the offer comes from the server answer');
  assert.match(manage, /\{membership\.signupOffer && \(/);
  assert.match(manage, /VIP_SIGNUP_PROMO_COPY\.renewalDisclosure/);
  assert.match(manage, /<VipCta href=\{VIP_MONTHLY_PURCHASE_PATH\}>\{VIP_SIGNUP_PROMO_COPY\.activeMemberCta\}<\/VipCta>/);
  assert.match(manage, /membership\.source === 'complimentary'\s+\? 'Your free VIP month ends on its own and never charges a card\.'/);
});

test('Settings never calls a free month "Paid With Diamonds"', async () => {
  const settings = await read('pages/hub/settings.js');
  assert.match(settings, /billingVipSub\?\.source === 'complimentary' \? ' · Free VIP Month' : ''/);
  assert.match(settings, /billingVipSub\?\.source === 'diamonds' \? ' · Paid With Diamonds' : ''/);
});
