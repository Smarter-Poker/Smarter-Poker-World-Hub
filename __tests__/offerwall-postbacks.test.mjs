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
  admantumHash,
  clientIp,
  rapidoreachOfferHash,
  rapidoreachTxnHash,
  rapidoreachUid,
  rewardtymCanonicalJson,
  rewardtymSignature,
  rewardtymSignatureValid,
  ogadsAffSub4,
  ogadsAffSub4Valid,
  tapresearchCallbackValid,
  toroxPostbackHash,
} from '../src/lib/offerwall/crypto.mjs';
import { enabledProviders, getProvider, visibleOfferwallProviders } from '../src/lib/offerwall/providers.mjs';
import { normalizeOgadsOffers, ogadsOfferRequestUrl, ogadsPayoutUsd, ogadsTransactionId } from '../src/lib/offerwall/ogads.mjs';
import { offeryRestoreUserId, offerySignature, offeryUserId } from '../src/lib/offerwall/adapters/offery.mjs';
import { createMemoryLedger, rapidoreachPostbackStatus } from '../src/lib/offerwall/settle.mjs';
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
      signature: sig.toUpperCase(),
    },
    env: { OFFERWALLGG_SECRET_KEY: secret },
  });
  assert.equal(aliasOnly.verified, true);
  assert.equal(aliasOnly.userId, USER);
  assert.equal(aliasOnly.transactionId, 'tx-gg');
  assert.equal(aliasOnly.diamonds, 1750);

  const posted = provider.parse({
    query: {},
    body: { user: USER, tx: 'tx-gg', amount, status: 'credited', test: '0', sig },
    env: { OFFERWALLGG_SECRET_KEY: secret },
  });
  assert.equal(posted.verified, true);
  assert.equal(posted.kind, 'credit');

  assert.equal(enabledProviders({
    OFFERWALLGG_PUBLIC_KEY: 'gg-fixture-public',
    OFFERWALLGG_SECRET_KEY: secret,
  }).some((item) => item.id === 'offerwallgg'), false);
  assert.equal(enabledProviders({
    OFFERWALLGG_PUBLIC_KEY: 'gg-fixture-public',
    OFFERWALLGG_SECRET_KEY: secret,
    OFFERWALLGG_PLACEMENT_ID: '10149',
  }).some((item) => item.id === 'offerwallgg'), true);
  assert.equal(
    provider.buildWallUrl({ userId: USER, env: { OFFERWALLGG_PUBLIC_KEY: 'gg-fixture-public' } }),
    `https://offerwall.gg/wall/gg-fixture-public?userId=${USER}`,
  );
  assert.equal(provider.successBody, 'OK');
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

  assert.equal(enabledProviders(env).some((item) => item.id === 'rapidoreach'), true);
  assert.equal(visibleOfferwallProviders(env).some((item) => item.id === 'rapidoreach'), false);
  assert.equal(visibleOfferwallProviders({ ...env, RAPIDOREACH_ENABLED: '1' }).some((item) => item.id === 'rapidoreach'), true);
  assert.deepEqual(
    visibleOfferwallProviders({
      OFFERWALLGG_PUBLIC_KEY: 'pub',
      OFFERWALLGG_SECRET_KEY: 'secret',
      OFFERWALLGG_PLACEMENT_ID: '10149',
      ...env,
      REWARDTYM_PARTNER_ID: 'partner',
      REWARDTYM_WEBHOOK_SECRET: 'hook',
    }).map((item) => item.id),
    ['offerwallgg', 'rewardtym'],
  );

  const wallUrl = provider.buildWallUrl({ userId: USER, env });
  assert.match(wallUrl, /^https:\/\/www\.rapidoreach\.com\/ofw\/\?userId=/);
  assert.equal(wallUrl.includes(appKey), false);
  assert.equal(decodeURIComponent(new URL(wallUrl).searchParams.get('userId')), rapidoreachUid(internal, appId, appKey));

  const fullUid = provider.parse({
    query: { ...query, endUserId: rapidoreachUid(internal, appId, appKey) },
    env,
    ip: '75.119.139.250',
  });
  assert.equal(fullUid.userId, USER);
  assert.equal(fullUid.verified, true);

  const upper = provider.parse({
    query: {
      ...query,
      offerHash: query.offerHash.toUpperCase(),
      txnHash: query.txnHash.toUpperCase(),
      status: 'credit',
    },
    env,
    ip: '62.171.147.161',
  });
  assert.equal(upper.verified, true);
  assert.equal(upper.kind, 'credit');

  const wordReversal = provider.parse({
    query: { ...query, status: 'reversal' },
    env,
    ip: '89.250.70.73',
  });
  assert.equal(wordReversal.kind, 'reversal');

  const unknownStatus = provider.parse({
    query: { ...query, status: 'Z' },
    env,
    ip: '75.119.139.250',
  });
  assert.equal(unknownStatus.kind, 'pending');
  assert.equal(unknownStatus.diamonds, 0);

  const wrongIp = provider.parse({ query, env, ip: '192.0.2.8' });
  assert.equal(wrongIp.verified, false);

  assert.equal(clientIp({ headers: { 'x-vercel-forwarded-for': '75.119.139.250' } }), '75.119.139.250');
  assert.equal(clientIp({ headers: { 'x-vercel-forwarded-for': ['75.119.139.250'] } }), '75.119.139.250');
  assert.equal(clientIp({ headers: { 'x-real-ip': '161.97.78.55', 'x-forwarded-for': '192.0.2.8, 161.97.78.55' } }), '161.97.78.55');
  assert.equal(clientIp({ headers: { 'x-forwarded-for': '192.0.2.8, 173.212.227.149' } }), '173.212.227.149');

  assert.equal(rapidoreachPostbackStatus({ ok: true, status: 'credited' }), 200);
  assert.equal(rapidoreachPostbackStatus({ ok: true, status: 'duplicate' }), 200);
  assert.equal(rapidoreachPostbackStatus({ ok: true, status: 'test' }), 200);
  assert.equal(rapidoreachPostbackStatus({ ok: true, status: 'unknown_user' }), 422);
  assert.equal(rapidoreachPostbackStatus({ ok: false, status: 'db_error' }), 500);
});

test('RewardTym signs sorted JSON, credits publisher USD, and reverses once', async () => {
  const secret = 'rewardtym-fixture-secret';
  const partnerId = 'rewardtym-fixture-partner';
  const fields = {
    event_name: 'level_complete',
    user_id: USER,
    lt_campaign_id: 'camp-1',
    campaign_name: 'Fixture Campaign',
    lt_milestone_id: null,
    level_number: 2,
    total_levels: 4,
    level_status: 'completed',
    is_campaign_completed: false,
    status: 'approved',
    reason_code: null,
    payout_amount: 100,
    currency_name: 'Diamonds',
    payout_usd: 1,
    publisher_payout_usd: 1,
    conversion_id: 'rt-conv-1',
    country: 'US',
    device: 'ios',
    click_id: 'click-1',
    ip: '192.0.2.10',
    timestamp: 1797969900,
  };
  const canonical = rewardtymCanonicalJson(fields);
  assert.equal(canonical.includes('lt_milestone_id'), false);
  assert.equal(canonical.includes('reason_code'), false);
  assert.equal(canonical.startsWith('{"campaign_name"'), true);
  const signature = rewardtymSignature(fields, secret);
  assert.equal(signature, createHmac('sha256', secret).update(canonical).digest('hex'));
  assert.equal(rewardtymSignatureValid(fields, signature.toUpperCase(), secret), true);
  assert.equal(rewardtymSignatureValid(fields, '', secret), false);
  assert.equal(rewardtymSignatureValid({ ...fields, publisher_payout_usd: 2 }, signature, secret), false);

  assert.equal(enabledProviders({ REWARDTYM_PARTNER_ID: partnerId }).some((provider) => provider.id === 'rewardtym'), false);
  assert.equal(enabledProviders({ REWARDTYM_WEBHOOK_SECRET: secret }).some((provider) => provider.id === 'rewardtym'), false);
  const enabled = enabledProviders({ REWARDTYM_PARTNER_ID: partnerId, REWARDTYM_WEBHOOK_SECRET: secret });
  assert.equal(enabled.some((provider) => provider.id === 'rewardtym'), true);

  const provider = getProvider('rewardtym');
  assert.equal(
    provider.buildWallUrl({ userId: USER, env: { REWARDTYM_PARTNER_ID: partnerId } }),
    `https://rewardtym.online/offerwall?partnerid=${partnerId}&userid=${USER}`,
  );
  assert.deepEqual(provider.frameHosts, ['https://rewardtym.online']);

  const env = { REWARDTYM_PARTNER_ID: partnerId, REWARDTYM_WEBHOOK_SECRET: secret };
  const credit = provider.parse({ body: { ...fields, signature }, env });
  assert.equal(credit.verified, true);
  assert.equal(credit.kind, 'credit');
  assert.equal(credit.transactionId, 'rt-conv-1');
  assert.equal(credit.userId, USER);
  assert.equal(credit.diamonds, 100);
  assert.deepEqual(credit.fraudFlags, []);

  // GET values are strings, and omitted null fields stay out of the signed JSON.
  const getFields = Object.fromEntries(
    Object.entries(fields)
      .filter(([, value]) => value !== null)
      .map(([key, value]) => [key, String(value)]),
  );
  const getSignature = rewardtymSignature(getFields, secret);
  const getEvent = provider.parse({
    query: { ...getFields, signature: getSignature.toUpperCase() },
    env,
  });
  assert.equal(getEvent.verified, true);
  assert.equal(getEvent.kind, 'credit');
  assert.equal(getEvent.diamonds, 100);

  const mismatch = provider.parse({
    body: { ...fields, payout_amount: 40, signature: rewardtymSignature({ ...fields, payout_amount: 40 }, secret) },
    env,
  });
  assert.equal(mismatch.verified, true);
  assert.deepEqual(mismatch.fraudFlags, ['currency_usd_mismatch']);

  const pending = provider.parse({
    body: { ...fields, status: 'pending', signature: rewardtymSignature({ ...fields, status: 'pending' }, secret) },
    env,
  });
  assert.equal(pending.kind, 'pending');
  assert.equal(pending.diamonds, 0);

  const rejected = provider.parse({
    body: { ...fields, status: 'rejected', signature: rewardtymSignature({ ...fields, status: 'rejected' }, secret) },
    env,
  });
  assert.equal(rejected.kind, 'pending');
  assert.equal(rejected.diamonds, 0);

  const reversedFields = { ...fields, status: 'reversed' };
  const reversal = provider.parse({
    body: { ...reversedFields, signature: rewardtymSignature(reversedFields, secret) },
    env,
  });
  assert.equal(reversal.verified, true);
  assert.equal(reversal.kind, 'reversal');
  assert.equal(reversal.diamonds, -100);

  const missing = provider.parse({ body: { ...fields }, env });
  assert.equal(missing.verified, false);

  const ledger = createMemoryLedger();
  const knownUsers = new Set([USER]);
  const first = await ledger.settle({ ...credit, provider: 'rewardtym', knownUsers, day: '2026-12-22', dailyCap: 5000 });
  const retry = await ledger.settle({ ...credit, provider: 'rewardtym', knownUsers, day: '2026-12-22', dailyCap: 5000 });
  const debit = await ledger.settle({ ...reversal, provider: 'rewardtym', knownUsers, day: '2026-12-22', dailyCap: 5000 });
  const debitAgain = await ledger.settle({ ...reversal, provider: 'rewardtym', knownUsers, day: '2026-12-22', dailyCap: 5000 });
  assert.equal(first.diamonds, 100);
  assert.equal(retry.duplicate, true);
  assert.equal(debit.diamonds, -100);
  assert.equal(debitAgain.duplicate, true);
  assert.equal(ledger.balances.get(USER), 0);
});

test('AdMantum verifies the documented MD5 and credits payout before amount', async () => {
  const secret = 'admantum-fixture-secret';
  const appId = '53700';
  const amount = '100';
  const hash = admantumHash({ userId: USER, offerId: 'of-9', amount, secret });
  assert.equal(hash, createHash('md5').update(`${USER}of-9${amount}${secret}`).digest('hex'));

  assert.equal(enabledProviders({ ADMANTUM_APP_ID: appId }).some((provider) => provider.id === 'admantum'), false);
  assert.equal(enabledProviders({ ADMANTUM_SECRET_KEY: secret }).some((provider) => provider.id === 'admantum'), false);
  assert.equal(enabledProviders({ ADMANTUM_APP_ID: appId, ADMANTUM_SECRET_KEY: secret }).some((provider) => provider.id === 'admantum'), true);

  const provider = getProvider('admantum');
  assert.equal(provider.successBody, 'OK');
  assert.equal(
    provider.buildWallUrl({ userId: USER, env: { ADMANTUM_APP_ID: appId } }),
    `https://www.admantum.com/offers?appid=${appId}&uid=${USER}`,
  );

  const env = { ADMANTUM_APP_ID: appId, ADMANTUM_SECRET_KEY: secret };
  const body = {
    user_id: USER,
    amount,
    payout: '1.00',
    transaction_id: 'adm-tx-1',
    status: '1',
    offer_id: 'of-9',
    hash: hash.toUpperCase(),
  };
  const credit = provider.parse({ body, env });
  assert.equal(credit.verified, true);
  assert.equal(credit.kind, 'credit');
  assert.equal(credit.diamonds, 100);
  assert.equal(credit.transactionId, 'adm-tx-1');

  const queryCredit = provider.parse({ query: body, env });
  assert.equal(queryCredit.verified, true);
  assert.equal(queryCredit.diamonds, 100);

  const fallback = provider.parse({
    body: { ...body, payout: '', hash: admantumHash({ userId: USER, offerId: 'of-9', amount, secret }) },
    env,
  });
  assert.equal(fallback.verified, true);
  assert.equal(fallback.diamonds, 100);

  const reversal = provider.parse({
    body: { ...body, status: '0', transaction_id: 'adm-tx-1-rev', hash },
    env,
  });
  assert.equal(reversal.verified, true);
  assert.equal(reversal.kind, 'reversal');
  assert.equal(reversal.transactionId, 'adm-tx-1-rev');
  assert.equal(reversal.diamonds, -100);

  const bad = provider.parse({ body: { ...body, hash: '0'.repeat(32) }, env });
  assert.equal(bad.verified, false);

  const ledger = createMemoryLedger();
  const knownUsers = new Set([USER]);
  const paid = await ledger.settle({ ...credit, referenceId: 'adm-tx-1', provider: 'admantum', knownUsers, day: '2026-12-22', dailyCap: 5000 });
  const paidAgain = await ledger.settle({ ...credit, referenceId: 'adm-tx-1', provider: 'admantum', knownUsers, day: '2026-12-22', dailyCap: 5000 });
  const debit = await ledger.settle({ ...reversal, referenceId: 'adm-tx-1', provider: 'admantum', knownUsers, day: '2026-12-22', dailyCap: 5000 });
  const debitAgain = await ledger.settle({ ...reversal, referenceId: 'adm-tx-1', provider: 'admantum', knownUsers, day: '2026-12-22', dailyCap: 5000 });
  assert.equal(paid.diamonds, 100);
  assert.equal(paidAgain.duplicate, true);
  assert.equal(debit.diamonds, -100);
  assert.equal(debitAgain.duplicate, true);
  assert.equal(ledger.balances.get(USER), 0);
});

test('OGAds signs aff_sub4, lists every offer, and credits payout once', async () => {
  const apiKey = 'ogads-fixture-key';
  const env = {
    OGADS_API_KEY: apiKey,
    OGADS_AFFILIATE_ID: '50752',
    OGADS_API_ENDPOINT: 'https://trkoffer.org/api/v2',
  };
  assert.equal(enabledProviders({ OGADS_API_KEY: apiKey }).some((provider) => provider.id === 'ogads'), false);
  assert.equal(enabledProviders(env).some((provider) => provider.id === 'ogads'), true);

  const affSub4 = ogadsAffSub4(USER, apiKey);
  assert.equal(ogadsAffSub4Valid(affSub4, apiKey), USER);
  assert.equal(ogadsAffSub4Valid(`${USER}.deadbeefdeadbeef`, apiKey), '');

  const requestUrl = ogadsOfferRequestUrl({
    env,
    userId: USER,
    ip: '192.0.2.10',
    userAgent: 'OfferwallTest/1.0',
    lang: 'en-US',
  });
  const parsedUrl = new URL(requestUrl);
  assert.equal(parsedUrl.origin + parsedUrl.pathname, 'https://trkoffer.org/api/v2');
  assert.equal(parsedUrl.searchParams.get('ip'), '192.0.2.10');
  assert.equal(parsedUrl.searchParams.get('user_agent'), 'OfferwallTest/1.0');
  assert.equal(parsedUrl.searchParams.get('site'), 'smarter.poker');
  assert.equal(parsedUrl.searchParams.get('aff_sub4'), affSub4);
  assert.equal(parsedUrl.searchParams.has('ctype'), false);

  const offers = normalizeOgadsOffers({
    success: true,
    offers: [
      {
        offerid: 44,
        name_short: 'Store Game',
        adcopy: 'Install and open',
        payout: '1.25',
        picture: 'https://cdn.example/icon.png',
        link: 'https://trkoffer.org/aff_c?offer_id=44',
      },
      {
        offerid: 45,
        name_short: 'Survey',
        adcopy: 'Answer questions',
        payout: '0.40',
        picture: 'https://cdn.example/survey.png',
        link: 'https://example.com/survey',
      },
    ],
  });
  assert.equal(offers.length, 2);
  assert.equal(offers[0].diamonds, 125);
  assert.equal(offers[1].link, 'https://example.com/survey');
  assert.equal(ogadsPayoutUsd({ payout: '2.40' }), 2.4);
  assert.equal(ogadsPayoutUsd({ payout: '$1.50' }), 1.5);
  assert.equal(ogadsPayoutUsd({ payout: { amount: '0.75' } }), 0.75);
  const paidOnly = normalizeOgadsOffers({
    offers: [
      { offerid: 1, name: 'DoorDash', payout: '0.00', link: 'https://trkoffer.org/a' },
      { offerid: 2, name: 'Target', payout: '0.00', link: 'https://trkoffer.org/b' },
      { offerid: 3, name: 'Paid', payout: '$2.40', link: 'https://trkoffer.org/c' },
    ],
  });
  assert.equal(paidOnly.length, 1);
  assert.equal(paidOnly[0].name, 'Paid');
  assert.equal(paidOnly[0].diamonds, 240);

  const provider = getProvider('ogads');
  assert.equal(provider.successBody, '1');
  assert.equal(provider.kind, 'native');

  const credit = provider.parse({
    query: {
      user_id: affSub4,
      payout: '1.25',
      offer_id: '44',
      aff_id: '50752',
      ran: 'ran-9',
      ts: '1797970000',
    },
    env,
    ip: '50.18.215.132',
  });
  assert.equal(credit.verified, true);
  assert.equal(credit.userId, USER);
  assert.equal(credit.diamonds, 125);
  assert.equal(credit.transactionId, ogadsTransactionId({ offerId: '44', userId: USER, ran: 'ran-9', ts: '1797970000' }));

  const tsFallback = provider.parse({
    query: {
      user_id: affSub4,
      payout: '1.25',
      offer_id: '44',
      aff_id: '50752',
      ts: '1797970000',
    },
    env,
    ip: '50.18.215.132',
  });
  assert.equal(tsFallback.transactionId, `44:${USER}:1797970000`);

  const badMac = provider.parse({
    query: { user_id: `${USER}.0000000000000000`, payout: '1.25', offer_id: '44', aff_id: '50752', ran: 'ran-9' },
    env,
    ip: '50.18.215.132',
  });
  assert.equal(badMac.verified, false);

  const badAff = provider.parse({
    query: { user_id: affSub4, payout: '1.25', offer_id: '44', aff_id: '1', ran: 'ran-9' },
    env,
    ip: '50.18.215.132',
  });
  assert.equal(badAff.verified, false);

  const ogadsLedger = createMemoryLedger();
  const knownUsers = new Set([USER]);
  const paid = await ogadsLedger.settle({ ...credit, provider: 'ogads', knownUsers, day: '2026-12-22', dailyCap: 5000 });
  const paidAgain = await ogadsLedger.settle({ ...credit, provider: 'ogads', knownUsers, day: '2026-12-22', dailyCap: 5000 });
  assert.equal(paid.diamonds, 125);
  assert.equal(paidAgain.duplicate, true);
});

test('Offery verifies the documented MD5 postback, answers ok, and credits payout', async () => {
  const apiKey = 'offery-fixture-key';
  const secret = 'offery-fixture-secret';
  const compact = offeryUserId(USER);
  const transId = 'XX-12345678';
  const reward = '125';
  const signature = offerySignature({ subId: compact, transId, reward, secret });
  assert.equal(signature, createHash('md5').update(`${compact}${transId}${reward}${secret}`).digest('hex'));
  assert.equal(offeryRestoreUserId(compact), USER);

  assert.equal(enabledProviders({ OFFERY_API_KEY: apiKey }).some((provider) => provider.id === 'offery'), false);
  assert.equal(enabledProviders({ OFFERY_SECRET_KEY: secret }).some((provider) => provider.id === 'offery'), false);
  assert.equal(enabledProviders({ OFFERY_API_KEY: apiKey, OFFERY_SECRET_KEY: secret }).some((provider) => provider.id === 'offery'), true);

  const provider = getProvider('offery');
  assert.equal(provider.successBody, 'ok');
  assert.equal(provider.kind, 'native');
  assert.equal(provider.postbackUrl, 'https://smarter.poker/api/offerwall/offery');
  assert.equal(provider.buildWallUrl({ userId: USER, env: { OFFERY_API_KEY: apiKey } }), '');

  const env = { OFFERY_API_KEY: apiKey, OFFERY_SECRET_KEY: secret };
  const credit = provider.parse({
    body: {
      subId: compact,
      transId,
      reward,
      payout: '1.25',
      status: '1',
      debug: '0',
      signature,
    },
    env,
  });
  assert.equal(credit.verified, true);
  assert.equal(credit.kind, 'credit');
  assert.equal(credit.userId, USER);
  assert.equal(credit.transactionId, transId);
  assert.equal(credit.diamonds, 125);
  assert.equal(credit.test, false);

  const reversal = provider.parse({
    body: {
      subId: compact,
      transId,
      reward,
      payout: '1.25',
      status: '2',
      signature,
    },
    env,
  });
  assert.equal(reversal.verified, true);
  assert.equal(reversal.kind, 'reversal');
  assert.equal(reversal.diamonds, -125);

  const screenSig = offerySignature({ subId: compact, transId: 'XX-screen', reward: '80', secret });
  const screenout = provider.parse({
    body: {
      subId: compact,
      transId: 'XX-screen',
      reward: '80',
      payout: '0.80',
      status: 'screenout',
      signature: screenSig,
    },
    env,
  });
  assert.equal(screenout.verified, true);
  assert.equal(screenout.kind, 'screenout');
  assert.equal(screenout.diamonds, 0);
  assert.equal(screenout.listedDiamonds, 80);
  assert.equal(screenout.payoutUsd, 0);

  const bad = provider.parse({
    body: {
      subId: compact,
      transId,
      reward,
      payout: '1.25',
      status: '1',
      signature: 'deadbeefdeadbeefdeadbeefdeadbeef',
    },
    env,
  });
  assert.equal(bad.verified, false);

  const ledger = createMemoryLedger();
  const knownUsers = new Set([USER]);
  const paid = await ledger.settle({ ...credit, provider: 'offery', knownUsers, day: '2026-12-22', dailyCap: 5000 });
  const paidAgain = await ledger.settle({ ...credit, provider: 'offery', knownUsers, day: '2026-12-22', dailyCap: 5000 });
  assert.equal(paid.diamonds, 125);
  assert.equal(paidAgain.duplicate, true);
});
