/**
 * Offerwall signature helpers. Pure functions, no I/O.
 * Comparisons are constant-time on equal-length buffers.
 */
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

export function safeEqual(left, right) {
  const a = Buffer.from(String(left ?? ''), 'utf8');
  const b = Buffer.from(String(right ?? ''), 'utf8');
  if (a.length === 0 || a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export function hmacHex(algorithm, secret, payload) {
  return createHmac(algorithm, String(secret)).update(String(payload)).digest('hex');
}

export function md5Hex(payload) {
  return createHash('md5').update(String(payload)).digest('hex');
}

export function sha256Hex(payload) {
  return createHash('sha256').update(String(payload)).digest('hex');
}

/** BitLabs: HMAC-SHA1 of the callback URL with the trailing &hash= value removed. */
export function bitlabsCallbackValid(fullUrl, secret) {
  const marker = '&hash=';
  const at = String(fullUrl).lastIndexOf(marker);
  if (at < 0) return false;
  const signed = String(fullUrl).slice(0, at);
  const received = String(fullUrl).slice(at + marker.length);
  return safeEqual(hmacHex('sha1', secret, signed), received);
}

/**
 * Prime: SHA1 of the called URL without hash and shash, then the salt.
 * https://docs.primeearn.com/integration/postbacks
 */
export function primeUrlHash(fullUrl, salt) {
  const [base, search = ''] = String(fullUrl).split('?');
  const kept = search.split('&').filter((part) => part && !/^s?hash(=|$)/.test(part)).join('&');
  return createHash('sha1').update(`${kept ? `${base}?${kept}` : base}${salt}`).digest('hex');
}

/** TheoremReach entry and callback: URL-safe Base64 HMAC-SHA1 of the URL up to &hash=. */
export function theoremReachHash(urlWithoutHash, secret) {
  const digest = createHmac('sha1', String(secret)).update(String(urlWithoutHash)).digest();
  return digest.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function theoremReachCallbackValid(fullUrl, secret) {
  const marker = '&hash=';
  const at = String(fullUrl).lastIndexOf(marker);
  if (at < 0) return false;
  const signed = String(fullUrl).slice(0, at);
  const received = decodeURIComponent(String(fullUrl).slice(at + marker.length));
  return safeEqual(theoremReachHash(signed, secret), received);
}

/**
 * ayeT-Studios: HMAC-SHA256 of alphabetically sorted, URL-encoded query
 * parameters (space as +), keyed by the publisher API key.
 */
export function ayetSortedQuery(params) {
  const entries = Object.entries(params || {})
    .filter(([, value]) => value !== undefined && value !== null)
    .map(([key, value]) => [String(key), Array.isArray(value) ? String(value[0] ?? '') : String(value)]);
  entries.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return entries
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value).replace(/%20/g, '+')}`)
    .join('&');
}

export function ayetCallbackValid(params, secret, headerHash) {
  if (!headerHash) return false;
  return safeEqual(hmacHex('sha256', secret, ayetSortedQuery(params)), String(headerHash).trim());
}

/** AdGem v3: HMAC-SHA256 of the raw POST body, compared with the Signature header. */
export function adgemV3Valid(rawBody, secret, signatureHeader) {
  if (!signatureHeader) return false;
  return safeEqual(hmacHex('sha256', secret, rawBody), String(signatureHeader).trim());
}

/** Lootably: SHA256(userID + ip + revenue + currencyReward + secret). */
export function lootablyHash({ userID, ip, revenue, currencyReward, secret }) {
  return sha256Hex(`${userID}${ip}${revenue}${currencyReward}${secret}`);
}

/** CPX Research postback: md5(trans_id + "-" + app secure hash). Wall hash: md5(user_id + "-" + hash). */
export function cpxPostbackHash(transId, secret) {
  return md5Hex(`${transId}-${secret}`);
}

export function cpxWallHash(userId, secret) {
  return md5Hex(`${userId}-${secret}`);
}

/** Torox: md5(oid + "-" + user_id + "-" + placement key). */
export function toroxPostbackHash(oid, userId, secret) {
  return md5Hex(`${oid}-${userId}-${secret}`);
}

/** Bradium: HMAC-SHA256 of `${t}.${rawBody}` keyed with the wall secret. */
export function bradiumSignature(timestamp, rawBody, secret) {
  return hmacHex('sha256', secret, `${timestamp}.${rawBody}`);
}

export function bradiumSignatureValid({ header, rawBody, secret, now = Date.now() } = {}) {
  const parts = Object.fromEntries(
    String(header || '')
      .split(',')
      .map((item) => item.trim().split('=', 2))
      .filter((pair) => pair.length === 2),
  );
  const t = Number(parts.t);
  const given = String(parts.v1 || '').trim().toLowerCase();
  if (!secret || !given || !Number.isFinite(t)) return false;
  if (Math.abs(Math.floor(Number(now) / 1000) - t) > 300) return false;
  return safeEqual(bradiumSignature(t, String(rawBody || ''), secret), given);
}

/** PerkOX: HMAC-SHA256 of click_id|conversion_id|payout|status. */
export function perkoxPostbackSignature({ clickId, conversionId, payout, status, secret }) {
  return hmacHex('sha256', secret, `${clickId}|${conversionId}|${payout}|${status}`);
}

/**
 * TapResearch GET postback: HMAC-MD5 of the percent-decoded query string
 * before the trailing sig, keyed with the API secret. Literal + stays +.
 */
export function tapresearchCallbackValid(requestUrl, secret) {
  const raw = String(requestUrl || '');
  const queryAt = raw.indexOf('?');
  if (queryAt < 0 || !secret) return false;
  const query = raw.slice(queryAt + 1);
  const marker = '&sig=';
  const at = query.lastIndexOf(marker);
  if (at < 0) return false;
  const unsigned = query.slice(0, at);
  const received = query.slice(at + marker.length);
  let decoded;
  try {
    decoded = decodeURIComponent(unsigned.replace(/\+/g, '%2B'));
  } catch {
    return false;
  }
  return safeEqual(hmacHex('md5', secret, decoded), received);
}

/** RapidoReach legacy callback hashes. They cover the transaction id only. */
export function rapidoreachOfferHash(transactionId, appKey) {
  return md5Hex(`${transactionId}${appKey}`);
}

export function rapidoreachTxnHash(transactionId, appSecret) {
  return md5Hex(`${transactionId}${appSecret}`);
}

/** RapidoReach web UID: internalUserId-appId-md5(internalUserId-appId-appKey). */
export function rapidoreachUid(internalUserId, appId, appKey) {
  const checksum = md5Hex(`${internalUserId}-${appId}-${appKey}`);
  return `${internalUserId}-${appId}-${checksum}`;
}

/** AdMantum: MD5 of uid + offer id + virtual currency + secret, no separators. */
export function admantumHash({ userId, offerId, amount, secret }) {
  return md5Hex(`${userId}${offerId}${amount}${secret}`);
}

export function admantumHashValid({ userId, offerId, amount, secret, hash }) {
  const received = String(hash || '').trim().toLowerCase();
  if (!received || !secret) return false;
  return safeEqual(admantumHash({ userId, offerId, amount, secret }), received);
}

/** Offerwall.GG: HMAC-SHA256 of userId:transactionId:currencyAmount. */
export function offerwallGgSignature({ userId, transactionId, currencyAmount, secret }) {
  return hmacHex('sha256', secret, `${userId}:${transactionId}:${currencyAmount}`);
}

/**
 * RewardTym: HMAC-SHA256 hex over JSON of every field except signature.
 * Keys are sorted alphabetically and null or undefined fields are omitted.
 * The hex digest is compared case-insensitively.
 */
export function rewardtymCanonicalJson(fields) {
  const sorted = {};
  for (const key of Object.keys(fields || {}).sort()) {
    if (key === 'signature') continue;
    const value = fields[key];
    if (value === null || value === undefined) continue;
    sorted[key] = value;
  }
  return JSON.stringify(sorted);
}

export function rewardtymSignature(fields, secret) {
  return hmacHex('sha256', secret, rewardtymCanonicalJson(fields));
}

export function rewardtymSignatureValid(fields, signature, secret) {
  const received = String(signature || '').trim().toLowerCase();
  if (!received || !secret) return false;
  return safeEqual(rewardtymSignature(fields, secret), received);
}

/** inBrain: MD5(PanelistId + RewardId + callback secret). */
export function inbrainSignature(panelistId, rewardId, secret) {
  return md5Hex(`${panelistId}${rewardId}${secret}`);
}

/** TimeWall: SHA256(userID + revenue + secret). */
export function timewallHash(userId, revenue, secret) {
  return sha256Hex(`${userId}${revenue}${secret}`);
}

function headerText(value) {
  if (Array.isArray(value)) return String(value[0] || '').trim();
  return String(value || '').trim();
}

export function clientIp(req) {
  // Vercel sets x-vercel-forwarded-for and x-real-ip to the real client.
  // The leftmost x-forwarded-for value can be supplied by the caller, so the
  // rightmost hop is the one Vercel appended.
  const vercelForwarded = headerText(req?.headers?.['x-vercel-forwarded-for']);
  if (vercelForwarded) {
    const parts = vercelForwarded.split(',').map((part) => part.trim()).filter(Boolean);
    return parts[0] || '';
  }
  const realIp = headerText(req?.headers?.['x-real-ip']);
  if (realIp) return realIp;
  const forwarded = headerText(req?.headers?.['x-forwarded-for']);
  if (forwarded) {
    const parts = forwarded.split(',').map((part) => part.trim()).filter(Boolean);
    return parts[parts.length - 1] || '';
  }
  return req?.socket?.remoteAddress || '';
}

export function rapidoreachHashMatches(received, expected) {
  const left = String(received || '').trim().toLowerCase();
  const right = String(expected || '').trim().toLowerCase();
  return safeEqual(left, right);
}

function normalizeIp(value) {
  return String(value || '').trim().replace(/^\[|\]$/g, '').replace(/^::ffff:/i, '').toLowerCase();
}

export function ipAllowed(ip, allowlist) {
  if (!allowlist || allowlist.length === 0) return true;
  const normalized = normalizeIp(ip);
  return allowlist.some((entry) => {
    const rule = normalizeIp(entry);
    if (!rule) return false;
    if (rule.endsWith('##')) return normalized.startsWith(rule.slice(0, -2));
    if (rule.includes('/')) {
      const [base, bitsText] = rule.split('/');
      const bits = Number(bitsText);
      if (!Number.isInteger(bits) || bits < 0 || bits > 32) return false;
      const toInt = (value) => value.split('.').reduce((acc, octet) => (acc << 8) + Number(octet), 0) >>> 0;
      if (!/^\d+\.\d+\.\d+\.\d+$/.test(normalized) || !/^\d+\.\d+\.\d+\.\d+$/.test(base)) return false;
      const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
      return (toInt(normalized) & mask) === (toInt(base) & mask);
    }
    return normalized === rule;
  });
}

/** Short HMAC-SHA256 of the offerwall user id, keyed from the OGAds API key. */
export function ogadsUserMac(userId, apiKey) {
  const key = hmacHex('sha256', String(apiKey || ''), 'ogads-aff-sub4');
  return hmacHex('sha256', key, String(userId || '').trim().toLowerCase()).slice(0, 16);
}

export function ogadsAffSub4(userId, apiKey) {
  const uid = String(userId || '').trim().toLowerCase();
  if (!uid || !apiKey) return '';
  return `${uid}.${ogadsUserMac(uid, apiKey)}`;
}

export function ogadsAffSub4Valid(raw, apiKey) {
  const value = String(raw || '').trim().toLowerCase();
  const dot = value.lastIndexOf('.');
  if (dot < 1 || !apiKey) return '';
  const uid = value.slice(0, dot);
  const mac = value.slice(dot + 1);
  if (!/^[0-9a-f]{16}$/.test(mac)) return '';
  return safeEqual(ogadsUserMac(uid, apiKey), mac) ? uid : '';
}
