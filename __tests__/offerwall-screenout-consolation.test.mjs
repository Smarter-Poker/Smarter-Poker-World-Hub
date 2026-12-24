import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getProvider } from '../src/lib/offerwall/providers.mjs';
import { createMemoryLedger } from '../src/lib/offerwall/settle.mjs';
import {
  SCREENOUT_DISCLOSURE,
  consolationFromListed,
  isScreenoutSignal,
  readListedDiamonds,
  screenoutCredit,
} from '../src/lib/offerwall/screenout.mjs';

const USER = '8cc877ee-af19-488d-b28d-216fb866b996';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('consolation is half the listed Diamonds, floored, and missing listed pays nothing', () => {
  assert.equal(consolationFromListed(147), 73);
  assert.equal(consolationFromListed(1), 0);
  assert.equal(consolationFromListed(0), 0);
  assert.equal(consolationFromListed(undefined), 0);
  assert.equal(readListedDiamonds({ promised_currency: '80' }), 80);
  assert.equal(readListedDiamonds({ promised_usd: '1.47' }), 147);
  assert.equal(readListedDiamonds({ val: '10', raw: '0.10' }), 0);
});

test('screen-out credit adds a provider payout only when the provider paid, and the daily cap clamps it', () => {
  assert.deepEqual(
    screenoutCredit({ listedDiamonds: 100, providerDiamonds: 0, providerPaid: false, dailyRoom: 5000 }),
    { consolation: 50, providerDiamonds: 0, diamonds: 50, want: 50 },
  );
  assert.deepEqual(
    screenoutCredit({ listedDiamonds: 0, providerDiamonds: 12, providerPaid: true, dailyRoom: 5000 }),
    { consolation: 0, providerDiamonds: 12, diamonds: 12, want: 12 },
  );
  assert.deepEqual(
    screenoutCredit({ listedDiamonds: 100, providerDiamonds: 20, providerPaid: true, dailyRoom: 40 }),
    { consolation: 50, providerDiamonds: 20, diamonds: 40, want: 70 },
  );
  assert.equal(SCREENOUT_DISCLOSURE, 'You may not qualify. When the partner reports a screen-out, you get 50% of the listed Diamonds, up to 500 a day.');
  assert.equal(isScreenoutSignal('SCREENOUT'), true);
  assert.equal(isScreenoutSignal('survey_disqualified'), true);
  assert.equal(isScreenoutSignal('credited'), false);
});

test('a repeated screen-out pays once, and a missing listed amount credits only a real provider payout', async () => {
  const ledger = createMemoryLedger();
  const knownUsers = new Set([USER]);
  const first = await ledger.settle({
    provider: 'bitlabs',
    transactionId: 'so-1',
    userId: USER,
    kind: 'screenout',
    diamonds: 0,
    listedDiamonds: 90,
    day: '2026-12-22',
    dailyCap: 5000,
    knownUsers,
  });
  const again = await ledger.settle({
    provider: 'bitlabs',
    transactionId: 'so-1',
    userId: USER,
    kind: 'screenout',
    diamonds: 0,
    listedDiamonds: 90,
    day: '2026-12-22',
    dailyCap: 5000,
    knownUsers,
  });
  assert.equal(first.status, 'screened_out');
  assert.equal(first.diamonds, 45);
  assert.equal(again.status, 'duplicate');
  assert.equal(ledger.balances.get(USER), 45);
  assert.equal(ledger.activity[0].event, 'screened_out');

  const missing = await ledger.settle({
    provider: 'cpx',
    transactionId: 'so-2',
    userId: USER,
    kind: 'screenout',
    diamonds: 0,
    payoutUsd: 0,
    listedDiamonds: 0,
    day: '2026-12-22',
    dailyCap: 5000,
    knownUsers,
  });
  assert.equal(missing.diamonds, 0);
  assert.equal(ledger.balances.get(USER), 45);

  const paid = await ledger.settle({
    provider: 'rapidoreach',
    transactionId: 'so-3',
    userId: USER,
    kind: 'screenout',
    diamonds: 8,
    payoutUsd: 0.08,
    listedDiamonds: 0,
    day: '2026-12-22',
    dailyCap: 5000,
    knownUsers,
  });
  assert.equal(paid.diamonds, 8);
  assert.equal(ledger.balances.get(USER), 53);
});

test('screen-out credits count inside the daily cap with ordinary offerwall credits', async () => {
  const ledger = createMemoryLedger();
  const knownUsers = new Set([USER]);
  await ledger.settle({
    provider: 'bitlabs',
    transactionId: 'credit-1',
    userId: USER,
    kind: 'credit',
    diamonds: 40,
    day: '2026-12-22',
    dailyCap: 50,
    knownUsers,
  });
  const screened = await ledger.settle({
    provider: 'bitlabs',
    transactionId: 'so-cap',
    userId: USER,
    kind: 'screenout',
    diamonds: 0,
    listedDiamonds: 100,
    day: '2026-12-22',
    dailyCap: 50,
    knownUsers,
  });
  assert.equal(screened.diamonds, 10);
  assert.equal(ledger.balances.get(USER), 50);
});

test('live parsers mark documented screen-out callbacks and leave undocumented providers as completions or pending', () => {
  const bitlabs = getProvider('bitlabs');
  const screenout = bitlabs.parse({
    query: { uid: USER, tx: 'b1', type: 'SCREENOUT', val: '0', raw: '0', promised_currency: '60' },
    env: { BITLABS_APP_SECRET: 'secret' },
    requestUrl: 'https://smarter.poker/api/offerwall/bitlabs?uid=x',
  });
  assert.equal(screenout.kind, 'screenout');
  assert.equal(screenout.listedDiamonds, 60);

  const cpx = getProvider('cpx').parse({
    query: { status: '1', trans_id: 'c1', user_id: USER, amount_usd: '1.00', amount_local: '100' },
    env: { CPX_SECURE_HASH: 'hash' },
  });
  assert.equal(cpx.kind, 'credit');

  const offerwallgg = getProvider('offerwallgg').parse({
    query: { user: USER, tx: 'g1', amount: '147', status: 'credited' },
    env: { OFFERWALLGG_SECRET_KEY: 'secret' },
  });
  assert.equal(offerwallgg.kind, 'credit');

  const ggScreen = getProvider('offerwallgg').parse({
    query: { user: USER, tx: 'g2', amount: '0', status: 'screenout', listed_diamonds: '40' },
    env: { OFFERWALLGG_SECRET_KEY: 'secret' },
  });
  assert.equal(ggScreen.kind, 'screenout');
  assert.equal(ggScreen.listedDiamonds, 40);
});

test('the Earn Diamonds panel shows the 50 percent disclosure and keeps the iframe navigation guard', () => {
  const panel = fs.readFileSync(path.join(root, 'src/components/diamond-store/OfferwallEarnPanel.jsx'), 'utf8');
  assert.match(panel, /SCREENOUT_DISCLOSURE/);
  assert.match(panel, /Diamonds/);
  assert.doesNotMatch(panel, /GGs/);
  assert.match(panel, /sandbox="allow-scripts allow-forms allow-same-origin"/);
  assert.doesNotMatch(panel, /sandbox="[^"]*allow-top-navigation/);
  const sql = fs.readFileSync(path.join(root, 'supabase/migrations/20261223012501_offerwall_screenout_consolation.sql'), 'utf8');
  assert.match(sql, /listedDiamonds/);
  assert.match(sql, /floor\(v_listed \* 0\.5\)/);
  assert.doesNotMatch(sql, /v_consolation := 5;/);
  assert.doesNotMatch(sql, /daily max of 3|at most 3 times/i);
});
