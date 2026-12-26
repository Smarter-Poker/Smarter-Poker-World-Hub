/**
 * One practice partner for every entry in OFFERWALL_PROVIDERS: the call that
 * partner sends, signed the way its documentation says, and what a forger would
 * change. every-partner-practice-run.law.test.mjs refuses a partner that is
 * missing here.
 *
 * A practice payment is { user, offerId, tx, usd, step, back }. `usd` is a
 * decimal string, 1.00 is 100 Diamonds, and `back` is the partner taking that
 * payment back.
 */
import {
  admantumHash, ayetSortedQuery, cpxPostbackHash, cpxWallHash, hmacHex, inbrainSignature, lootablyHash,
  offerwallGgSignature, ogadsAffSub4, primeUrlHash, rapidoreachOfferHash, rapidoreachTxnHash, rapidoreachUid,
  rewardtymSignature, theoremReachHash, timewallHash, toroxPostbackHash,
  bradiumSignature, perkoxPostbackSignature,
} from '../../src/lib/offerwall/crypto.mjs';
import { GEMIAD_POSTBACK_IP, gemiadPostbackHash } from '../../src/lib/offerwall/adapters/gemiad.mjs';
import { offerySignature } from '../../src/lib/offerwall/adapters/offery.mjs';
import { CPX_POSTBACK_IPS, PRIME_POSTBACK_IPS, REVBOOST_POSTBACK_IPS } from '../../src/lib/offerwall/providers.mjs';

const HOST = 'https://smarter.poker';
export const STRANGER_IP = '203.0.113.250';
const SECRET = 'practice-secret';

/** Diamonds a partner that reports our currency writes for this many dollars. */
const points = (usd) => String(Number((Number(usd) * 100).toFixed(4)));
const minus = (back, amount) => (back ? `-${amount}` : amount);
const compact = (user) => user.replace(/-/g, '');

/** A GET. `sign` gets the full address and returns the text that ends it. */
function get(id, fields, { ip = STRANGER_IP, headers = {}, sign = () => '' } = {}) {
  const path = `/api/offerwall/${id}?${new URLSearchParams(fields)}`;
  return { method: 'GET', path: `${path}${sign(`${HOST}${path}`)}`, ip, headers };
}
function post(id, json, { ip = STRANGER_IP, headers = {} } = {}) {
  return { method: 'POST', path: `/api/offerwall/${id}`, ip, body: JSON.stringify(json), headers: { 'content-type': 'application/json', ...headers } };
}

/**
 * env     the settings the partner needs
 * call    the genuine message for one payment
 * forge   the same message after somebody else changed what proves it
 * bare    the same message with no proof at all
 * fromOwnLink  a call built from what the partner puts in the player's own link
 */
export const PRACTICE = {
  bitlabs: {
    env: { BITLABS_API_TOKEN: 'token', BITLABS_APP_SECRET: SECRET },
    call: ({ user, offerId, tx, usd, back }) => get('bitlabs', {
      uid: user, tx: back ? `${tx}-back` : tx, val: points(usd), raw: minus(back, usd), type: back ? 'RECONCILIATION' : 'COMPLETE', ...(back ? { ref: tx } : {}), offer_id: offerId,
    }, { sign: (url) => `&hash=${hmacHex('sha1', SECRET, url)}` }),
    forge: (call) => ({ ...call, path: call.path.replace(/raw=[^&]*/, 'raw=99') }),
    bare: (call) => ({ ...call, path: call.path.replace(/&hash=.*/, '') }),
  },
  ayet: {
    env: { AYET_ADSLOT_ID: '1', AYET_API_KEY: SECRET },
    call: ({ user, offerId, tx, usd, back }) => {
      const fields = { transaction_id: back ? `r-${tx}` : tx, external_identifier: user, currency_amount: points(usd), payout_usd: usd, is_chargeback: back ? '1' : '0', offer_id: offerId };
      return get('ayet', fields, { headers: { 'x-ayetstudios-security-hash': hmacHex('sha256', SECRET, ayetSortedQuery(fields)) } });
    },
    forge: (call) => ({ ...call, path: call.path.replace(/payout_usd=[^&]*/, 'payout_usd=99') }),
    bare: (call) => ({ ...call, headers: {} }),
  },
  cpx: {
    env: { CPX_APP_ID: '1', CPX_SECURE_HASH: SECRET },
    call: ({ user, offerId, tx, usd, back }) => get('cpx', {
      status: back ? '2' : '1', trans_id: tx, user_id: user, amount_local: points(usd), amount_usd: usd, offer_id: offerId, hash: cpxPostbackHash(tx, SECRET),
    }, { ip: CPX_POSTBACK_IPS[0] }),
    forge: (call) => ({ ...call, path: call.path.replace(/trans_id=[^&]*/, 'trans_id=forged') }),
    // CPX signs a player's own link with the same rule, over the player id.
    fromOwnLink: (user) => get('cpx', { status: '1', trans_id: user, user_id: user, amount_usd: '49.00', hash: cpxWallHash(user, SECRET) }),
    bare: (call) => ({ ...call, path: call.path.replace(/&hash=.*/, '') }),
  },
  theoremreach: {
    env: { THEOREMREACH_API_KEY: 'key', THEOREMREACH_SECRET: SECRET },
    call: ({ user, offerId, tx, usd, back }) => get('theoremreach', {
      user_id: user, tx_id: tx, reward: points(usd), currency: usd, reversal: String(Boolean(back)), debug: 'false', offer_id: offerId,
    }, { sign: (url) => `&hash=${encodeURIComponent(theoremReachHash(url, SECRET))}` }),
    forge: (call) => ({ ...call, path: call.path.replace(/currency=[^&]*/, 'currency=99') }),
    bare: (call) => ({ ...call, path: call.path.replace(/&hash=.*/, '') }),
  },
  adgem: {
    env: { ADGEM_APP_ID: '1', ADGEM_POSTBACK_KEY: SECRET },
    call: ({ user, offerId, tx, usd, back }) => {
      const json = { data: { player_id: user, conversion_id: tx, payout: Number(minus(back, usd)), amount: Number(minus(back, points(usd))), campaign_id: offerId } };
      return post('adgem', json, { headers: { signature: hmacHex('sha256', SECRET, JSON.stringify(json)) } });
    },
    forge: (call) => ({ ...call, body: call.body.replace(/"payout":[^,]*/, '"payout":99') }),
    bare: (call) => ({ ...call, headers: { 'content-type': 'application/json' } }),
  },
  lootably: {
    env: { LOOTABLY_PLACEMENT_ID: '1', LOOTABLY_POSTBACK_SECRET: SECRET },
    call: ({ user, offerId, tx, usd, back }) => {
      const signed = { userID: user, ip: '198.51.100.7', revenue: usd, currencyReward: points(usd) };
      return get('lootably', { ...signed, transactionID: tx, status: back ? '0' : '1', offer_id: offerId, hash: lootablyHash({ ...signed, secret: SECRET }) });
    },
    forge: (call) => ({ ...call, path: call.path.replace(/revenue=[^&]*/, 'revenue=99') }),
    bare: (call) => ({ ...call, path: call.path.replace(/&hash=.*/, '') }),
  },
  offerwallgg: {
    env: { OFFERWALLGG_PUBLIC_KEY: 'key', OFFERWALLGG_SECRET_KEY: SECRET, OFFERWALLGG_PLACEMENT_ID: '1' },
    call: ({ user, offerId, tx, usd, step, back }) => get('offerwallgg', {
      user, tx, amount: points(usd), status: back ? 'reversed' : 'credited', test: '0', offerId, goalId: step || '',
      sig: offerwallGgSignature({ userId: user, transactionId: tx, currencyAmount: points(usd), secret: SECRET }),
    }),
    forge: (call) => ({ ...call, path: call.path.replace(/amount=[^&]*/, 'amount=9900') }),
    bare: (call) => ({ ...call, path: call.path.replace(/&sig=.*/, '') }),
  },
  torox: {
    env: { TOROX_PLACEMENT_ID: '1', TOROX_APP_TOKEN: SECRET },
    call: ({ user, offerId, tx, usd, back }) => get('torox', {
      id: tx, oid: offerId, amount: minus(back, points(usd)), user_id: user, payout: minus(back, usd), sig: toroxPostbackHash(offerId, user, SECRET),
    }, { ip: '44.212.211.226' }),
    forge: (call) => ({ ...call, path: call.path.replace(/oid=[^&]*/, 'oid=forged') }),
    bare: (call) => ({ ...call, path: call.path.replace(/&sig=.*/, '') }),
  },
  // AdGate and RevU sign nothing. The address the call comes from is the proof.
  adgate: {
    env: { ADGATE_WALL_CODE: 'wall', ADGATE_POSTBACK_IPS: undefined },
    call: ({ user, offerId, tx, usd, back }) => get('adgate', {
      conversion_id: tx, user_id: user, point_value: points(usd), usd_value: usd, state: back ? 'rejected' : 'approved', offer_id: offerId,
    }, { ip: '52.42.57.125' }),
    forge: (call) => ({ ...call, ip: STRANGER_IP, headers: { 'x-forwarded-for': '52.42.57.125' } }),
    bare: (call) => ({ ...call, ip: STRANGER_IP }),
  },
  revu: {
    env: { REVU_WALL_ID: '1', REVU_POSTBACK_IPS: '198.51.100.20' },
    call: ({ user, offerId, tx, usd, back }) => get('revu', {
      uid: user, actionid: tx, status: back ? '2' : '1', currency: points(usd), rate: usd, currencytype: back ? '3' : '1', offer_id: offerId,
    }, { ip: '198.51.100.20' }),
    forge: (call) => ({ ...call, ip: STRANGER_IP, headers: { 'x-forwarded-for': '198.51.100.20' } }),
    bare: (call) => ({ ...call, ip: STRANGER_IP }),
  },
  monlix: {
    env: { MONLIX_APP_KEY: 'key', MONLIX_APP_ZONE_ID: '1', MONLIX_SECRET_KEY: SECRET },
    call: ({ user, offerId, tx, usd, back }) => get('monlix', {
      user_id: user, transaction_id: tx, payout: usd, virtual_currency_reward: points(usd), status: back ? '2' : '1', offer_id: offerId, secret: SECRET,
    }),
    forge: (call) => ({ ...call, path: call.path.replace(/secret=.*/, 'secret=forged') }),
    bare: (call) => ({ ...call, path: call.path.replace(/&secret=.*/, '') }),
  },
  inbrain: {
    env: { INBRAIN_WALL_URL: 'https://www.inbrain.ai/{userId}', INBRAIN_CALLBACK_SECRET: SECRET },
    call: ({ user, offerId, tx, usd, back }) => post('inbrain', {
      PanelistId: user, RewardId: tx, RewardType: back ? 'offer_completion_reversed' : 'offer_completed', RevenueAmount: Number(usd), Reward: Number(points(usd)), IsTest: false,
      survey_id: offerId, Sig: inbrainSignature(user, tx, SECRET),
    }),
    forge: (call) => ({ ...call, body: call.body.replace(/"RewardId":"[^"]*"/, '"RewardId":"forged"') }),
    bare: (call) => ({ ...call, body: call.body.replace(/,"Sig":"[^"]*"/, '') }),
  },
  timewall: {
    env: { TIMEWALL_WALL_URL: 'https://timewall.io/{userId}', TIMEWALL_SECRET: SECRET, TIMEWALL_POSTBACK_IPS: undefined },
    call: ({ user, offerId, tx, usd, back }) => get('timewall', {
      userID: user, transactionID: tx, revenue: usd, currencyAmount: points(usd), type: back ? 'chargeback' : 'credit', offer_id: offerId, hash: timewallHash(user, usd, SECRET),
    }, { ip: '173.44.49.203' }),
    forge: (call) => ({ ...call, path: call.path.replace(/revenue=[^&]*/, 'revenue=99') }),
    bare: (call) => ({ ...call, path: call.path.replace(/&hash=.*/, '') }),
  },
  primesurveys: {
    env: { PRIME_SURVEYS_APP_KEY: 'key', PRIME_SURVEYS_POSTBACK_SECRET: SECRET, PRIMESURVEYS_ENABLED: '1' },
    // One payment is named p-, c- or r- as its state changes.
    call: ({ user, offerId, tx, usd, step, back }) => get('primesurveys', {
      user, tx_id: `${back ? 'r' : 'c'}-${tx}`, type: back ? '9' : '7', status: 'COMPLETED', reward: points(usd), payout: usd, offer_id: offerId, event_id: step || '',
    }, { ip: PRIME_POSTBACK_IPS[0], sign: (url) => `&hash=${primeUrlHash(url, SECRET)}` }),
    forge: (call) => ({ ...call, path: call.path.replace(/reward=[^&]*/, 'reward=9900') }),
    bare: (call) => ({ ...call, path: call.path.replace(/&hash=.*/, '') }),
  },
  tapresearch: {
    env: { TAPRESEARCH_API_TOKEN: 'token', TAPRESEARCH_SECRET: SECRET, TAPRESEARCH_WALL_URL: 'https://www.tapresearch.com/w' },
    call: ({ user, offerId, tx, usd, back }) => get('tapresearch', {
      uid: user, cpid: tx, revenue: minus(back, usd), payout_amount: minus(back, points(usd)), api_token: 'token', offer_id: offerId,
    }, { ip: '34.198.225.203', sign: (url) => `&sig=${hmacHex('md5', SECRET, decodeURIComponent(url.slice(url.indexOf('?') + 1)))}` }),
    forge: (call) => ({ ...call, path: call.path.replace(/revenue=[^&]*/, 'revenue=99') }),
    bare: (call) => ({ ...call, path: call.path.replace(/&sig=.*/, '') }),
  },
  rapidoreach: {
    env: { RAPIDOREACH_APP_ID: '9', RAPIDOREACH_APP_KEY: 'app-key', RAPIDOREACH_SECRET: SECRET },
    call: ({ user, offerId, tx, usd, back }) => get('rapidoreach', {
      transactionId: tx, endUserId: rapidoreachUid(compact(user), '9', 'app-key'), status: back ? 'R' : 'C', currencyAmt: points(usd), amt: usd, test: '0', survey_id: offerId,
      offerHash: rapidoreachOfferHash(tx, 'app-key'), txnHash: rapidoreachTxnHash(tx, SECRET),
    }, { ip: '62.171.147.161' }),
    forge: (call) => ({ ...call, path: call.path.replace(/transactionId=[^&]*/, 'transactionId=forged') }),
    bare: (call) => ({ ...call, path: call.path.replace(/&offerHash=.*/, '') }),
  },
  rewardtym: {
    env: { REWARDTYM_PARTNER_ID: '1', REWARDTYM_WEBHOOK_SECRET: SECRET },
    call: ({ user, offerId, tx, usd, step, back }) => {
      const fields = { user_id: user, conversion_id: tx, offer_id: offerId, status: back ? 'reversed' : 'approved', publisher_payout_usd: Number(usd), payout_amount: Number(points(usd)), event_name: step || null };
      return post('rewardtym', { ...fields, signature: rewardtymSignature(fields, SECRET) });
    },
    forge: (call) => ({ ...call, body: call.body.replace(/"publisher_payout_usd":[^,]*/, '"publisher_payout_usd":99') }),
    bare: (call) => ({ ...call, body: call.body.replace(/,"signature":"[^"]*"/, '') }),
  },
  admantum: {
    env: { ADMANTUM_APP_ID: '1', ADMANTUM_SECRET_KEY: SECRET },
    // AdMantum takes a payment back under a new transaction id.
    call: ({ user, offerId, tx, usd, back }) => get('admantum', {
      offer_id: offerId, user_id: user, amount: points(usd), payout: usd, transaction_id: back ? `${tx}-back` : tx, status: back ? '0' : '1',
      hash: admantumHash({ userId: user, offerId, amount: points(usd), secret: SECRET }),
    }),
    forge: (call) => ({ ...call, path: call.path.replace(/amount=[^&]*/, 'amount=9900') }),
    bare: (call) => ({ ...call, path: call.path.replace(/&hash=.*/, '') }),
  },
  ogads: {
    env: { OGADS_API_KEY: SECRET, OGADS_AFFILIATE_ID: '50752', OGADS_API_ENDPOINT: 'https://trkoffer.org/api/v2', OGADS_POSTBACK_SECRET: undefined, OGADS_POSTBACK_IPS: undefined },
    call: ({ user, offerId, tx, usd, back }) => get('ogads', {
      user_id: ogadsAffSub4(user, SECRET), payout: minus(back, usd), offer_id: offerId, aff_id: '50752', ran: tx,
    }),
    forge: (call) => ({ ...call, path: call.path.replace(/user_id=[^&]*/, 'user_id=forged') }),
    bare: (call) => ({ ...call, path: call.path.replace(/user_id=([0-9a-f-]+)\.[0-9a-f]+/, 'user_id=$1') }),
  },
  offery: {
    env: { OFFERY_API_KEY: 'key', OFFERY_SECRET_KEY: SECRET },
    call: ({ user, offerId, tx, usd, step, back }) => {
      const signed = { subId: compact(user), transId: tx, reward: points(usd) };
      return get('offery', { ...signed, payout: usd, status: back ? '2' : '1', offer_id: offerId, event_id: step || '', signature: offerySignature({ ...signed, secret: SECRET }) });
    },
    forge: (call) => ({ ...call, path: call.path.replace(/reward=[^&]*/, 'reward=9900') }),
    bare: (call) => ({ ...call, path: call.path.replace(/&signature=.*/, '') }),
  },
  gemiad: {
    env: { GEMIAD_SECRET_KEY: SECRET },
    call: ({ user, offerId, tx, usd, step, back }) => get('gemiad', {
      userId: user, offerId, eventId: step || '', payout: usd, reward: points(usd), txid: tx, status: back ? 'rejected' : 'completed',
      hash: gemiadPostbackHash({ userId: user, offerId, txId: tx, secret: SECRET }),
    }, { ip: GEMIAD_POSTBACK_IP }),
    // One transaction id for every step of an offer: the step tells them apart.
    sameTxForSteps: true,
    forge: (call) => ({ ...call, path: call.path.replace(/txid=[^&]*/, 'txid=forged') }),
    bare: (call) => ({ ...call, path: call.path.replace(/&hash=.*/, '') }),
  },
  mylead: {
    env: { MYLEAD_POSTBACK_SECRET: SECRET, MYLEAD_SECRET_KEY: undefined, MYLEAD_POSTBACK_IPS: undefined },
    route: 'pages/api/offerwall/mylead.js',
    call: ({ user, offerId, tx, usd, back }) => get('mylead', {
      user_id: user, offer_id: offerId, txid: tx, payout: usd, payout_cents: String(Math.round(Number(usd) * 100)), status: back ? 'rejected' : 'approved', secret: SECRET,
    }),
    forge: (call) => ({ ...call, path: call.path.replace(/secret=.*/, 'secret=forged') }),
    bare: (call) => ({ ...call, path: call.path.replace(/&secret=.*/, '') }),
  },
  bradium: {
    env: { BRADIUM_WALL_ID: 'OW-1', BRADIUM_WHSEC: SECRET, BRADIUM_PUBLISHER_ID: 'PUB-1' },
    call: ({ user, offerId, tx, usd, back }) => {
      const body = {
        event: back ? 'reward.reversed' : 'reward.credited',
        mode: 'live',
        publisher_id: 'PUB-1',
        user_id: user,
        currency_amount: Number(points(usd)),
        txn_id: tx,
        offer_id: offerId,
        status: back ? 'reversed' : 'credited',
      };
      const raw = JSON.stringify(body);
      const t = Math.floor(Date.now() / 1000);
      return post('bradium', body, { headers: { 'x-bradium-signature': `t=${t},v1=${bradiumSignature(t, raw, SECRET)}` } });
    },
    forge: (call) => ({ ...call, body: call.body.replace(/"currency_amount":[^,]*/, '"currency_amount":99') }),
    bare: (call) => ({ ...call, headers: { 'content-type': 'application/json' } }),
  },
  perkox: {
    env: { PERKOX_POSTBACK_SECRET: SECRET, PERKOX_API_TOKEN: 'token', PERKOX_APP_ID: '1' },
    call: ({ user, offerId, tx, usd, back }) => {
      const status = back ? 'reversed' : 'approved';
      const payout = minus(back, usd);
      return get('perkox', {
        user_id: user, player_id: user, click_id: user, conversion_id: tx, payout, status, offer_id: offerId,
        signature: perkoxPostbackSignature({ clickId: user, conversionId: tx, payout, status, secret: SECRET }),
      });
    },
    forge: (call) => ({ ...call, path: call.path.replace(/payout=[^&]*/, 'payout=9.00') }),
    bare: (call) => ({ ...call, path: call.path.replace(/&signature=.*/, '') }),
  },
  revboost: {
    env: { REVBOOST_ENABLED: '1' },
    call: ({ user, offerId, tx, usd, step, back }) => get('revboost', {
      uid: user, campaign: offerId, order: tx, event: step || '1', payout: minus(back, usd), s1: user, status: back ? 'reversed' : 'approved',
    }, { ip: REVBOOST_POSTBACK_IPS[0] }),
    forge: (call) => ({ ...call, ip: STRANGER_IP, headers: { 'x-forwarded-for': REVBOOST_POSTBACK_IPS[0] } }),
    bare: (call) => ({ ...call, ip: STRANGER_IP }),
  },
};
