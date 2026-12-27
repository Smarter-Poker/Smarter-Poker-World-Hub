import assert from 'node:assert/strict';
import test from 'node:test';
import { rapidoreachOfferHash, rapidoreachTxnHash, rapidoreachUid } from '../src/lib/offerwall/crypto.mjs';
import {
  adapterEnabled,
  clickUrlCarriesUserId,
  isOfferwallAdapter,
  normalizeOffer,
} from '../src/lib/offerwall/adapters/contract.mjs';
import { getProvider } from '../src/lib/offerwall/providers.mjs';
import { BUNDLED_ADAPTERS } from '../src/lib/offerwall/adapters/index.mjs';
import adapter, {
  RAPIDOREACH_SURVEYS_URL,
  rapidoreachCountryLanguageCode,
  rapidoreachInternalUserId,
} from '../src/lib/offerwall/adapters/rapidoreach.mjs';

const USER = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
const COMPACT = USER.replace(/-/g, '');
const APP_ID = 'EXAMPLEAPP';
const APP_KEY = 'rapidoreach-fixture-key';
const SECRET = 'rapidoreach-fixture-secret';

const KEYS = {
  RAPIDOREACH_APP_ID: APP_ID,
  RAPIDOREACH_APP_KEY: APP_KEY,
  RAPIDOREACH_SECRET: SECRET,
};

const ENABLED = { ...KEYS, RAPIDOREACH_ENABLED: '1' };

function surveyUrl(userId = COMPACT) {
  const uid = rapidoreachUid(userId, APP_ID, APP_KEY);
  return `https://www.rapidoreach.com/ofw/api-surveys/?api_respondent_id=${uid}&cpi=1.18&loi=10&surveynumber=37146073&providedby=YOURSURVEYS&i=63f1f51e59c927d429b1730b&enc=9d1ea09722600c0395d70ba621a9c3cbb3d9b18b`;
}

function ctx(overrides = {}) {
  return {
    userId: USER,
    env: ENABLED,
    ip: '203.0.113.10',
    city: 'New York',
    lang: 'en-US',
    ...overrides,
  };
}

test('RapidoReach adapter matches the shared offerwall contract', () => {
  assert.equal(isOfferwallAdapter(adapter), true);
  assert.equal(adapter.id, 'rapidoreach');
  assert.deepEqual(adapter.requiredEnv, [
    'RAPIDOREACH_APP_ID',
    'RAPIDOREACH_APP_KEY',
    'RAPIDOREACH_SECRET',
  ]);
  assert.equal(BUNDLED_ADAPTERS.includes(adapter), true);
});

test('RapidoReach stays off unless RAPIDOREACH_ENABLED is on', async () => {
  assert.equal(adapterEnabled(adapter, KEYS), false);
  assert.equal(adapterEnabled(adapter, { ...KEYS, RAPIDOREACH_ENABLED: '0' }), false);
  assert.equal(adapterEnabled(adapter, ENABLED), true);

  let called = 0;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => {
    called += 1;
    throw new Error('RapidoReach must not be fetched while disabled');
  };
  try {
    assert.deepEqual(await adapter.fetchOffers(ctx({ env: KEYS })), []);
    assert.equal(await adapter.getFallbackTile(ctx({ env: KEYS })), null);
    assert.equal(adapter.buildClickUrl(ctx({ env: KEYS })), '');
    assert.equal(called, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('wall and survey click URLs carry the hyphen-free user subid', async () => {
  const wall = getProvider('rapidoreach').buildWallUrl({ userId: USER, env: ENABLED });
  assert.match(wall, /^https:\/\/www\.rapidoreach\.com\/ofw\/\?userId=/);
  assert.equal(wall.includes(APP_KEY), false);
  assert.equal(decodeURIComponent(new URL(wall).searchParams.get('userId')), rapidoreachUid(COMPACT, APP_ID, APP_KEY));
  assert.equal(clickUrlCarriesUserId(wall, USER), true);
  assert.equal(adapter.buildClickUrl(ctx()), '', 'a survey never opens as the hosted wall');
  assert.equal(adapter.buildClickUrl(ctx({ offer: { clickUrl: surveyUrl('0'.repeat(32)) } })), '', 'nor with another player\'s link');

  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    assert.equal(url, RAPIDOREACH_SURVEYS_URL);
    assert.equal(init.method, 'POST');
    assert.equal(init.headers['X-RapidoReach-Api-Key'], APP_KEY);
    const body = JSON.parse(init.body);
    assert.equal(body.UserId, COMPACT);
    assert.equal(body.AppId, APP_ID);
    assert.equal(body.IpAddress, '203.0.113.10');
    assert.equal(body.City, 'New York');
    assert.equal(body.CountryLanguageCode, 'ENG-US');
    return {
      ok: true,
      status: 200,
      json: async () => ({
        ErrorCode: 'SUCCESS',
        Data: [
          {
            SurveyNumber: '37146073',
            SurveyUrl: surveyUrl(),
            Reward: 59,
            LOI: 10,
            CPI: 1.18,
            ProvidedBy: 'RAPIDOREACH',
            Survey: { SurveyName: 'Other study' },
            Link: '/surveylink/create/YOURSURVEYS/37146073',
          },
          {
            SurveyNumber: 'zero',
            SurveyUrl: surveyUrl(),
            CPI: 0,
            Reward: 0,
          },
          {
            SurveyNumber: 'unsigned',
            SurveyUrl: 'https://www.rapidoreach.com/ofw/api-surveys/?surveynumber=1',
            CPI: 1.5,
          },
        ],
      }),
    };
  };
  try {
    const offers = await adapter.fetchOffers(ctx());
    assert.equal(offers.length, 1);
    assert.equal(offers[0].id, '37146073');
    assert.equal(offers[0].title, 'Other study');
    assert.equal(offers[0].payoutDiamonds, 118);
    assert.equal(offers[0].clickUrl, surveyUrl());
    assert.equal(clickUrlCarriesUserId(offers[0].clickUrl, USER), true);
    const normalized = normalizeOffer(offers[0], ENABLED);
    assert.equal(normalized.id, 'rapidoreach:37146073');
    assert.equal(adapter.buildClickUrl(ctx({ offer: offers[0] })), offers[0].clickUrl);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('without a city or an address nothing is asked, and no invented tile stands in', async () => {
  let called = 0;
  const fetchImpl = async () => { called += 1; throw new Error('must not be asked'); };
  assert.deepEqual(await adapter.fetchOffers(ctx({ city: '', fetchImpl })), []);
  assert.deepEqual(await adapter.fetchOffers(ctx({ ip: '', fetchImpl })), []);
  assert.equal(called, 0);
  assert.equal(await adapter.getFallbackTile(ctx()), null);
});

test('NOT_FOUND inventory is empty and a bad survey host is dropped', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => ({
    ok: true,
    status: 200,
    json: async () => ({ ErrorCode: 'NOT_FOUND', Data: [] }),
  });
  try {
    assert.deepEqual(await adapter.fetchOffers(ctx()), []);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('verifyPostback uses the existing RapidoReach parser and stays available while the feed is off', () => {
  const transactionId = 'rr-tx-1';
  const query = {
    transactionId,
    endUserId: COMPACT,
    status: 'C',
    currencyAmt: '100',
    amt: '1.00',
    offerHash: rapidoreachOfferHash(transactionId, APP_KEY),
    txnHash: rapidoreachTxnHash(transactionId, SECRET),
    test: '0',
  };
  const verified = adapter.verifyPostback({
    env: KEYS,
    query,
    ip: '75.119.139.250',
  });
  assert.equal(verified.verified, true);
  assert.equal(verified.userId, USER);
  assert.equal(verified.transactionId, transactionId);
  assert.equal(verified.status, 'credit');
  assert.equal(verified.diamonds, 100);

  const rejected = adapter.verifyPostback({
    env: KEYS,
    query: { ...query, txnHash: '0'.repeat(32) },
    ip: '75.119.139.250',
  });
  assert.equal(rejected.verified, false);
});

test('locale and internal user id follow the RapidoReach docs', () => {
  assert.equal(rapidoreachInternalUserId(USER), COMPACT);
  assert.equal(rapidoreachCountryLanguageCode('en-US'), 'ENG-US');
  assert.equal(rapidoreachCountryLanguageCode('ENG-IN'), 'ENG-IN');
  assert.equal(rapidoreachCountryLanguageCode(''), 'ENG-US');
  assert.equal(rapidoreachCountryLanguageCode('en-US', 'DE'), 'ENG-DE', 'where the player is, not how the browser is set');
  assert.equal(rapidoreachCountryLanguageCode('de', 'DE'), 'GER-DE');
});
