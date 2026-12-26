/**
 * LAW: a payment is worth its whole cents, and is counted once (2026-12-25).
 *
 * Why it broke: Math.floor(0.29 * 100) is 28, because the product is
 * 28.999999999999996. And a reversal is stored as two rows with the status
 * `reversed` (the credit it took back, and itself), which three readers counted
 * as two payments.
 */
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import { normalizeOffer } from '../src/lib/offerwall/adapters/contract.mjs';
import { parseOfferyPostback } from '../src/lib/offerwall/adapters/offery.mjs';
import { diamondsFromProviderCurrency, diamondsFromUsd } from '../src/lib/offerwall/money.mjs';
import { getProvider } from '../src/lib/offerwall/providers.mjs';
import { buildMicroTaskPnlScorecard } from '../src/lib/offerwall/engine/pnlScorecard.mjs';
import { detectPartnerAnomalies } from '../src/lib/offerwall/engine/sync.mjs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('every amount pays its exact whole Diamonds, never one less and never one more', () => {
  assert.deepEqual([0.29, '1.15', -0.29, 0.009999, 0.289999].map((usd) => diamondsFromUsd(usd, 1)), [29, 115, -29, 0, 28]);
  // Integer arithmetic is the reference: millionths of a dollar, and hundredths of a share.
  const check = (micros, percent) => {
    const exact = Number((BigInt(micros) * BigInt(percent)) / 1_000_000n);
    const usd = (micros / 1e6).toFixed(6);
    assert.equal(diamondsFromUsd(usd, percent / 100), exact, `$${usd} at ${percent}%`);
  };
  for (let cents = 1; cents <= 20_000; cents += 1) check(cents * 10_000, 100);
  for (const percent of [50, 57, 70, 85, 100]) {
    for (let micros = 1; micros < 90_000_000; micros += 7_919) check(micros, percent);
    // One millionth of a dollar under a whole cent is still under it.
    for (let cents = 1; cents <= 5_000; cents += 1) check(cents * 10_000 - 1, percent);
  }
  assert.deepEqual([diamondsFromProviderCurrency(100, 0.29), diamondsFromProviderCurrency('115', 1)], [29, 115]);
});

test('a task lists, and its steps list, what its payment pays', () => {
  for (const usd of ['0.29', '0.57', '1.15', '2.30', '4.35']) {
    const offer = normalizeOffer({ id: '1', provider: 'offery', title: 'A', clickUrl: 'https://offery.io/c', payoutUsd: usd, milestones: [{ title: 'Install', payout: usd }] }, {});
    const cents = Math.round(Number(usd) * 100);
    const paid = getProvider('admantum').parse({ query: { user_id: 'u', offer_id: '1', transaction_id: 't', status: '1', payout: usd }, env: {} });
    const offery = parseOfferyPostback({ query: { payout: usd, reward: '1' }, env: {} });
    assert.deepEqual([offer.payoutDiamonds, offer.milestones[0].payoutDiamonds, paid.diamonds, offery.listedDiamonds], [cents, cents, cents, cents], usd);
  }
});

test('no offerwall file turns dollars into Diamonds by itself', () => {
  const folder = new URL('../src/lib/offerwall/', import.meta.url);
  for (const name of readdirSync(folder, { recursive: true }).map(String).filter((item) => item.endsWith('.mjs') && item !== 'money.mjs')) {
    assert.doesNotMatch(readFileSync(new URL(name, folder), 'utf8'), /Math\.(?:floor|trunc)\([^\n]*\*\s*(?:100\b|DIAMONDS_PER_USD|share\b)/, name);
  }
});

test('a payment taken back is counted once', () => {
  const at = '2026-12-24T12:00:00Z';
  const credit = (status) => ({ provider: 'offery', kind: 'credit', status, payout_usd: 1, diamonds: 100, created_at: at });
  const reversal = { provider: 'offery', kind: 'reversal', status: 'reversed', payout_usd: 1, diamonds: -100, created_at: at };
  const rate = (rows) => detectPartnerAnomalies({ providers: [{ id: 'offery', enabled: true }], ledgerRows: rows, now: Date.parse('2026-12-25T12:00:00Z') })[0]?.reversalRate;
  const good = (count) => Array.from({ length: count }, () => credit('credited'));
  assert.equal(rate([...good(8), credit('reversed'), reversal]), undefined, '1 of 9 is 11%, under the 15% line; counted twice it read 20%');
  assert.equal(rate([...good(3), credit('reversed'), reversal]), 0.25);

  const { totals } = buildMicroTaskPnlScorecard({ ledgerRows: [credit('credited'), credit('reversed'), reversal] });
  assert.deepEqual([totals.reversalCount, totals.reversedDiamonds, totals.grossPartnerUsd, totals.netPartnerUsd], [1, 100, 2, 1]);
  assert.match(read('pages/api/offerwall/launch.js'), /\.eq\('status', 'reversed'\)[\s\S]{0,140}\.eq\('kind', 'reversal'\)\s*\.limit\(CHARGEBACK_REVERSAL_LIMIT\)/);
  assert.match(read('src/lib/offerwall/engine/sync.mjs'), /select\('provider,kind,status,created_at'\)/);
});
