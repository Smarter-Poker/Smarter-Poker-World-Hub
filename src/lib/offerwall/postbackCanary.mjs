/**
 * Postback canary. For each configured partner it builds a real signed test
 * conversion with that partner's own signature rule and the live secret, then
 * checks what the live parser does with it. Nothing is settled or written.
 *
 *   refusal:  an unsigned call is refused
 *   tampered: a signed call whose signed amount or id was changed is refused
 *   signed:   a correctly signed conversion is accepted as a credit
 *
 * A partner with no signing rule here is reported as unproven, never as a pass.
 */
import {
  admantumHash,
  hmacHex,
  cpxPostbackHash,
  ipAllowed,
  offerwallGgSignature,
  primeUrlHash,
  ogadsAffSub4,
  rapidoreachOfferHash,
  rapidoreachTxnHash,
  rapidoreachUid,
  rewardtymSignature,
  toroxPostbackHash,
  bradiumSignature,
  perkoxPostbackSignature,
} from './crypto.mjs';
import { GEMIAD_POSTBACK_IP, gemiadPostbackHash } from './adapters/gemiad.mjs';
import { offerySignature } from './adapters/offery.mjs';
import { ogadsPostbackIps } from './ogads.mjs';
import { CPX_POSTBACK_IPS, PRIME_POSTBACK_IPS, REVBOOST_POSTBACK_IPS } from './providers.mjs';

export const CANARY_USER = 'a0000000-0000-4000-8000-00000000ca01';
const COMPACT_USER = CANARY_USER.replace(/-/g, '');
const STRANGER_IP = '203.0.113.250';
const TX = 'canary-signed';
const REQUEST_MS = 5000;
const CANARY_URL = 'https://smarter.poker/api/offerwall/canary';

/** Each rule returns a signed call and the field a forger would change. */
const SIGNED_CALLS = {
  bitlabs: (env) => {
    const query = { uid: CANARY_USER, tx: TX, val: '100', raw: '1.00', type: 'COMPLETE' };
    const signed = `${CANARY_URL}?${new URLSearchParams(query)}`;
    query.hash = hmacHex('sha1', env.BITLABS_APP_SECRET, signed);
    return { query, url: (fields) => `${CANARY_URL}?${new URLSearchParams(fields)}`, tamper: { raw: '999' } };
  },
  offerwallgg: (env) => ({
    query: {
      user: CANARY_USER, tx: TX, amount: '100', status: 'credited',
      sig: offerwallGgSignature({ userId: CANARY_USER, transactionId: TX, currencyAmount: '100', secret: env.OFFERWALLGG_SECRET_KEY }),
    },
    tamper: { amount: '99999' },
  }),
  admantum: (env) => ({
    query: {
      user_id: CANARY_USER, offer_id: 'canary', amount: '100', payout: '1.00', transaction_id: TX, status: '1',
      hash: admantumHash({ userId: CANARY_USER, offerId: 'canary', amount: '100', secret: env.ADMANTUM_SECRET_KEY }),
    },
    tamper: { amount: '99999' },
  }),
  rewardtym: (env) => {
    const fields = { user_id: CANARY_USER, status: 'approved', publisher_payout_usd: '1', payout_amount: '100', conversion_id: TX };
    return { query: { ...fields, signature: rewardtymSignature(fields, env.REWARDTYM_WEBHOOK_SECRET) }, tamper: { publisher_payout_usd: '999' } };
  },
  offery: (env) => ({
    query: {
      subId: COMPACT_USER, transId: TX, reward: '100', payout: '1.00', status: '1',
      signature: offerySignature({ subId: COMPACT_USER, transId: TX, reward: '100', secret: env.OFFERY_SECRET_KEY }),
    },
    tamper: { reward: '99999' },
  }),
  gemiad: (env) => ({
    query: {
      userId: CANARY_USER, offerId: 'canary', txid: TX, payout: '1.00', status: 'completed',
      hash: gemiadPostbackHash({ userId: CANARY_USER, offerId: 'canary', txId: TX, secret: env.GEMIAD_SECRET_KEY }),
    },
    ip: GEMIAD_POSTBACK_IP,
    tamper: { txid: 'forged' },
  }),
  rapidoreach: (env) => ({
    query: {
      endUserId: rapidoreachUid(COMPACT_USER, env.RAPIDOREACH_APP_ID, env.RAPIDOREACH_APP_KEY),
      transactionId: TX, status: 'C', amt: '1.00', currencyAmt: '100',
      offerHash: rapidoreachOfferHash(TX, env.RAPIDOREACH_APP_KEY),
      txnHash: rapidoreachTxnHash(TX, env.RAPIDOREACH_SECRET),
    },
    ip: '62.171.147.161',
    tamper: { transactionId: 'forged' },
  }),
  ogads: (env) => ({
    query: { user_id: ogadsAffSub4(CANARY_USER, env.OGADS_API_KEY), aff_id: '50752', offer_id: 'canary', payout: '1.00', ran: TX },
    ip: ogadsPostbackIps(env)[0] || STRANGER_IP,
    tamper: { user_id: CANARY_USER },
  }),
  mylead: (env) => ({
    query: { user_id: CANARY_USER, offer_id: 'canary', txid: TX, payout: '1.00', status: 'approved', secret: env.MYLEAD_POSTBACK_SECRET || env.MYLEAD_SECRET_KEY },
    ip: String(env.MYLEAD_POSTBACK_IPS || '').split(',')[0].trim() || STRANGER_IP,
    tamper: { secret: 'forged' },
  }),
  cpx: (env) => ({
    query: { user_id: CANARY_USER, trans_id: TX, status: '1', amount_local: '100', amount_usd: '1.00', hash: cpxPostbackHash(TX, env.CPX_SECURE_HASH) },
    ip: CPX_POSTBACK_IPS[0],
    tamper: { trans_id: 'forged' },
  }),
  torox: (env) => ({
    query: {
      id: TX, oid: 'canary', amount: '100', user_id: CANARY_USER, payout: '1.00',
      sig: toroxPostbackHash('canary', CANARY_USER, env.TOROX_APP_TOKEN),
    },
    ip: '44.212.211.226',
    tamper: { oid: 'forged' },
  }),
  bradium: (env) => {
    const body = {
      event: 'reward.credited', mode: 'live', publisher_id: env.BRADIUM_PUBLISHER_ID,
      user_id: CANARY_USER, currency_amount: 100, txn_id: TX, offer_id: 'canary', status: 'credited',
    };
    const rawBody = JSON.stringify(body);
    const t = Math.floor(Date.now() / 1000);
    return {
      query: {},
      body,
      rawBody,
      headers: { 'x-bradium-signature': `t=${t},v1=${bradiumSignature(t, rawBody, env.BRADIUM_WHSEC)}` },
      tamper: { currency_amount: 999 },
    };
  },
  perkox: (env) => ({
    query: {
      user_id: CANARY_USER, click_id: CANARY_USER, conversion_id: TX, payout: '1.00', status: 'approved',
      signature: perkoxPostbackSignature({
        clickId: CANARY_USER, conversionId: TX, payout: '1.00', status: 'approved', secret: env.PERKOX_POSTBACK_SECRET,
      }),
    },
    tamper: { payout: '9.00' },
  }),
  primesurveys: (env) => {
    const query = { user: CANARY_USER, tx_id: TX, type: '1', reward: '100', payout: '1.00', task_id: '9' };
    const url = (fields) => `${CANARY_URL}?${new URLSearchParams(fields)}`;
    const secret = String(env.PRIME_SURVEYS_POSTBACK_SECRET || '').trim();
    if (secret) query.hash = primeUrlHash(url(query), secret);
    return {
      query,
      url,
      ip: PRIME_POSTBACK_IPS[0],
      tamper: secret ? { reward: '99999' } : {},
    };
  },
  revboost: () => ({
    query: { uid: CANARY_USER, campaign: 'canary', order: TX, event: '1', payout: '1.00', s1: CANARY_USER },
    ip: REVBOOST_POSTBACK_IPS[0],
    tamper: {},
  }),
};

export const CANARY_PARTNERS = Object.freeze(Object.keys(SIGNED_CALLS));

function credits(provider, { query, ip, env, url, body = null, rawBody = '', headers = {} }) {
  let event;
  try {
    event = provider.parse({ query, body, rawBody, headers, env, requestUrl: url ? url(query) : CANARY_URL, ip });
  } catch {
    return false;
  }
  if (!event?.verified || !event.transactionId) return false;
  if (event.ipAllowlist && !ipAllowed(ip, event.ipAllowlist)) return false;
  return event.kind === 'credit' && event.diamonds > 0;
}

export function evaluateProviderCanary(provider, env = {}) {
  const row = { id: provider?.id || '', refusal: false, tampered: false, signed: false, ok: false };
  if (!provider || typeof provider.parse !== 'function') return { ...row, error: 'provider_has_no_parser' };
  row.refusal = !credits(provider, {
    query: { user_id: CANARY_USER, txid: 'canary-unsigned', transaction_id: 'canary-unsigned', payout: '1.00', status: 'approved' },
    ip: STRANGER_IP,
    env,
  });
  const build = Object.hasOwn(SIGNED_CALLS, row.id) ? SIGNED_CALLS[row.id] : null;
  if (!build) return { ...row, error: 'no_signing_rule' };
  const call = build(env);
  const forgedIp = Object.keys(call.tamper).length ? (call.ip || STRANGER_IP) : STRANGER_IP;
  const tamperedBody = call.body ? { ...call.body, ...call.tamper } : null;
  row.tampered = !credits(provider, {
    query: { ...call.query, ...call.tamper },
    ip: forgedIp,
    env,
    url: call.url,
    body: tamperedBody,
    rawBody: tamperedBody ? JSON.stringify(tamperedBody) : call.rawBody,
    headers: call.headers,
  });
  row.signed = credits(provider, {
    query: call.query,
    ip: call.ip || STRANGER_IP,
    env,
    url: call.url,
    body: call.body,
    rawBody: call.rawBody,
    headers: call.headers,
  });
  row.ok = row.refusal && row.tampered && row.signed;
  return row;
}

export function runPostbackCanary(providers = [], env = {}) {
  const results = (Array.isArray(providers) ? providers : []).map((provider) => evaluateProviderCanary(provider, env));
  return summarize(results);
}

function summarize(results) {
  return {
    ok: results.every((row) => row.ok),
    checked: results.length,
    failed: results.filter((row) => !row.ok).map((row) => row.id),
    results,
  };
}

/**
 * The same canary plus one unsigned request to each published route. The
 * refusal must carry that partner's own refusal text, so a firewall or error
 * page that happens to answer 403 is not read as the route refusing.
 */
export async function runLivePostbackCanary(providers = [], env = {}, { base = 'https://smarter.poker', fetchImpl = fetch } = {}) {
  const report = runPostbackCanary(providers, env);
  const byId = new Map(providers.map((provider) => [provider.id, provider]));
  const results = await Promise.all(report.results.map(async (row) => {
    const expected = [byId.get(row.id)?.failureBody, 'Invalid signature', 'Forbidden'].filter(Boolean);
    try {
      const response = await fetchImpl(`${base}/api/offerwall/${encodeURIComponent(row.id)}?txid=canary-unsigned`, {
        signal: AbortSignal.timeout(REQUEST_MS),
        redirect: 'manual',
      });
      const text = (await response.text()).trim();
      const live = response.status === 403 && expected.includes(text);
      return { ...row, liveStatus: response.status, live, ok: row.ok && live };
    } catch (error) {
      return { ...row, liveStatus: 0, live: false, ok: false, error: error?.name || 'request_failed' };
    }
  }));
  return summarize(results);
}
