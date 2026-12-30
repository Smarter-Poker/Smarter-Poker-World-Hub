/**
 * What VIP says about canceling is what the cancel route does (Dan, 2026-12-30):
 * "Cancel Anytime After The First 10 Days Of Activation" (and make sure that is
 * how its coded and works for cancellations).
 *
 * The route began refusing cancellations in the first ten days on 2026-12-29
 * while the checkout page still promised a plain "Cancel Anytime".
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import {
  VIP_CANCEL_MIN_ACTIVE_DAYS, earliestVipActivation, evaluateVipCancelEligibility,
} from '../src/lib/store/vipPurchaseGuards.mjs';
import { VIP_SIGNUP_PROMO_COPY } from '../src/lib/store/vipSignupPromo.mjs';
import { vipMembershipTerms } from '../src/lib/store/vipStructuredData.mjs';

const root = resolve(import.meta.dirname, '..');
const PHRASE = `Cancel Anytime After The First ${VIP_CANCEL_MIN_ACTIVE_DAYS} Days Of Activation.`;

function* sources(dir) {
  for (const entry of readdirSync(join(root, dir), { withFileTypes: true })) {
    if (entry.name === '__tests__' || entry.name === 'node_modules') continue;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* sources(path);
    else if (/\.(jsx?|tsx?|mjs|cjs)$/.test(entry.name)) yield path;
  }
}

test('the monthly checkout page states the enforced number of days', () => {
  for (const said of [vipMembershipTerms('monthly'), vipMembershipTerms('yearly'),
    VIP_SIGNUP_PROMO_COPY.renewalDisclosure, VIP_SIGNUP_PROMO_COPY.renewalDisclosureShort]) {
    assert.ok(said.endsWith(PHRASE), said);
  }
});

test('no page, email or help answer promises a plain cancel anytime', () => {
  // The first renewal reminder goes out after the ten days are over.
  const reminder = /500 Diamonds And A Month Of VIP\. Cancel Anytime\.|Cancel Anytime Before That Date/g;
  const question = /Can I Cancel Anytime\?/gi;
  const plain = [];
  for (const file of [...sources('pages'), ...sources('src')]) {
    const text = readFileSync(join(root, file), 'utf8').replace(reminder, '').replace(question, '');
    for (const hit of text.matchAll(/cancel(?:ed)?(?: [a-z]+){0,4} any ?time(?! after the first)/gi)) {
      plain.push(`${file}: ${text.slice(Math.max(0, hit.index - 40), hit.index + 40)}`);
    }
  }
  assert.deepEqual(plain, []);
});

test('the Manage page counts from the earliest activation its row proves', () => {
  const start = '2026-12-01T12:00:00.000Z';
  const late = { created_at: '2026-12-04T12:00:00.000Z', current_period_start: start };
  assert.equal(earliestVipActivation(late), start);
  assert.equal(evaluateVipCancelEligibility({ activatedAt: earliestVipActivation(late),
    nowMs: Date.parse('2026-12-11T12:00:00.000Z') }).eligible, true);
  // A renewal moves the period, never the activation.
  assert.equal(earliestVipActivation({ created_at: start, current_period_start: '2027-01-01T12:00:00.000Z' }), start);
  assert.equal(earliestVipActivation(null), null);
});
