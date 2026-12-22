/**
 * Server-side Meta Conversions API (Graph API v25.0).
 *
 * No-ops cleanly unless META_CAPI_TOKEN is set. The pixel id defaults to the
 * verified Smarter Poker dataset (1146750628163022); "off" disables the call.
 * Browser pixel and server CAPI share event_id so Meta deduplicates events.
 *
 * Event Match Quality (EMQ) hardening:
 *   - Hashes email (`em`), Supabase userId (`external_id`), first name (`fn`),
 *     and last name (`ln`) with SHA-256 after Meta-spec normalization; raw PII
 *     is never transmitted.
 *   - Synthesizes `fbc` (`fb.1.<unixMs>.<fbclid>`) from first-touch `fbclid`
 *     whenever iOS ITP / privacy browsers strip the `_fbc` cookie.
 *   - Supports optional `lead_id` (Conversions API for CRM) and
 *     `META_CAPI_TEST_EVENT_CODE` for Events Manager verification.
 */
import { createHash, createHmac } from 'node:crypto';
import { resolveMetaPixelId } from './pixelId.mjs';
import { splitFullName } from './nameParts.mjs';

export { splitFullName };

export const META_GRAPH_API_VERSION = 'v25.0';

const EVENT_ID_RE = /^[A-Za-z0-9._:-]{8,80}$/;
// Match middleware.ts + attributionCookie.mjs (Meta fbclid values contain dots)
const FBCLID_RE = /^[A-Za-z0-9._-]{8,220}$/;
const LEAD_ID_RE = /^[0-9]{6,32}$/;

export const META_ACTIVATION_EVENTS = new Set([
  'PhoneVerified',
  'KingsClubJoined',
  'OfferAutoIssued',
  'ActivatedPlayer',
  'FirstHandPlayed',
  'FirstDrillCompleted',
  'FirstTriviaCompleted',
  'StartTrial',
  'Purchase',
]);

export const META_STANDARD_EVENTS = new Set([
  'CompleteRegistration',
  'StartTrial',
  'Purchase',
  'Lead',
]);

export function metaCapiPixelId() {
  return resolveMetaPixelId(process.env.NEXT_PUBLIC_META_PIXEL_ID || process.env.META_PIXEL_ID);
}

export function metaCapiToken() {
  return String(process.env.META_CAPI_TOKEN || '').trim();
}

export function metaCapiTestEventCode() {
  return String(process.env.META_CAPI_TEST_EVENT_CODE || '').trim();
}

export function metaCapiEnabled() {
  return Boolean(metaCapiToken() && metaCapiPixelId());
}

function sha256(value) {
  return createHash('sha256').update(value).digest('hex');
}

function cleanEmail(email) {
  if (typeof email !== 'string') return '';
  const value = email.trim().toLowerCase();
  if (!value || value.length > 254 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value)) return '';
  return value;
}

/**
 * Normalize and SHA-256 hash an email address using Meta's exact CAPI spec
 * (trimmed, lowercased). Shared by CAPI user_data and Lead Ads CRM matching.
 */
export function hashEmailForCrm(email) {
  const clean = cleanEmail(email);
  return clean ? sha256(clean) : '';
}

function cleanNamePart(name) {
  if (typeof name !== 'string') return '';
  const normalized = name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z]/g, '');
  if (!normalized || normalized.length > 64) return '';
  return normalized;
}

function cleanPhoneDigits(phone) {
  if (typeof phone !== 'string') return '';
  const digits = phone.replace(/\D/g, '');
  if (digits.length === 10) return `1${digits}`;
  if (digits.length >= 8 && digits.length <= 15) return digits;
  return '';
}

function cleanGeoCity(city) {
  if (typeof city !== 'string') return '';
  const normalized = city
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z]/g, '');
  if (!normalized || normalized.length > 64) return '';
  return normalized;
}

function cleanGeoState(state) {
  if (typeof state !== 'string') return '';
  const normalized = state.trim().toLowerCase().replace(/[^a-z]/g, '');
  if (normalized.length < 2 || normalized.length > 32) return '';
  return normalized;
}

function cleanGeoCountry(country) {
  if (typeof country !== 'string') return '';
  const trimmed = country.trim();
  if (!trimmed) return '';
  const upper = trimmed.toUpperCase();
  if (upper === 'US' || upper === 'USA' || upper === 'UNITED STATES') return 'us';
  if (/^[A-Z]{2}$/.test(upper)) return upper.toLowerCase();
  return '';
}

function cleanExternalId(id) {
  if (typeof id !== 'string') return '';
  const trimmed = id.trim().toLowerCase();
  if (!trimmed || trimmed.length > 128 || !/^[a-z0-9._:-]+$/.test(trimmed)) return '';
  return trimmed;
}

function cleanShort(value, max) {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > max) return '';
  return trimmed;
}

/**
 * Synthesize a Meta-spec `fbc` value (`fb.1.<creationTimeMs>.<fbclid>`) when
 * the `_fbc` cookie is unavailable (e.g. iOS Safari ITP or in-app browser).
 */
export function synthesizeFbc(fbclid, nowMs = Date.now()) {
  const clean = cleanShort(fbclid, 220);
  if (!clean || !FBCLID_RE.test(clean)) return '';
  const ts = Number.isFinite(Number(nowMs)) ? Math.floor(Number(nowMs)) : Date.now();
  return `fb.1.${ts}.${clean}`;
}

function buildUserData(input = {}, nowMs = Date.now()) {
  const userData = {};
  const email = cleanEmail(input.email);
  if (email) userData.em = [sha256(email)];

  const extId = cleanExternalId(input.userId);
  if (extId) userData.external_id = [sha256(extId)];

  const fn = cleanNamePart(input.firstName);
  if (fn) userData.fn = [sha256(fn)];

  const ln = cleanNamePart(input.lastName);
  if (ln) userData.ln = [sha256(ln)];

  const ph = cleanPhoneDigits(input.phone);
  if (ph) userData.ph = [sha256(ph)];

  const ct = cleanGeoCity(input.city);
  if (ct) userData.ct = [sha256(ct)];

  const st = cleanGeoState(input.state);
  if (st) userData.st = [sha256(st)];

  const country = cleanGeoCountry(input.country);
  if (country) userData.country = [sha256(country)];

  const ip = cleanShort(input.clientIp, 64);
  const userAgent = cleanShort(input.userAgent, 512);
  const fbp = cleanShort(input.fbp, 128);
  const fbcTs = Number.isFinite(Number(input.fbclidTs)) && Number(input.fbclidTs) > 0 ? Number(input.fbclidTs) : nowMs;
  const fbc = cleanShort(input.fbc, 256) || synthesizeFbc(input.fbclid, fbcTs);

  if (ip) userData.client_ip_address = ip;
  if (userAgent) userData.client_user_agent = userAgent;
  if (fbp) userData.fbp = fbp;
  if (fbc) userData.fbc = fbc;

  const leadId = cleanShort(input.leadId, 32);
  if (leadId && LEAD_ID_RE.test(leadId)) {
    userData.lead_id = leadId;
  }

  return userData;
}

function sanitizeCustomData(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const out = {};
  let count = 0;
  for (const [k, v] of Object.entries(raw)) {
    if (count >= 10) break;
    if (!/^[a-z0-9_]{1,40}$/i.test(k)) continue;
    if (typeof v === 'string' && v.trim().length > 0 && v.length <= 120) {
      out[k] = v.trim();
      count += 1;
    } else if (typeof v === 'number' && Number.isFinite(v)) {
      out[k] = v;
      count += 1;
    } else if (typeof v === 'boolean') {
      out[k] = v;
      count += 1;
    }
  }
  return count > 0 ? out : undefined;
}

async function dispatchMetaEvent(eventName, input = {}, fetchImpl = globalThis.fetch) {
  if (!metaCapiEnabled()) return { sent: false, reason: 'unset' };
  const eventId = cleanShort(input.eventId, 80);
  if (!eventId || !EVENT_ID_RE.test(eventId)) return { sent: false, reason: 'event_id' };

  const nowMs = Date.now();
  const nowSec = Math.floor(nowMs / 1000);
  const rawEventTime = Number(input.eventTime);
  const eventTimeSec = (
    Number.isFinite(rawEventTime)
    && rawEventTime >= nowSec - 7 * 24 * 60 * 60 + 60
    && rawEventTime <= nowSec + 60
  ) ? Math.floor(rawEventTime) : nowSec;
  const userData = buildUserData(input, nowMs);
  const source = cleanShort(input.eventSourceUrl, 500) || 'https://smarter.poker/auth/signup';
  const customData = sanitizeCustomData(input.customData);

  const eventObj = {
    event_name: eventName,
    event_time: eventTimeSec,
    event_id: eventId,
    action_source: 'website',
    event_source_url: source,
    user_data: userData,
  };
  if (customData) eventObj.custom_data = customData;

  const payload = { data: [eventObj] };
  const testCode = metaCapiTestEventCode();
  if (testCode) payload.test_event_code = testCode;

  const token = metaCapiToken();
  const appSecret = String(process.env.FACEBOOK_APP_SECRET || '').trim();
  const proofParam = appSecret
    ? `&appsecret_proof=${encodeURIComponent(createHmac('sha256', appSecret).update(token).digest('hex'))}`
    : '';
  const url = `https://graph.facebook.com/${META_GRAPH_API_VERSION}/${metaCapiPixelId()}/events?access_token=${encodeURIComponent(token)}${proofParam}`;
  try {
    const response = await fetchImpl(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return { sent: response.ok === true, status: response.status };
  } catch {
    return { sent: false, reason: 'network' };
  }
}

/**
 * Send CompleteRegistration. Returns { sent: false } when the token or pixel
 * id is unset, or when eventId is missing. Never throws for a Meta HTTP error.
 */
export async function sendCompleteRegistration(input = {}, fetchImpl = globalThis.fetch) {
  return dispatchMetaEvent('CompleteRegistration', input, fetchImpl);
}

/**
 * Send an allowlisted post-signup activation milestone event (e.g.
 * `PhoneVerified`, `FirstHandPlayed`, `FirstDrillCompleted`,
 * `FirstTriviaCompleted`, `StartTrial`, `Purchase`) so Meta Ads can
 * optimize and build Lookalike audiences from real active poker players.
 */
export async function sendMetaActivationEvent(input = {}, fetchImpl = globalThis.fetch) {
  const eventName = cleanShort(input.eventName, 40);
  if (!eventName || !META_ACTIVATION_EVENTS.has(eventName)) {
    return { sent: false, reason: 'unsupported_event' };
  }
  return dispatchMetaEvent(eventName, input, fetchImpl);
}

/**
 * Send any allowlisted standard or activation Meta CAPI event (used by the
 * 7-day unsent-receipt replay queue once META_CAPI_TOKEN is live).
 */
export async function sendMetaEventByName(input = {}, fetchImpl = globalThis.fetch) {
  const eventName = cleanShort(input.eventName, 40);
  if (!eventName || (!META_ACTIVATION_EVENTS.has(eventName) && !META_STANDARD_EVENTS.has(eventName))) {
    return { sent: false, reason: 'unsupported_event' };
  }
  return dispatchMetaEvent(eventName, input, fetchImpl);
}

/**
 * Send a server-side Stripe VIP / Diamond / Merch `Purchase` or `StartTrial`
 * conversion to Meta CAPI using a deterministic eventId (`stripe_cs_<id>` or
 * `stripe_inv_<id>`) for 1:1 browser+server deduplication.
 */
export async function sendMetaPurchase(input = {}, fetchImpl = globalThis.fetch) {
  const eventName = input.eventName === 'StartTrial' ? 'StartTrial' : 'Purchase';
  const rawValue = Number(input.value);
  const currency = cleanShort(input.currency, 8).toUpperCase() || 'USD';
  const customData = {
    ...(input.customData && typeof input.customData === 'object' ? input.customData : {}),
    currency,
    ...(Number.isFinite(rawValue) && rawValue >= 0 ? { value: Math.round(rawValue * 100) / 100 } : {}),
  };
  return dispatchMetaEvent(eventName, { ...input, customData }, fetchImpl);
}
