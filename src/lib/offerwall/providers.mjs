/**
 * Offerwall provider registry.
 *
 * A provider is enabled only when every env name in `requiredEnv` is set.
 * A provider with `enabledFlag` also stays off until that flag is on.
 * Secrets stay on the server. Wall URLs are built server-side for the
 * signed-in player's stable user id (the Supabase auth UUID, lowercase).
 */

import {
  admantumHashValid,
  adgemV3Valid,
  ayetCallbackValid,
  bitlabsCallbackValid,
  cpxPostbackHash,
  cpxWallHash,
  primeUrlHash,
  inbrainSignature,
  ipAllowed,
  lootablyHash,
  offerwallGgSignature,
  rapidoreachHashMatches,
  rapidoreachOfferHash,
  rapidoreachTxnHash,
  rapidoreachUid,
  rewardtymSignatureValid,
  ogadsAffSub4Valid,
  safeEqual,
  tapresearchCallbackValid,
  theoremReachCallbackValid,
  theoremReachHash,
  timewallHash,
  toroxPostbackHash,
  bradiumSignatureValid,
  perkoxPostbackSignature,
} from './crypto.mjs';
import { currencyDisagreesWithUsd, diamondsFromProviderCurrency, diamondsFromUsd, readShare } from './money.mjs';
import { ogadsSenderProven, ogadsTransactionId } from './ogads.mjs';
import { parseOfferyPostback } from './adapters/offery.mjs';
import { parseGemiadPostback } from './adapters/gemiad.mjs';
import { parseMyleadPostback } from './adapters/mylead.mjs';
import { isScreenoutSignal, readListedDiamonds } from './screenout.mjs';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function stableOfferwallUserId(userId) {
  const id = String(userId || '').trim().toLowerCase();
  return UUID_RE.test(id) ? id : '';
}

function envSet(env, names) {
  return names.every((name) => typeof env[name] === 'string' && env[name].trim() !== '');
}

function q(query, ...keys) {
  for (const key of keys) {
    const value = query?.[key];
    if (value !== undefined && value !== null && String(value) !== '') {
      return Array.isArray(value) ? String(value[0]) : String(value);
    }
  }
  return '';
}

function num(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function flagFraud(query, fields) {
  const hits = [];
  for (const field of fields) {
    const value = q(query, field);
    if (!value) continue;
    if (/vpn|proxy|duplicate|fraud|multi.?account/i.test(value)) hits.push(`${field}:${value}`);
  }
  return hits;
}

function creditFromUsdOrCurrency({ usd, currency, share }) {
  if (usd !== '' && usd !== undefined && usd !== null && Number(usd) !== 0) {
    return diamondsFromUsd(usd, share);
  }
  if (currency !== '' && currency !== undefined && currency !== null) {
    return diamondsFromProviderCurrency(currency, share);
  }
  return 0;
}

function reconcileFlags(flags, usd, currency, share) {
  if (!currencyDisagreesWithUsd(usd, currency, share)) return flags;
  return [...flags, 'currency_usd_mismatch'];
}

export const PRIME_POSTBACK_IPS = Object.freeze(['168.119.57.82', '49.12.33.196', '49.13.14.251']);
export const CPX_POSTBACK_IPS = Object.freeze(['157.90.97.92', '2a01:4f8:d0a:30ff::2']);
export const REVBOOST_POSTBACK_IPS = Object.freeze(['3.210.230.219']);

export const OFFERWALL_PROVIDERS = [
  {
    id: 'bitlabs',
    name: 'BitLabs',
    category: 'surveys',
    requiredEnv: ['BITLABS_API_TOKEN', 'BITLABS_APP_SECRET'],
    frameHosts: ['https://web.bitlabs.ai'],
    successBody: 'OK',
    postbackUrl: 'https://smarter.poker/api/offerwall/bitlabs?uid=[%USER:UID%]&tx=[%TX%]&val=[%VALUE:CURRENCY%]&raw=[%VALUE:USD%]&type=[%ACTIVITY:TYPE%]&ref=[%REF%]',
    buildWallUrl({ userId, env }) {
      const url = new URL('https://web.bitlabs.ai/');
      url.searchParams.set('uid', userId);
      url.searchParams.set('token', env.BITLABS_API_TOKEN);
      return url.toString();
    },
    parse({ query, env, requestUrl }) {
      const type = q(query, 'type').toUpperCase();
      const reversal = type === 'RECONCILIATION';
      const screenout = type === 'SCREENOUT' || isScreenoutSignal(type);
      const share = readShare(env, 'bitlabs');
      const diamonds = creditFromUsdOrCurrency({
        usd: q(query, 'raw'),
        currency: q(query, 'val'),
        share,
      });
      return {
        userId: q(query, 'uid'),
        transactionId: q(query, 'tx'),
        referenceId: q(query, 'ref'),
        kind: reversal ? 'reversal' : screenout ? 'screenout' : 'credit',
        diamonds: reversal ? -Math.abs(diamonds || 0) : diamonds,
        listedDiamonds: readListedDiamonds(query, share),
        payoutUsd: num(q(query, 'raw')),
        test: false,
        fraudFlags: reconcileFlags(flagFraud(query, ['reason']), q(query, 'raw'), q(query, 'val'), share),
        verified: bitlabsCallbackValid(requestUrl, env.BITLABS_APP_SECRET),
      };
    },
  },
  {
    id: 'ayet',
    name: 'ayeT-Studios',
    category: 'offers',
    requiredEnv: ['AYET_ADSLOT_ID', 'AYET_API_KEY'],
    frameHosts: ['https://offerwall.ayet.io'],
    successBody: 'OK',
    postbackUrl: 'https://smarter.poker/api/offerwall/ayet?transaction_id={transaction_id}&external_identifier={external_identifier}&currency_amount={currency_amount}&payout_usd={payout_usd}&is_chargeback={is_chargeback}',
    buildWallUrl({ userId, env }) {
      const url = new URL('https://offerwall.ayet.io/offers');
      url.searchParams.set('adSlot', env.AYET_ADSLOT_ID);
      url.searchParams.set('externalIdentifier', userId);
      return url.toString();
    },
    parse({ query, headers, env }) {
      const chargeback = q(query, 'is_chargeback') === '1' || q(query, 'transaction_id').startsWith('r-');
      const share = readShare(env, 'ayet');
      const diamonds = creditFromUsdOrCurrency({
        usd: q(query, 'payout_usd'),
        currency: q(query, 'currency_amount', 'amount'),
        share,
      });
      return {
        userId: q(query, 'external_identifier', 'uid'),
        transactionId: q(query, 'transaction_id'),
        referenceId: q(query, 'transaction_id').replace(/^r-/, ''),
        kind: chargeback ? 'reversal' : 'credit',
        diamonds: chargeback ? -Math.abs(diamonds) : diamonds,
        payoutUsd: num(q(query, 'payout_usd')),
        test: false,
        fraudFlags: reconcileFlags(flagFraud(query, ['chargeback_reason']), q(query, 'payout_usd'), q(query, 'currency_amount', 'amount'), share),
        verified: ayetCallbackValid(query, env.AYET_API_KEY, headers['x-ayetstudios-security-hash']),
      };
    },
  },
  {
    id: 'cpx',
    name: 'CPX Research',
    category: 'surveys',
    requiredEnv: ['CPX_APP_ID', 'CPX_SECURE_HASH'],
    frameHosts: ['https://offers.cpx-research.com'],
    successBody: 'OK',
    postbackUrl: 'https://smarter.poker/api/offerwall/cpx?status={status}&trans_id={trans_id}&user_id={user_id}&amount_local={amount_local}&amount_usd={amount_usd}&hash={secure_hash}',
    buildWallUrl({ userId, env }) {
      const url = new URL('https://offers.cpx-research.com/index.php');
      url.searchParams.set('app_id', env.CPX_APP_ID);
      url.searchParams.set('ext_user_id', userId);
      url.searchParams.set('secure_hash', cpxWallHash(userId, env.CPX_SECURE_HASH));
      return url.toString();
    },
    parse({ query, env, ip }) {
      const status = q(query, 'status');
      const reversal = status === '2';
      // Public CPX docs list status 1 completed and 2 canceled. If a live
      // callback also carries a screen-out type or status, treat it as one.
      const screenout = !reversal && (isScreenoutSignal(status) || isScreenoutSignal(q(query, 'type')));
      const share = readShare(env, 'cpx');
      const diamonds = creditFromUsdOrCurrency({
        usd: q(query, 'amount_usd'),
        currency: q(query, 'amount_local'),
        share,
      });
      const hash = q(query, 'hash', 'secure_hash');
      return {
        userId: q(query, 'user_id'),
        transactionId: q(query, 'trans_id'),
        referenceId: q(query, 'trans_id'),
        kind: reversal ? 'reversal' : screenout ? 'screenout' : 'credit',
        diamonds: reversal ? -Math.abs(diamonds) : diamonds,
        listedDiamonds: readListedDiamonds(query, share),
        payoutUsd: num(q(query, 'amount_usd')),
        test: false,
        fraudFlags: reconcileFlags([], q(query, 'amount_usd'), q(query, 'amount_local'), share),
        ipAllowlist: CPX_POSTBACK_IPS,
        // CPX signs a player's own link with the same rule, over the player id, and
        // the player can read it there. A transaction is never a player id.
        verified: Boolean(hash)
          && !UUID_RE.test(q(query, 'trans_id').trim())
          && safeEqual(cpxPostbackHash(q(query, 'trans_id'), env.CPX_SECURE_HASH), hash)
          && ipAllowed(ip, CPX_POSTBACK_IPS),
      };
    },
  },
  {
    id: 'theoremreach',
    name: 'TheoremReach',
    category: 'surveys',
    requiredEnv: ['THEOREMREACH_API_KEY', 'THEOREMREACH_SECRET'],
    frameHosts: ['https://theoremreach.com'],
    successBody: 'OK',
    postbackUrl: 'https://smarter.poker/api/offerwall/theoremreach?user_id={user_id}&tx_id={tx_id}&reward={reward}&currency={currency}&reversal={reversal}&debug={debug}',
    buildWallUrl({ userId, env }) {
      const base = `https://theoremreach.com/respondent_entry/direct?api_key=${encodeURIComponent(env.THEOREMREACH_API_KEY)}&user_id=${encodeURIComponent(userId)}`;
      return `${base}&hash=${encodeURIComponent(theoremReachHash(base, env.THEOREMREACH_SECRET))}`;
    },
    parse({ query, env, requestUrl }) {
      const debug = q(query, 'debug') === 'true';
      const reversal = q(query, 'reversal') === 'true' || num(q(query, 'currency', 'reward')) < 0;
      const screenout = !reversal && (
        isScreenoutSignal(q(query, 'status', 'type'))
        || q(query, 'screenout') === 'true'
        || q(query, 'disqualified') === 'true'
      );
      const share = readShare(env, 'theoremreach');
      const diamonds = creditFromUsdOrCurrency({
        usd: q(query, 'currency', 'reward_amount_in_dollars'),
        currency: q(query, 'reward'),
        share,
      });
      return {
        userId: q(query, 'user_id'),
        transactionId: q(query, 'tx_id', 'transaction_id'),
        referenceId: q(query, 'tx_id', 'transaction_id'),
        kind: reversal ? 'reversal' : screenout ? 'screenout' : 'credit',
        diamonds: reversal ? -Math.abs(diamonds) : diamonds,
        listedDiamonds: readListedDiamonds(query, share),
        payoutUsd: num(q(query, 'currency', 'reward_amount_in_dollars')),
        test: debug,
        fraudFlags: reconcileFlags([], q(query, 'currency', 'reward_amount_in_dollars'), q(query, 'reward'), share),
        verified: theoremReachCallbackValid(requestUrl, env.THEOREMREACH_SECRET),
      };
    },
  },
  {
    id: 'adgem',
    name: 'AdGem',
    category: 'offers',
    requiredEnv: ['ADGEM_APP_ID', 'ADGEM_POSTBACK_KEY'],
    frameHosts: ['https://api.adgem.com'],
    successBody: '',
    successStatus: 200,
    postbackUrl: 'https://smarter.poker/api/offerwall/adgem',
    buildWallUrl({ userId, env }) {
      const url = new URL('https://api.adgem.com/v1/wall');
      url.searchParams.set('appid', env.ADGEM_APP_ID);
      url.searchParams.set('player_id', userId);
      return url.toString();
    },
    parse({ body, rawBody, headers, env }) {
      const data = body?.data || {};
      const share = readShare(env, 'adgem');
      const payout = num(data.payout);
      const diamonds = creditFromUsdOrCurrency({
        usd: payout,
        currency: data.amount,
        share,
      });
      const allow = String(env.ADGEM_POSTBACK_IPS || '')
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean);
      return {
        userId: String(data.player_id || '').toLowerCase(),
        transactionId: String(data.conversion_id || ''),
        referenceId: String(data.conversion_id || ''),
        kind: payout < 0 || diamonds < 0 ? 'reversal' : 'credit',
        diamonds: payout < 0 ? -Math.abs(diamonds) : diamonds,
        payoutUsd: payout,
        test: false,
        fraudFlags: reconcileFlags([], payout, data.amount, share),
        ipAllowlist: allow,
        verified: adgemV3Valid(rawBody || '', env.ADGEM_POSTBACK_KEY, headers.signature),
      };
    },
  },
  {
    id: 'lootably',
    name: 'Lootably',
    category: 'offers',
    requiredEnv: ['LOOTABLY_PLACEMENT_ID', 'LOOTABLY_POSTBACK_SECRET'],
    frameHosts: ['https://wall.lootably.com'],
    successBody: '1',
    postbackUrl: 'https://smarter.poker/api/offerwall/lootably?userID={userID}&transactionID={transactionID}&ip={ip}&revenue={revenue}&currencyReward={currencyReward}&status={status}&hash={hash}',
    buildWallUrl({ userId, env }) {
      const url = new URL('https://wall.lootably.com/');
      url.searchParams.set('placementID', env.LOOTABLY_PLACEMENT_ID);
      url.searchParams.set('sid', userId);
      return url.toString();
    },
    parse({ query, env }) {
      const status = q(query, 'status') || '1';
      const reversal = status === '0';
      const share = readShare(env, 'lootably');
      const diamonds = creditFromUsdOrCurrency({
        usd: q(query, 'revenue'),
        currency: q(query, 'currencyReward', 'reward'),
        share,
      });
      const expected = lootablyHash({
        userID: q(query, 'userID'),
        ip: q(query, 'ip', 'userIP'),
        revenue: q(query, 'revenue'),
        currencyReward: q(query, 'currencyReward', 'reward'),
        secret: env.LOOTABLY_POSTBACK_SECRET,
      });
      return {
        userId: q(query, 'userID'),
        transactionId: q(query, 'transactionID'),
        referenceId: q(query, 'transactionID'),
        kind: reversal ? 'reversal' : 'credit',
        diamonds: reversal ? -Math.abs(diamonds) : diamonds,
        payoutUsd: num(q(query, 'revenue')),
        test: false,
        fraudFlags: reconcileFlags([], q(query, 'revenue'), q(query, 'currencyReward', 'reward'), share),
        verified: safeEqual(expected, q(query, 'hash')),
      };
    },
  },
  {
    id: 'offerwallgg',
    name: 'Offerwall.GG',
    category: 'offers',
    requiredEnv: ['OFFERWALLGG_PUBLIC_KEY', 'OFFERWALLGG_SECRET_KEY', 'OFFERWALLGG_PLACEMENT_ID'],
    frameHosts: ['https://offerwall.gg'],
    successBody: 'OK',
    postbackUrl: 'https://smarter.poker/api/offerwall/offerwallgg?user={userId}&tx={transactionId}&amount={currencyAmount}&status={status}&test={test}&sig={signature}&offerId={offerId}&goalId={goalId}',
    buildWallUrl({ userId, env }) {
      // Docs: https://offerwall.gg/wall/{publicKey}?userId={userId}. The
      // placement id gates the card; the public key is what the wall URL uses.
      return `https://offerwall.gg/wall/${encodeURIComponent(env.OFFERWALLGG_PUBLIC_KEY)}?userId=${encodeURIComponent(userId)}`;
    },
    parse({ query, body, env }) {
      const fields = offerwallGgFields(query, body);
      // Placement callbacks use the short names. The full names are accepted too.
      // Amount is already Diamonds at 100 per USD. Signature covers user:tx:amount.
      const userId = q(fields, 'user', 'userId');
      const transactionId = q(fields, 'tx', 'transactionId');
      const amount = q(fields, 'amount', 'currencyAmount');
      const status = q(fields, 'status').toLowerCase();
      const reversal = status === 'reversed';
      const credit = status === 'credited';
      // Documented statuses are credited and reversed. If a live callback
      // reports screen-out, disqualification, or terminate, handle it.
      const screenout = !reversal && !credit && isScreenoutSignal(status);
      const share = readShare(env, 'offerwallgg');
      const diamonds = diamondsFromProviderCurrency(amount, share);
      const expected = offerwallGgSignature({
        userId,
        transactionId,
        currencyAmount: amount,
        secret: env.OFFERWALLGG_SECRET_KEY,
      });
      const received = q(fields, 'sig', 'signature').toLowerCase();
      return {
        userId,
        transactionId,
        referenceId: transactionId,
        offerId: q(fields, 'offerId', 'offer_id'),
        kind: reversal ? 'reversal' : credit ? 'credit' : screenout ? 'screenout' : 'pending',
        diamonds: reversal ? -Math.abs(diamonds) : (credit || screenout) ? Math.max(0, diamonds) : 0,
        listedDiamonds: readListedDiamonds(fields, share),
        payoutUsd: num(q(fields, 'payoutUsd')) || num(amount) / 100,
        test: q(fields, 'test') === '1',
        fraudFlags: [],
        verified: Boolean(received) && safeEqual(expected, received),
      };
    },
  },
  {
    id: 'torox',
    name: 'Torox',
    category: 'offers',
    requiredEnv: ['TOROX_PLACEMENT_ID', 'TOROX_APP_TOKEN'],
    frameHosts: ['https://wall.torox.io'],
    successBody: '1',
    failureBody: '0',
    postbackUrl: 'https://smarter.poker/api/offerwall/torox?id={id}&oid={oid}&amount={amount}&user_id={user_id}&payout={payout}&sig={sig}',
    async buildWallUrl({ userId, env }) {
      const endpoint = new URL('https://api.wall.torox.io/partner/session');
      endpoint.searchParams.set('placement_id', env.TOROX_PLACEMENT_ID);
      endpoint.searchParams.set('token', env.TOROX_APP_TOKEN);
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ player: { uid: userId } }),
      });
      if (!response.ok) return '';
      const payload = await response.json();
      return payload?.ok && typeof payload.wall_url === 'string' ? payload.wall_url : '';
    },
    parse({ query, env, ip }) {
      const share = readShare(env, 'torox');
      const amount = num(q(query, 'amount'));
      const payout = num(q(query, 'payout'));
      const reversal = amount < 0 || payout < 0;
      const diamonds = creditFromUsdOrCurrency({
        usd: payout,
        currency: amount,
        share,
      });
      return {
        userId: q(query, 'user_id'),
        transactionId: q(query, 'id'),
        referenceId: q(query, 'id'),
        kind: reversal ? 'reversal' : 'credit',
        diamonds: reversal ? -Math.abs(diamonds) : diamonds,
        payoutUsd: payout,
        test: false,
        fraudFlags: reconcileFlags([], payout, amount, share),
        ipAllowlist: ['44.212.211.226'],
        verified: safeEqual(toroxPostbackHash(q(query, 'oid'), q(query, 'user_id'), env.TOROX_APP_TOKEN), q(query, 'sig'))
          && ipAllowed(ip, ['44.212.211.226']),
      };
    },
  },
  {
    id: 'adgate',
    name: 'AdGate Media',
    category: 'offers',
    requiredEnv: ['ADGATE_WALL_CODE'],
    frameHosts: ['https://wall.adgaterewards.com'],
    successBody: 'OK',
    postbackUrl: 'https://smarter.poker/api/offerwall/adgate?conversion_id={conversion_id}&user_id={s1}&point_value={points}&usd_value={payout}&state={state}',
    buildWallUrl({ userId, env }) {
      return `https://wall.adgaterewards.com/${encodeURIComponent(env.ADGATE_WALL_CODE)}/${encodeURIComponent(userId)}`;
    },
    parse({ query, env, ip }) {
      const state = q(query, 'state') || (q(query, 'status') === '0' ? 'rejected' : 'approved');
      if (state === 'pending') {
        return { userId: q(query, 'user_id', 's1'), transactionId: q(query, 'conversion_id'), kind: 'pending', diamonds: 0, payoutUsd: 0, test: false, fraudFlags: [], verified: true, ipAllowlist: adgateIps(env) };
      }
      const reversal = state === 'rejected';
      const share = readShare(env, 'adgate');
      const diamonds = creditFromUsdOrCurrency({
        usd: q(query, 'usd_value', 'payout'),
        currency: q(query, 'point_value', 'points'),
        share,
      });
      const allow = adgateIps(env);
      return {
        userId: q(query, 'user_id', 's1'),
        transactionId: q(query, 'conversion_id'),
        referenceId: q(query, 'conversion_id'),
        kind: reversal ? 'reversal' : 'credit',
        diamonds: reversal ? -Math.abs(diamonds) : diamonds,
        payoutUsd: num(q(query, 'usd_value', 'payout')),
        test: false,
        fraudFlags: reconcileFlags(flagFraud(query, ['reason']), q(query, 'usd_value', 'payout'), q(query, 'point_value', 'points'), share),
        ipAllowlist: allow,
        verified: ipAllowed(ip, allow),
      };
    },
  },
  {
    id: 'revu',
    name: 'RevU',
    category: 'offers',
    requiredEnv: ['REVU_WALL_ID', 'REVU_POSTBACK_IPS'],
    frameHosts: ['https://wall.revenueuniverse.com'],
    successBody: 'OK',
    postbackUrl: 'https://smarter.poker/api/offerwall/revu?uid=$uid$&actionid=$actionid$&status=$status$&currency=$currency$&rate=$rate$&currencytype=$currencytype$',
    buildWallUrl({ userId, env }) {
      return `https://wall.revenueuniverse.com/${encodeURIComponent(env.REVU_WALL_ID)}/offers/${encodeURIComponent(userId)}`;
    },
    parse({ query, env, ip }) {
      const status = q(query, 'status');
      const currencyType = q(query, 'currencytype');
      const reversal = status === '2' || currencyType === '3' || num(q(query, 'currency')) < 0 || num(q(query, 'rate')) < 0;
      const share = readShare(env, 'revu');
      const diamonds = creditFromUsdOrCurrency({
        usd: q(query, 'rate'),
        currency: q(query, 'currency'),
        share,
      });
      const allow = String(env.REVU_POSTBACK_IPS || '').split(',').map((item) => item.trim()).filter(Boolean);
      const trackingOnly = q(query, 'crediting', 'is_crediting_event') === '0';
      return {
        userId: q(query, 'uid', 'userid'),
        transactionId: q(query, 'actionid') || `${q(query, 'campaign')}:${q(query, 'uid')}:${q(query, 'timestamp')}`,
        referenceId: q(query, 'actionid'),
        kind: trackingOnly ? 'pending' : reversal ? 'reversal' : 'credit',
        diamonds: trackingOnly ? 0 : reversal ? -Math.abs(diamonds) : diamonds,
        payoutUsd: num(q(query, 'rate')),
        test: false,
        fraudFlags: reconcileFlags([], q(query, 'rate'), q(query, 'currency'), share),
        ipAllowlist: allow,
        verified: allow.length > 0 && ipAllowed(ip, allow),
      };
    },
  },
  {
    id: 'monlix',
    name: 'Monlix',
    category: 'offers',
    requiredEnv: ['MONLIX_APP_KEY', 'MONLIX_APP_ZONE_ID', 'MONLIX_SECRET_KEY'],
    frameHosts: ['https://rewards.monlix.com'],
    successBody: 'OK',
    postbackUrl: 'https://smarter.poker/api/offerwall/monlix?user_id={user_id}&transaction_id={transaction_id}&payout={payout}&virtual_currency_reward={virtual_currency_reward}&status={status}&secret={secretKey}',
    buildWallUrl({ userId, env }) {
      const url = new URL('https://rewards.monlix.com/');
      url.searchParams.set('app_key', env.MONLIX_APP_KEY);
      url.searchParams.set('app_zone_id', env.MONLIX_APP_ZONE_ID);
      url.searchParams.set('user_id', userId);
      return url.toString();
    },
    parse({ query, env }) {
      const status = q(query, 'status') || '1';
      const reversal = status === '2' || num(q(query, 'payout')) < 0;
      const share = readShare(env, 'monlix');
      const diamonds = creditFromUsdOrCurrency({
        usd: q(query, 'payout'),
        currency: q(query, 'virtual_currency_reward', 'rewardValue'),
        share,
      });
      const presented = q(query, 'secret', 'secretKey', 'secret_key');
      return {
        userId: q(query, 'user_id', 'userId'),
        transactionId: q(query, 'transaction_id', 'transactionId'),
        referenceId: q(query, 'transaction_id', 'transactionId'),
        kind: reversal ? 'reversal' : 'credit',
        diamonds: reversal ? -Math.abs(diamonds) : diamonds,
        payoutUsd: num(q(query, 'payout')),
        test: false,
        fraudFlags: reconcileFlags([], q(query, 'payout'), q(query, 'virtual_currency_reward', 'rewardValue'), share),
        verified: Boolean(presented) && safeEqual(presented, env.MONLIX_SECRET_KEY),
      };
    },
  },
  {
    id: 'inbrain',
    name: 'inBrain.ai',
    category: 'surveys',
    requiredEnv: ['INBRAIN_WALL_URL', 'INBRAIN_CALLBACK_SECRET'],
    frameHosts: ['https://www.inbrain.ai', 'https://surveys.inbrain.ai'],
    successBody: 'OK',
    postbackUrl: 'https://smarter.poker/api/offerwall/inbrain',
    buildWallUrl({ userId, env }) {
      const template = env.INBRAIN_WALL_URL;
      return template.replaceAll('{userId}', encodeURIComponent(userId));
    },
    parse({ body, env }) {
      const payload = body || {};
      const rewardType = String(payload.RewardType || '');
      const reversal = rewardType === 'offer_completion_reversed' || num(payload.Reward) < 0 || num(payload.RevenueAmount) < 0;
      const share = readShare(env, 'inbrain');
      const diamonds = creditFromUsdOrCurrency({
        usd: payload.RevenueAmount,
        currency: payload.Reward,
        share,
      });
      const panelistId = String(payload.PanelistId || '');
      const rewardId = String(payload.RewardId || '');
      return {
        userId: panelistId,
        transactionId: rewardId,
        referenceId: rewardId,
        kind: reversal ? 'reversal' : rewardType === 'survey_disqualified' || isScreenoutSignal(rewardType) ? 'screenout' : 'credit',
        diamonds: reversal ? -Math.abs(diamonds) : diamonds,
        listedDiamonds: readListedDiamonds(payload, share),
        payoutUsd: num(payload.RevenueAmount),
        test: payload.IsTest === true || payload.IsTest === 'true',
        fraudFlags: reconcileFlags([], payload.RevenueAmount, payload.Reward, share),
        verified: Boolean(payload.Sig) && safeEqual(inbrainSignature(panelistId, rewardId, env.INBRAIN_CALLBACK_SECRET), payload.Sig),
      };
    },
  },
  {
    id: 'timewall',
    name: 'TimeWall',
    category: 'offers',
    requiredEnv: ['TIMEWALL_WALL_URL', 'TIMEWALL_SECRET'],
    frameHosts: ['https://timewall.io', 'https://www.timewall.io'],
    successBody: 'OK',
    postbackUrl: 'https://smarter.poker/api/offerwall/timewall?userID={userID}&transactionID={transactionID}&revenue={revenue}&currencyAmount={currencyAmount}&hash={hash}&type={type}',
    buildWallUrl({ userId, env }) {
      return env.TIMEWALL_WALL_URL.replaceAll('{userId}', encodeURIComponent(userId));
    },
    parse({ query, env, ip }) {
      const type = q(query, 'type') || 'credit';
      const reversal = type === 'chargeback';
      const share = readShare(env, 'timewall');
      const diamonds = creditFromUsdOrCurrency({
        usd: q(query, 'revenue'),
        currency: q(query, 'currencyAmount'),
        share,
      });
      const allow = String(env.TIMEWALL_POSTBACK_IPS || '173.44.49.203').split(',').map((item) => item.trim()).filter(Boolean);
      return {
        userId: q(query, 'userID'),
        transactionId: q(query, 'transactionID'),
        referenceId: q(query, 'transactionID'),
        kind: reversal ? 'reversal' : 'credit',
        diamonds: reversal ? -Math.abs(diamonds) : diamonds,
        payoutUsd: num(q(query, 'revenue')),
        test: false,
        fraudFlags: reconcileFlags([], q(query, 'revenue'), q(query, 'currencyAmount'), share),
        ipAllowlist: allow,
        verified: safeEqual(timewallHash(q(query, 'userID'), q(query, 'revenue'), env.TIMEWALL_SECRET), q(query, 'hash'))
          && ipAllowed(ip, allow),
      };
    },
  },
  {
    // Surveys and games answer on this one address.
    // https://docs.primeearn.com/integration/postbacks (read 2026-12-24)
    id: 'primesurveys',
    name: 'Prime',
    category: 'offers',
    kind: 'native',
    requiredEnv: ['PRIME_SURVEYS_APP_KEY'],
    enabledFlag: 'PRIMESURVEYS_ENABLED',
    frameHosts: ['https://partners.primeearn.com', 'https://monetize.primeearn.com'],
    successBody: 'OK',
    postbackUrl: 'https://smarter.poker/api/offerwall/primesurveys?user={user}&tx_id={tx_id}&type={type}&reward={reward}&payout={payout}&task_id={task_id}',
    buildWallUrl({ userId, env }) {
      const app = String(env?.PRIME_SURVEYS_APP_KEY || '').trim();
      const uid = String(userId || '').trim().toLowerCase();
      if (!app || !UUID_RE.test(uid)) return '';
      const url = new URL('https://monetize.primeearn.com/');
      url.searchParams.set('app', app);
      url.searchParams.set('uuid', uid);
      return url.toString();
    },
    parse({ query, env, ip, requestUrl }) {
      const type = q(query, 'type');
      const status = q(query, 'status').toUpperCase();
      // Surveys: 1 complete, 2 screen-out, 3 bonus, 4 taken back.
      // Games: 3 bonus, 7 complete, 9 taken back, 11 on hold, 18 in progress.
      // The survey dashboard has no {status} macro, so an empty status is a
      // finished survey event and the outcome comes from type alone.
      const completed = !status || status === 'COMPLETED' || /^\{.*\}$/.test(status);
      let kind = 'pending';
      if (type === '4' || type === '9') kind = 'reversal';
      else if (type === '2') kind = 'screenout';
      else if (['1', '3', '7'].includes(type) && completed) kind = 'credit';
      // A state prefix (u- r- p- c-) is dropped so every call about one
      // payment carries the same id.
      const transactionId = q(query, 'tx_id').replace(/^[urpc]-/i, '');
      const eventId = q(query, 'event_id', 'task_uuid', 'task_id');
      // The docs do not say if a survey payout is dollars or cents, so the
      // reward, which is already our currency, is the only amount paid.
      const rewardRaw = q(query, 'reward');
      const payoutRaw = q(query, 'payout');
      const reward = Math.abs(diamondsFromProviderCurrency(rewardRaw, readShare(env, 'primesurveys')));
      const payoutUsd = num(payoutRaw);
      const primePaidScreenout = kind === 'screenout' && (reward > 0 || payoutUsd > 0);
      const secret = String(env.PRIME_SURVEYS_POSTBACK_SECRET || '').trim();
      const ipOk = ipAllowed(ip, PRIME_POSTBACK_IPS);
      const hashOk = Boolean(secret)
        && safeEqual(primeUrlHash(requestUrl, secret), q(query, 'hash').toLowerCase());
      return {
        userId: q(query, 'user'),
        transactionId,
        referenceId: transactionId,
        eventId,
        kind,
        diamonds: kind === 'reversal' ? -reward : kind === 'pending' ? 0 : kind === 'screenout' && !primePaidScreenout ? 0 : reward,
        offerId: q(query, 'offer_id', 'offer_hash'),
        payoutUsd: kind === 'screenout' && !primePaidScreenout ? 0 : payoutUsd,
        test: false,
        fraudFlags: [],
        ipAllowlist: PRIME_POSTBACK_IPS,
        // Prime's survey dashboard shows no postback secret. When the salt is
        // unset, the published sender IPs are the proof.
        verified: ipOk && (secret ? hashOk : true),
      };
    },
  },
  {
    id: 'tapresearch',
    name: 'TapResearch',
    category: 'surveys',
    requiredEnv: ['TAPRESEARCH_API_TOKEN', 'TAPRESEARCH_SECRET', 'TAPRESEARCH_WALL_URL'],
    frameHosts: ['https://www.tapresearch.com'],
    successBody: 'OK',
    postbackUrl: 'https://smarter.poker/api/offerwall/tapresearch',
    buildWallUrl({ userId, env }) {
      const template = String(env.TAPRESEARCH_WALL_URL || '');
      if (template.includes('{userId}')) return template.replaceAll('{userId}', encodeURIComponent(userId));
      const url = new URL(template);
      url.searchParams.set('uid', userId);
      return url.toString();
    },
    parse({ query, env, requestUrl, ip }) {
      const share = readShare(env, 'tapresearch');
      const revenue = q(query, 'revenue');
      const payoutAmount = q(query, 'payout_amount');
      const diamonds = creditFromUsdOrCurrency({
        usd: revenue,
        currency: payoutAmount,
        share,
      });
      const reversal = num(revenue) < 0 || num(payoutAmount) < 0;
      const tokenOk = safeEqual(q(query, 'api_token'), env.TAPRESEARCH_API_TOKEN);
      return {
        userId: q(query, 'uid'),
        transactionId: q(query, 'cpid'),
        referenceId: q(query, 'cpid'),
        kind: reversal ? 'reversal' : 'credit',
        diamonds: reversal ? -Math.abs(diamonds) : diamonds,
        payoutUsd: num(revenue),
        test: false,
        fraudFlags: reconcileFlags([], revenue, payoutAmount, share),
        ipAllowlist: ['34.198.225.203', '3.88.121.21', '3.89.214.250', '3.92.129.242'],
        verified: tokenOk && tapresearchCallbackValid(requestUrl, env.TAPRESEARCH_SECRET) && ipAllowed(ip, ['34.198.225.203', '3.88.121.21', '3.89.214.250', '3.92.129.242']),
      };
    },
  },
  {
    id: 'rapidoreach',
    name: 'RapidoReach',
    category: 'surveys',
    requiredEnv: ['RAPIDOREACH_APP_ID', 'RAPIDOREACH_APP_KEY', 'RAPIDOREACH_SECRET'],
    frameHosts: ['https://www.rapidoreach.com'],
    successBody: 'OK',
    postbackUrl: 'https://smarter.poker/api/offerwall/rapidoreach?transactionId={transactionId}&endUserId={endUserId}&status={status}&currencyAmt={currencyAmt}&amt={amt}&offerHash={offerHash}&txnHash={txnHash}&test={test}',
    buildWallUrl({ userId, env }) {
      // RapidoReach rejects a hyphen in the internal user id. The callback
      // restores the UUID hyphens before the ledger lookup.
      const internalUserId = String(userId).replace(/-/g, '');
      const uid = rapidoreachUid(internalUserId, env.RAPIDOREACH_APP_ID, env.RAPIDOREACH_APP_KEY);
      return `https://www.rapidoreach.com/ofw/?userId=${encodeURIComponent(uid)}`;
    },
    parse({ query, env, ip }) {
      const status = (q(query, 'status', 'cmd') || '').toUpperCase();
      const transactionId = q(query, 'transactionId');
      const share = readShare(env, 'rapidoreach');
      const diamonds = creditFromUsdOrCurrency({
        usd: q(query, 'amt'),
        currency: q(query, 'currencyAmt'),
        share,
      });
      const reversal = status === 'R' || status === 'REVERSAL';
      const credit = status === 'C' || status === 'CREDIT';
      const screenout = status === 'F' || status === 'P';
      const test = q(query, 'test') === '1' || transactionId.startsWith('TEST-');
      const allow = [
        '62.171.147.161',
        '161.97.78.55',
        '173.212.227.149',
        '75.119.139.250',
        '75.119.139.251',
        '89.250.70.73',
      ];
      const hashesOk = rapidoreachHashMatches(q(query, 'offerHash'), rapidoreachOfferHash(transactionId, env.RAPIDOREACH_APP_KEY))
        && rapidoreachHashMatches(q(query, 'txnHash'), rapidoreachTxnHash(transactionId, env.RAPIDOREACH_SECRET));
      return {
        userId: rapidoreachInternalUserId(q(query, 'endUserId', 'userId'), env.RAPIDOREACH_APP_ID),
        transactionId,
        referenceId: transactionId,
        kind: reversal ? 'reversal' : credit ? 'credit' : screenout ? 'screenout' : 'pending',
        diamonds: reversal ? -Math.abs(diamonds) : credit ? diamonds : screenout ? Math.max(0, diamonds) : 0,
        listedDiamonds: readListedDiamonds(query, share),
        payoutUsd: num(q(query, 'amt')),
        test,
        fraudFlags: reconcileFlags([], q(query, 'amt'), q(query, 'currencyAmt'), share),
        ipAllowlist: allow,
        verified: hashesOk && ipAllowed(ip, allow),
      };
    },
  },
  {
    id: 'rewardtym',
    name: 'RewardTym',
    category: 'offers',
    requiredEnv: ['REWARDTYM_PARTNER_ID', 'REWARDTYM_WEBHOOK_SECRET'],
    frameHosts: ['https://rewardtym.online'],
    successBody: 'OK',
    postbackUrl: 'https://smarter.poker/api/offerwall/rewardtym',
    buildWallUrl({ userId, env }) {
      return `https://rewardtym.online/offerwall?partnerid=${encodeURIComponent(env.REWARDTYM_PARTNER_ID)}&userid=${encodeURIComponent(userId)}`;
    },
    parse({ query, body, env }) {
      const fields = rewardtymFields(query, body);
      const status = String(fields.status ?? '').trim().toLowerCase();
      const share = readShare(env, 'rewardtym');
      const publisherUsd = fields.publisher_payout_usd;
      const diamonds = diamondsFromUsd(publisherUsd, share);
      const reversal = status === 'reversed';
      const credit = status === 'approved';
      const screenout = !reversal && !credit && (
        isScreenoutSignal(status) || isScreenoutSignal(fields.reason_code) || isScreenoutSignal(fields.event_name)
      );
      return {
        userId: String(fields.user_id ?? ''),
        transactionId: String(fields.conversion_id ?? ''),
        referenceId: String(fields.conversion_id ?? ''),
        kind: reversal ? 'reversal' : credit ? 'credit' : screenout ? 'screenout' : 'pending',
        diamonds: reversal ? -Math.abs(diamonds) : credit ? diamonds : screenout ? Math.max(0, diamonds) : 0,
        listedDiamonds: readListedDiamonds(fields, share),
        payoutUsd: num(publisherUsd),
        test: false,
        fraudFlags: reconcileFlags([], publisherUsd, fields.payout_amount, share),
        verified: rewardtymSignatureValid(fields, fields.signature, env.REWARDTYM_WEBHOOK_SECRET),
      };
    },
  },
  {
    id: 'admantum',
    name: 'AdMantum',
    category: 'offers',
    requiredEnv: ['ADMANTUM_APP_ID', 'ADMANTUM_SECRET_KEY'],
    frameHosts: ['https://www.admantum.com', 'https://admantum.com'],
    successBody: 'OK',
    failureBody: 'NOT OK',
    postbackUrl: 'https://smarter.poker/api/offerwall/admantum?offer_id={of_id}&user_id={uid}&amount={virtual_currency}&payout={payout}&transaction_id={transaction_id}&status={status}&hash={hash}',
    buildWallUrl({ userId, env }) {
      return `https://www.admantum.com/offers?appid=${encodeURIComponent(env.ADMANTUM_APP_ID)}&uid=${encodeURIComponent(userId)}`;
    },

    parse({ query, body, env }) {
      const fields = admantumFields(query, body);
      const userId = String(fields.user_id ?? fields.uid ?? '');
      const offerId = String(fields.offer_id ?? fields.of_id ?? '');
      const amount = fields.amount ?? fields.virtual_currency ?? '';
      const payout = fields.payout;
      const share = readShare(env, 'admantum');
      const diamonds = creditFromUsdOrCurrency({ usd: payout, currency: amount, share });
      const reversal = String(fields.status ?? '') === '0';
      const credit = String(fields.status ?? '') === '1';
      const screenout = !reversal && !credit && isScreenoutSignal(fields.status);
      return {
        userId,
        transactionId: String(fields.transaction_id ?? ''),
        // A reversal carries a new transaction id. The ledger finds the earlier
        // credit for this user and offer when that original id is absent.
        referenceId: String(fields.transaction_id ?? ''),
        kind: reversal ? 'reversal' : credit ? 'credit' : screenout ? 'screenout' : 'pending',
        diamonds: reversal ? -Math.abs(diamonds) : credit ? diamonds : screenout ? Math.max(0, diamonds) : 0,
        listedDiamonds: readListedDiamonds(fields, share),
        payoutUsd: num(payout),
        test: false,
        fraudFlags: reconcileFlags([], payout, amount, share),
        verified: admantumHashValid({
          userId,
          offerId,
          amount: String(amount ?? ''),
          secret: env.ADMANTUM_SECRET_KEY,
          hash: fields.hash,
        }),
      };
    },
  },
  {
    id: 'ogads',
    name: 'OGAds',
    category: 'offers',
    kind: 'native',
    requiredEnv: ['OGADS_API_KEY', 'OGADS_AFFILIATE_ID', 'OGADS_API_ENDPOINT'],
    frameHosts: [
      'https://trkoffer.org',
      'https://www.trkoffer.org',
      'https://appcomplete.org',
      'https://www.appcomplete.org',
      'https://ogads.com',
      'https://www.ogads.com',
    ],
    successBody: '1',
    failureBody: '0',
    postbackUrl: 'https://smarter.poker/api/offerwall/ogads?user_id={aff_sub4}&payout={payout}&offer_id={offer_id}&offer_name={offer_name}&ip={session_ip}&datetime={datetime}&ts={ts}&aff_id={aff_id}&source={source}&ran={ran}',
    buildWallUrl() {
      return '';
    },
    parse({ query, env, ip }) {
      const userId = ogadsAffSub4Valid(q(query, 'user_id', 'aff_sub4'), env.OGADS_API_KEY);
      const offerId = q(query, 'offer_id');
      const ran = q(query, 'ran');
      const ts = q(query, 'ts', 'datetime');
      const payout = q(query, 'payout');
      const share = readShare(env, 'ogads');
      const diamonds = diamondsFromUsd(payout, share);
      const affiliateOk = q(query, 'aff_id') === '50752' && String(env.OGADS_AFFILIATE_ID || '').trim() === '50752';
      // The player's signed subid is visible in their own offer link, so it says
      // who a conversion is for and never that it happened. Only a proven sender
      // moves Diamonds. Anything else is held for an operator.
      const proven = ogadsSenderProven({ ip, secret: q(query, 'secret'), env });
      return {
        userId,
        offerId,
        ...(proven ? {} : { held: 'sender_not_proven' }),
        transactionId: ogadsTransactionId({ offerId, userId, ran, ts }),
        referenceId: ogadsTransactionId({ offerId, userId, ran, ts }),
        kind: !proven ? 'pending' : Number(payout) < 0 ? 'reversal' : 'credit',
        diamonds: !proven ? 0 : Number(payout) < 0 ? -Math.abs(diamonds) : diamonds,
        payoutUsd: num(payout),
        test: false,
        fraudFlags: proven ? [] : ['sender_not_proven'],
        verified: Boolean(userId) && affiliateOk,
      };
    },
  },
  {
    id: 'offery',
    name: 'Offery',
    category: 'offers',
    kind: 'native',
    requiredEnv: ['OFFERY_API_KEY', 'OFFERY_SECRET_KEY'],
    frameHosts: ['https://offery.io', 'https://www.offery.io'],
    successBody: 'ok',
    failureBody: 'error',
    postbackUrl: 'https://smarter.poker/api/offerwall/offery',
    buildWallUrl() {
      return '';
    },
    parse({ query, body, env }) {
      return parseOfferyPostback({ query, body, env });
    },
  },
  {
    id: 'gemiad',
    name: 'GemiAd',
    category: 'offers',
    kind: 'native',
    requiredEnv: ['GEMIAD_SECRET_KEY'],
    frameHosts: ['https://gemiwall.com', 'https://www.gemiwall.com', 'https://api.gemiwall.com'],
    successBody: 'Approved',
    failureBody: 'Rejected',
    postbackUrl: 'https://smarter.poker/api/offerwall/gemiad?userId={USER_ID}&offerId={OFFER_ID}&offerName={OFFER_NAME}&eventId={EVENT_ID}&eventName={EVENT_NAME}&payout={PAYOUT}&reward={REWARD}&txid={TXID}&status={STATUS}&ip={IPADDR}&sub1={SUB1}&sub2={SUB2}&hash={HASH}',
    buildWallUrl() {
      return '';
    },
    parse({ query, body, env, ip }) {
      return parseGemiadPostback({ query, body, env, ip });
    },
  },
  {
    id: 'mylead',
    name: 'MyLead',
    category: 'offers',
    kind: 'native',
    requiredEnv: ['MYLEAD_POSTBACK_SECRET'],
    acceptedSecretEnv: ['MYLEAD_POSTBACK_SECRET', 'MYLEAD_SECRET_KEY'],
    frameHosts: ['https://mylead.global', 'https://www.mylead.global', 'https://api.mylead.global'],
    successBody: 'OK',
    failureBody: 'Invalid postback',
    postbackUrl: 'https://smarter.poker/api/offerwall/mylead?user_id=[ml_sub1]&offer_id=[ml_sub2]&txid=[transaction_id]&payout=[payout_decimal]&payout_cents=[payout]&status=[status]&secret={MYLEAD_POSTBACK_SECRET}',
    buildWallUrl() {
      return '';
    },
    parse({ query, body, headers, env, ip }) {
      return parseMyleadPostback({ query, body, headers, env, ip });
    },
  },
  {
    id: 'bradium',
    name: 'RevBoost / Bradium',
    category: 'offers',
    kind: 'native',
    requiredEnv: ['BRADIUM_WALL_ID', 'BRADIUM_WHSEC', 'BRADIUM_PUBLISHER_ID'],
    frameHosts: ['https://wall.bradium.com'],
    successBody: '{"ok":true}',
    failureBody: 'Invalid signature',
    postbackUrl: 'https://smarter.poker/api/offerwall/bradium',
    buildWallUrl({ userId, env }) {
      return `https://wall.bradium.com/embed/${encodeURIComponent(env.BRADIUM_WALL_ID)}?user_id=${encodeURIComponent(userId)}`;
    },
    parse({ body, rawBody, headers, env }) {
      const payload = body && typeof body === 'object' ? body : {};
      const header = headers?.['x-bradium-signature'] || headers?.['X-Bradium-Signature'] || '';
      const share = readShare(env, 'bradium');
      const amount = num(payload.currency_amount);
      const diamonds = diamondsFromProviderCurrency(Math.abs(amount), share);
      const event = String(payload.event || '');
      const mode = String(payload.mode || '');
      const test = mode === 'test' || event === 'reward.test' || String(payload.status || '') === 'test';
      const reversal = event === 'reward.reversed' || String(payload.status || '') === 'reversed';
      const credit = event === 'reward.credited' || String(payload.status || '') === 'credited';
      const publisherOk = String(payload.publisher_id || '') === String(env.BRADIUM_PUBLISHER_ID || '').trim();
      return {
        userId: String(payload.user_id || ''),
        offerId: String(payload.offer_id || ''),
        transactionId: String(payload.txn_id || ''),
        referenceId: String(payload.txn_id || ''),
        kind: test ? 'pending' : reversal ? 'reversal' : credit ? 'credit' : 'pending',
        diamonds: test ? 0 : reversal ? -Math.abs(diamonds) : credit ? diamonds : 0,
        payoutUsd: Math.abs(amount) / 100,
        test,
        fraudFlags: [],
        verified: publisherOk && bradiumSignatureValid({
          header,
          rawBody: rawBody || '',
          secret: env.BRADIUM_WHSEC,
        }),
      };
    },
  },
  {
    id: 'perkox',
    name: 'PerkOX',
    category: 'offers',
    kind: 'native',
    requiredEnv: ['PERKOX_POSTBACK_SECRET'],
    frameHosts: ['https://wall.perkox.com', 'https://tracking.perkox.com'],
    successBody: 'OK',
    failureBody: 'Invalid signature',
    postbackUrl: 'https://smarter.poker/api/offerwall/perkox?user_id={player_id}&amount={reward_amount}&payout={payout}&click_id={click_id}&conversion_id={conversion_id}&status={status}&signature={signature}&offer_id={offer_id}',
    buildWallUrl() {
      return '';
    },
    parse({ query, env }) {
      const status = q(query, 'status').trim().toLowerCase();
      const payout = q(query, 'payout');
      const share = readShare(env, 'perkox');
      const diamonds = creditFromUsdOrCurrency({
        usd: payout,
        currency: q(query, 'amount', 'reward_amount'),
        share,
      });
      const reversal = status === 'reversed' || status === 'rejected' || num(payout) < 0;
      const screenout = !reversal && isScreenoutSignal(status);
      const credit = !reversal && !screenout && (status === 'approved' || status === '');
      const clickId = q(query, 'click_id');
      const conversionId = q(query, 'conversion_id', 'transaction_id');
      const expected = perkoxPostbackSignature({
        clickId,
        conversionId,
        payout,
        status: q(query, 'status'),
        secret: env.PERKOX_POSTBACK_SECRET,
      });
      return {
        userId: q(query, 'user_id', 'player_id'),
        offerId: q(query, 'offer_id'),
        transactionId: conversionId,
        referenceId: conversionId,
        kind: reversal ? 'reversal' : screenout ? 'screenout' : credit ? 'credit' : 'pending',
        diamonds: reversal ? -Math.abs(diamonds) : credit || screenout ? Math.max(0, diamonds) : 0,
        listedDiamonds: readListedDiamonds(query, share),
        payoutUsd: num(payout),
        test: false,
        fraudFlags: [],
        verified: Boolean(q(query, 'signature', 'sig'))
          && safeEqual(expected, q(query, 'signature', 'sig').toLowerCase()),
      };
    },
  },
  {
    // ClickGo publisher postback. Dashboard fields: uid, campaign, order,
    // event, s1-s7, payout. Public RevBoost guides also list {click_id},
    // {offer_id}, {transaction_id}, {sub1} and {status}.
    id: 'revboost',
    name: 'RevBoost',
    category: 'offers',
    kind: 'native',
    requiredEnv: [],
    enabledFlag: 'REVBOOST_ENABLED',
    frameHosts: [],
    successBody: 'OK',
    postbackUrl: 'https://smarter.poker/api/offerwall/revboost?uid={uid}&campaign={campaign}&order={order}&event={event}&payout={payout}&s1={s1}&s2={s2}&s3={s3}',
    buildWallUrl() {
      return '';
    },
    parse({ query, env, ip }) {
      const payout = q(query, 'payout');
      const share = readShare(env, 'revboost');
      const diamonds = diamondsFromUsd(Math.abs(num(payout)), share);
      const status = q(query, 'status').trim().toLowerCase();
      const reversal = status === 'reversed' || status === 'rejected' || num(payout) < 0;
      const pending = !reversal && (status === 'pending' || status === 'held');
      const order = q(query, 'order', 'order_id', 'transaction_id', 'click_id');
      const eventId = q(query, 'event', 'event_id');
      const transactionId = order && eventId ? `${order}:${eventId}` : order;
      const userId = [q(query, 'uid'), q(query, 's1'), q(query, 'sub1'), q(query, 'user_id')]
        .map((value) => String(value || '').trim().toLowerCase())
        .find((value) => UUID_RE.test(value)) || q(query, 'uid', 's1', 'sub1', 'user_id');
      return {
        userId,
        offerId: q(query, 'campaign', 'campaign_id', 'offer_id'),
        transactionId,
        referenceId: transactionId,
        eventId,
        kind: reversal ? 'reversal' : pending ? 'pending' : 'credit',
        diamonds: reversal ? -Math.abs(diamonds) : pending ? 0 : diamonds,
        payoutUsd: Math.abs(num(payout)),
        test: false,
        fraudFlags: [],
        ipAllowlist: REVBOOST_POSTBACK_IPS,
        verified: ipAllowed(ip, REVBOOST_POSTBACK_IPS) && Boolean(transactionId) && Boolean(userId),
      };
    },
  },
];

function offerwallGgFields(query, body) {
  const source = body && typeof body === 'object' && !Array.isArray(body) && Object.keys(body).length
    ? { ...(query || {}), ...body }
    : query;
  const fields = { ...(source || {}) };
  delete fields.provider;
  return fields;
}

function admantumFields(query, body) {
  const source = body && typeof body === 'object' && !Array.isArray(body) && Object.keys(body).length
    ? body
    : query;
  const fields = { ...(source || {}) };
  delete fields.provider;
  return fields;
}

function rewardtymFields(query, body) {
  const source = body && typeof body === 'object' && !Array.isArray(body) && Object.keys(body).length
    ? body
    : query;
  const fields = { ...(source || {}) };
  delete fields.provider;
  return fields;
}

function rapidoreachInternalUserId(raw, appId) {
  const value = String(raw || '');
  const suffix = `-${appId}-`;
  const internal = value.includes(suffix) ? value.slice(0, value.indexOf(suffix)) : value;
  const compact = internal.replace(/-/g, '');
  if (/^[0-9a-f]{32}$/i.test(compact)) {
    return `${compact.slice(0, 8)}-${compact.slice(8, 12)}-${compact.slice(12, 16)}-${compact.slice(16, 20)}-${compact.slice(20)}`.toLowerCase();
  }
  return internal;
}

function adgateIps(env) {
  const configured = String(env.ADGATE_POSTBACK_IPS || '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
  if (configured.length) return configured;
  return [
    '52.42.57.125',
    '54.186.70.83',
    '52.39.181.185',
    '54.190.14.75',
    '52.11.36.128',
    '54.191.9.88',
    '3.21.111.51',
    '3.135.140.42',
    '3.133.245.65',
  ];
}

export function getProvider(id) {
  return OFFERWALL_PROVIDERS.find((provider) => provider.id === id) || null;
}

export function enabledProviders(env = process.env) {
  return OFFERWALL_PROVIDERS.filter((provider) => {
    const creds = provider.requiredEnv.length === 0
      || envSet(env, provider.requiredEnv)
      || (Array.isArray(provider.acceptedSecretEnv) && provider.acceptedSecretEnv.some((name) => envSet(env, [name])));
    if (!creds) return false;
    if (provider.enabledFlag && !flagOn(env[provider.enabledFlag])) return false;
    return true;
  });
}

function flagOn(value) {
  return /^(1|true|yes|on)$/i.test(String(value || '').trim());
}

/**
 * Walls shown on Earn Diamonds. RapidoReach stays configured for postbacks,
 * and its tab stays hidden until RAPIDOREACH_ENABLED is on.
 */
export function visibleOfferwallProviders(env = process.env) {
  return enabledProviders(env).filter((provider) => (
    (provider.id !== 'rapidoreach' || flagOn(env.RAPIDOREACH_ENABLED))
    && (provider.id !== 'gemiad' || flagOn(env.GEMIAD_ENABLED))
    && (provider.id !== 'mylead' || flagOn(env.MYLEAD_ENABLED))
    && (provider.id !== 'cpx' || flagOn(env.CPX_ENABLED))
    && (provider.id !== 'torox' || flagOn(env.TOROX_ENABLED))
    && (provider.id !== 'primesurveys' || flagOn(env.PRIMESURVEYS_ENABLED))
    && (provider.id !== 'bradium' || flagOn(env.BRADIUM_ENABLED))
    && (provider.id !== 'perkox' || flagOn(env.PERKOX_ENABLED))
    && (provider.id !== 'revboost' || flagOn(env.REVBOOST_ENABLED))
  ));
}

export function providerFrameHosts() {
  return [...new Set(OFFERWALL_PROVIDERS.flatMap((provider) => provider.frameHosts))];
}

export { envSet };
