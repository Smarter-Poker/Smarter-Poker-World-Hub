/**
 * Privacy-respecting Micro Tasks signals.
 *
 * Raw IP addresses and device ids are hashed before they are stored. The
 * review queue sees the hash, the network class, and the decision reasons.
 */
import { createHmac } from 'node:crypto';
import { clientIp } from './crypto.mjs';

const LOOKUP_TTL_MS = 10 * 60 * 1000;
const lookupCache = new Map();

export function fraudHashSecret(env = process.env) {
  return String(env.OFFERWALL_FRAUD_HASH_SECRET || env.SUPABASE_SERVICE_ROLE_KEY || 'micro-task-fraud').slice(0, 128);
}

export function hashPrivateValue(value, env = process.env) {
  const text = String(value || '').trim();
  if (!text) return '';
  return createHmac('sha256', fraudHashSecret(env)).update(text).digest('hex');
}

export function readDeviceId(req) {
  const header = req?.headers?.['x-sp-device'] || req?.headers?.['x-sp-device-id'];
  const fromHeader = Array.isArray(header) ? header[0] : header;
  const body = req?.body && typeof req.body === 'object' ? req.body : {};
  const raw = String(fromHeader || body.deviceId || body.device_id || '').trim();
  return raw.slice(0, 128);
}

export function readClientSignals(req) {
  const body = req?.body && typeof req.body === 'object' ? req.body : {};
  const webdriverHeader = String(req?.headers?.['x-sp-webdriver'] || '').trim().toLowerCase();
  return {
    webdriver: body.webdriver === true || webdriverHeader === '1' || webdriverHeader === 'true',
  };
}

export function collectRequestSignals(req, env = process.env) {
  const ip = clientIp(req);
  const userAgent = String(req?.headers?.['user-agent'] || '').trim();
  const deviceId = readDeviceId(req);
  return {
    ip,
    ipHash: hashPrivateValue(ip, env),
    userAgent,
    deviceId,
    deviceHash: hashPrivateValue(deviceId, env),
    clientSignals: readClientSignals(req),
    country: String(req?.headers?.['x-vercel-ip-country'] || '').trim().toUpperCase(),
  };
}

function cacheGet(ip) {
  const hit = lookupCache.get(ip);
  if (!hit) return null;
  if (Date.now() - hit.at > LOOKUP_TTL_MS) {
    lookupCache.delete(ip);
    return null;
  }
  return hit.value;
}

function cacheSet(ip, value) {
  lookupCache.set(ip, { at: Date.now(), value });
}

export function resetIpReputationCache() {
  lookupCache.clear();
}

/**
 * Looks up IP reputation. Tests inject `lookup`. Production uses ip-api.com
 * unless OFFERWALL_IP_REPUTATION=off. A failed lookup is unknown, never a block
 * by itself.
 */
export async function lookupIpReputation(ip, { lookup, env = process.env, fetchImpl = fetch } = {}) {
  const address = String(ip || '').trim();
  if (!address || address === '127.0.0.1' || address === '::1') {
    return { status: 'skipped', mobile: false };
  }
  if (typeof lookup === 'function') return lookup(address);
  if (String(env.OFFERWALL_IP_REPUTATION || '').toLowerCase() === 'off') {
    return { status: 'skipped', mobile: false };
  }
  const cached = cacheGet(address);
  if (cached) return cached;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 800);
  try {
    const url = `http://ip-api.com/json/${encodeURIComponent(address)}?fields=status,mobile,proxy,hosting,isp,org,as,query`;
    const response = await fetchImpl(url, { signal: controller.signal });
    const body = await response.json().catch(() => null);
    const value = body && body.status === 'success'
      ? {
        status: 'ok',
        mobile: body.mobile === true,
        proxy: body.proxy === true,
        hosting: body.hosting === true,
        isp: body.isp || '',
        org: body.org || '',
        as: body.as || '',
      }
      : { status: 'unavailable', mobile: false };
    cacheSet(address, value);
    return value;
  } catch {
    const value = { status: 'unavailable', mobile: false };
    cacheSet(address, value);
    return value;
  } finally {
    clearTimeout(timer);
  }
}
