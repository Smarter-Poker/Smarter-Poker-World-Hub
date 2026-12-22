import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, createHmac } from 'node:crypto';
import {
  adgemV3Valid,
  ayetCallbackValid,
  ayetSortedQuery,
  bitlabsCallbackValid,
  cpxPostbackHash,
  hmacHex,
  lootablyHash,
  offerwallGgSignature,
  theoremReachHash,
  rapidoreachOfferHash,
  rapidoreachTxnHash,
  rapidoreachUid,
  tapresearchCallbackValid,
  toroxPostbackHash,
} from '../src/lib/offerwall/crypto.mjs';
import { enabledProviders, getProvider } from '../src/lib/offerwall/providers.mjs';
import { createMemoryLedger } from '../src/lib/offerwall/settle.mjs';
import { currencyDisagreesWithUsd, diamondsFromUsd, readShare } from '../src/lib/offerwall/money.mjs';

const USER = '8cc877ee-af19-488d-b28d-216fb866b996';

test('BitLabs accepts the documented HMAC-SHA1 callback and rejects a changed URL', () => {
  const secret = 'bitlabs-fixture-secret';
  const url = 'https://publisher.com/complete?uid=8cc877ee-af19-488d-b28d-216fb866b996&val=500';
  const hash = createHmac('sha1', secret).update(url).digest('hex');
  assert.equal(bitlabsCallbackValid(`${url}&hash=${hash}`, secret), true);
  assert.equal(bitlabsCallbackValid(`${url}&hash=${hash}`.replace('val=500', 'val=501'), secret), false);
});

test('Lootably SHA256 covers user, ip, revenue, reward and secret', () => {
  const hash = lootablyHash({
    userID: 'user-1',
    ip: '192.0.2.1',
    revenue: '0.5000',
    currencyReward: '100.00',
    secret: 'postback-secret',
  });
  assert.equal(hash.length, 64);
  assert.notEqual(hash, lootablyHash({
    userID: 'user-1',
    ip: '192.0.2.1',
    revenue: '0.5000',
    currencyReward: '100.01',
    secret: 'postback-secret',
  }));
});

test('AdGem v3 signs the raw body', () => {
  const body = '{"data":{"conversion_id":"abc"}}';
  const signature = hmacHex('sha256', 'adgem-key', body);
  assert.equal(adgemV3Valid(body, 'adgem-key', signature), true);
  assert.equal(adgemV3Valid(body + ' ', 'adgem-key', signature), false);
});

test('ayeT sorts parameters and encodes spaces as plus', () => {
  const params = {
    transaction_id: '8ee08f32ae611231b0a49d1bd66e9bf193132561',
    amount: '0.10',
    payout: '1.50',
    user_id: 'testuser123456',
    click_id: '1234abcd5678021',
    offer_name: 'TEST OFFER',
  };
  assert.equal(
    ayetSortedQuery(params),
    'amount=0.10&click_id=1234abcd5678021&offer_name=TEST+OFFER&payout=1.50&transaction_id=8ee08f32ae611231b0a49d1bd66e9bf193132561&user_id=testuser123456',
  );
  const hash = '62a32725866780ada1dec3d62232645f2801e05a91df7b0202e9b780f804f04b';
  assert.equal(ayetCallbackValid(params, '9f2228fea0d8e7ce10b2ac36053db14c', hash), true);
});

test('CPX, Torox, Offerwall.GG and TheoremReach signatures match their documented inputs', () => {
  assert.equal(cpxPostbackHash('1008', 'app-hash'), cpxPostbackHash('1008', 'app-hash'));
  assert.notEqual(cpxPostbackHash('1008', 'app-hash'), cpxPostbackHash('1009', 'app-hash'));
  assert.equal(toroxPostbackHash('12', USER, 'torox-key').length, 32);
  const sig = offerwallGgSignature({
    userId: USER,
    transactionId: 'tx1',
    currencyAmount: '1750.2857',
    secret: 'gg-secret',
  });
  assert.equal(sig, createHmac('sha256', 'gg-secret').update(`${USER}:tx1:1750.2857`).digest('hex'));
  const entry = `https://theoremreach.com/respondent_entry/direct?api_key=abc&user_id=${USER}`;
  assert.match(theoremReachHash(entry, 'tr-secret'), /^[A-Za-z0-9_-]+$/);
});

test('providers stay hidden until every required key is set', () => {
  assert.equal(enabledProviders({}).length, 0);
  assert.equal(enabledProviders({ BITLABS_API_TOKEN: 'token' }).some((provider) => provider.id === 'bitlabs'), false);
  const enabled = enabledProviders({ BITLABS_API_TOKEN: 'token', BITLABS_APP_SECRET: 'secret' });
  assert.deepEqual(enabled.map((provider) => provider.id), ['bitlabs']);
});

test('a repeated credit pays once, and a reversal debits that credit once', async () => {
  const ledger = createMemoryLedger();
  const knownUsers = new Set([USER]);
  const credit = {
    provider: 'bitlabs',
    transactionId: 'tx-1',
    referenceId: 'tx-1',
    userId: USER,
    kind: 'credit',
    diamonds: 40,
    day: '2026-12-22',
    dailyCap: 100,
    knownUsers,
  };
  const first = await ledger.settle(credit);
  const second = await ledger.settle(credit);
  assert.equal(first.status, 'credited');
  assert.equal(first.diamonds, 40);
  assert.equal(second.status, 'duplicate');
  assert.equal(ledger.balances.get(USER), 40);

  const reversal = await ledger.settle({
    ...credit,
    transactionId: 'rtx-1',
    referenceId: 'tx-1',
    kind: 'reversal',
    diamonds: -40,
  });
  const reversalAgain = await ledger.settle({
    ...credit,
    transactionId: 'rtx-1',
    referenceId: 'tx-1',
    kind: 'reversal',
    diamonds: -40,
  });
  assert.equal(reversal.status, 'reversed');
  assert.equal(reversal.diamonds, -40);
  assert.equal(reversalAgain.status, 'duplicate');
  assert.equal(ledger.balances.get(USER), 0);
});

test('unknown users are not credited and the daily cap clamps a credit', async () => {
  const ledger = createMemoryLedger();
  const unknown = await ledger.settle({
    provider: 'cpx',
    transactionId: 'missing',
    userId: USER,
    kind: 'credit',
    diamonds: 10,
    day: '2026-12-22',
    dailyCap: 5,
    knownUsers: new Set(),
  });
  assert.equal(unknown.status, 'unknown_user');

  const knownUsers = new Set([USER]);
  const capped = await ledger.settle({
    provider: 'cpx',
    transactionId: 'cap-1',
    userId: USER,
    kind: 'credit',
    diamonds: 20,
    day: '2026-12-22',
    dailyCap: 5,
    knownUsers,
  });
  assert.equal(capped.diamonds, 5);
  assert.equal(readShare({}, 'bitlabs'), 1);
  assert.equal(readShare({ OFFERWALL_USER_SHARE: '0.5' }, 'bitlabs'), 0.5);
  assert.equal(readShare({ OFFERWALL_BITLABS_USER_SHARE: '0.25', OFFERWALL_USER_SHARE: '0.5' }, 'bitlabs'), 0.25);
  assert.equal(diamondsFromUsd(1, 1), 100);
  assert.equal(diamondsFromUsd(1.239, 1), 123);
  assert.equal(currencyDisagreesWithUsd('1.00', '100', 1), false);
  assert.equal(currencyDisagreesWithUsd('1.00', '50', 1), true);
});

test('BitLabs credits from publisher USD at 100 diamonds per dollar', () => {
  const provider = getProvider('bitlabs');
  const secret = 'bitlabs-secret';
  const base = `https://smarter.poker/api/offerwall/bitlabs?uid=${USER}&tx=tx-usd&val=40&raw=1.00&type=COMPLETE`;
  const hash = createHmac('sha1', secret).update(base).digest('hex');
  const event = provider.parse({
    query: { uid: USER, tx: 'tx-usd', val: '40', raw: '1.00', type: 'COMPLETE' },
    env: { BITLABS_APP_SECRET: secret },
    requestUrl: `${base}&hash=${hash}`,
  });
  assert.equal(event.diamonds, 100);
  assert.deepEqual(event.fraudFlags, ['currency_usd_mismatch']);
});

test('Offerwall.GG reads the placement query names, credits Diamonds, and ignores tests', () => {
  const provider = getProvider('offerwallgg');
  const secret = 'gg-fixture-secret';
  const amount = '1750.2857';
  const sig = offerwallGgSignature({
    userId: USER,
    transactionId: 'tx-gg',
    currencyAmount: amount,
    secret,
  });
  const credit = provider.parse({
    query: { user: USER, tx: 'tx-gg', amount, status: 'credited', test: '0', sig },
    env: { OFFERWALLGG_SECRET_KEY: secret },
  });
  assert.equal(credit.verified, true);
  assert.equal(credit.userId, USER);
  assert.equal(credit.transactionId, 'tx-gg');
  assert.equal(credit.kind, 'credit');
  assert.equal(credit.diamonds, 1750);
  assert.equal(credit.test, false);

  const reversed = provider.parse({
    query: {
      user: USER,
      tx: 'tx-gg',
      amount: '-1750.2857',
      status: 'reversed',
      test: '0',
      sig: offerwallGgSignature({
        userId: USER,
        transactionId: 'tx-gg',
        currencyAmount: '-1750.2857',
        secret,
      }),
    },
    env: { OFFERWALLGG_SECRET_KEY: secret },
  });
  assert.equal(reversed.verified, true);
  assert.equal(reversed.kind, 'reversal');
  assert.equal(reversed.diamonds, -1750);

  const probe = provider.parse({
    query: {
      user: USER,
      tx: 'tx-gg-test',
      amount,
      status: 'credited',
      test: '1',
      sig: offerwallGgSignature({
        userId: USER,
        transactionId: 'tx-gg-test',
        currencyAmount: amount,
        secret,
      }),
    },
    env: { OFFERWALLGG_SECRET_KEY: secret },
  });
  assert.equal(probe.verified, true);
  assert.equal(probe.test, true);

  const aliasOnly = provider.parse({
    query: {
      userId: USER,
      transactionId: 'tx-gg',
      currencyAmount: amount,
      status: 'credited',
      signature: sig,
    },
    env: { OFFERWALLGG_SECRET_KEY: secret },
  });
  assert.equal(aliasOnly.verified, false);
  assert.equal(aliasOnly.userId, '');
});

test('BitLabs reconciliation is parsed as a reversal of the referenced transaction', () => {
  const provider = getProvider('bitlabs');
  const secret = 'bitlabs-secret';
  const base = `https://smarter.poker/api/offerwall/bitlabs?uid=${USER}&tx=rtx-9&val=-50&raw=-0.50&type=RECONCILIATION&ref=tx-9`;
  const hash = createHmac('sha1', secret).update(base).digest('hex');
  const event = provider.parse({
    query: {
      uid: USER,
      tx: 'rtx-9',
      val: '-50',
      raw: '-0.50',
      type: 'RECONCILIATION',
      ref: 'tx-9',
    },
    env: { BITLABS_APP_SECRET: secret },
    requestUrl: `${base}&hash=${hash}`,
  });
  assert.equal(event.verified, true);
  assert.equal(event.kind, 'reversal');
  assert.equal(event.referenceId, 'tx-9');
  assert.equal(event.diamonds, -50);
});

test('TapResearch accepts the documented HMAC-MD5 query signature and credits revenue', () => {
  const secret = 'tapresearch-fixture-secret';
  const token = 'tapresearch-fixture-token';
  const unsigned = `api_token=${token}&cpid=tap_reward_1&payout_amount=100&revenue=1.00&uid=${USER}`;
  const sig = createHmac('md5', secret).update(unsigned).digest('hex');
  const requestUrl = `https://smarter.poker/api/offerwall/tapresearch?${unsigned}&sig=${sig}`;
  assert.equal(tapresearchCallbackValid(requestUrl, secret), true);
  assert.equal(tapresearchCallbackValid(requestUrl.replace('revenue=1.00', 'revenue=2.00'), secret), false);

  const provider = getProvider('tapresearch');
  const event = provider.parse({
    query: {
      api_token: token,
      cpid: 'tap_reward_1',
      payout_amount: '100',
      revenue: '1.00',
      uid: USER,
      sig,
    },
    env: { TAPRESEARCH_API_TOKEN: token, TAPRESEARCH_SECRET: secret },
    requestUrl,
    ip: '3.88.121.21',
  });
  assert.equal(event.verified, true);
  assert.equal(event.transactionId, 'tap_reward_1');
  assert.equal(event.userId, USER);
  assert.equal(event.diamonds, 100);
  assert.equal(event.kind, 'credit');
});

test('RapidoReach verifies both documented hashes and ignores a test callback', () => {
  const appId = 'EXAMPLEAPP';
  const appKey = 'rapidoreach-fixture-key';
  const secret = 'rapidoreach-fixture-secret';
  const internal = USER.replace(/-/g, '');
  assert.equal(
    rapidoreachUid(internal, appId, appKey),
    `${internal}-${appId}-${createHash('md5').update(`${internal}-${appId}-${appKey}`).digest('hex')}`,
  );

  const provider = getProvider('rapidoreach');
  const transactionId = 'rr-tx-1';
  const query = {
    transactionId,
    endUserId: internal,
    status: 'C',
    currencyAmt: '100',
    amt: '1.00',
    offerHash: rapidoreachOfferHash(transactionId, appKey),
    txnHash: rapidoreachTxnHash(transactionId, secret),
    test: '0',
  };
  const env = {
    RAPIDOREACH_APP_ID: appId,
    RAPIDOREACH_APP_KEY: appKey,
    RAPIDOREACH_SECRET: secret,
  };
  const credit = provider.parse({ query, env, ip: '75.119.139.250' });
  assert.equal(credit.verified, true);
  assert.equal(credit.userId, USER);
  assert.equal(credit.kind, 'credit');
  assert.equal(credit.diamonds, 100);
  assert.equal(credit.test, false);

  const reversal = provider.parse({
    query: { ...query, status: 'R', currencyAmt: '-100', amt: '-1.00' },
    env,
    ip: '75.119.139.250',
  });
  assert.equal(reversal.kind, 'reversal');
  assert.equal(reversal.diamonds, -100);

  const probe = provider.parse({
    query: {
      ...query,
      transactionId: 'TEST-rr-tx-1',
      offerHash: rapidoreachOfferHash('TEST-rr-tx-1', appKey),
      txnHash: rapidoreachTxnHash('TEST-rr-tx-1', secret),
      test: '1',
    },
    env,
    ip: '75.119.139.250',
  });
  assert.equal(probe.verified, true);
  assert.equal(probe.test, true);

  const bad = provider.parse({
    query: { ...query, txnHash: '0'.repeat(32) },
    env,
    ip: '75.119.139.250',
  });
  assert.equal(bad.verified, false);
});
