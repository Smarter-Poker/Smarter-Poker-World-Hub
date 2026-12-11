/**
 * Server-side Reddit Conversions API (v3). No-op unless both REDDIT_CAPI_TOKEN
 * (server only, never NEXT_PUBLIC) and a real pixel id are set.
 *
 * Endpoint: POST https://ads-api.reddit.com/api/v3/pixels/{pixel_id}/conversion_events
 * Docs: https://business.reddithelp.com/s/article/map-a-catalog-to-a-signal-source
 *       https://ads-api-reddit.netlify.app/docs/v3/guides/programs/capi/migration
 * Dedup: metadata.conversion_id equals the browser pixel's conversionId.
 * Set REDDIT_CAPI_TEST_ID to route events to Events Manager > Test events.
 */
import { createHash } from 'node:crypto';
import { resolveRedditPixelId } from './pixelId.mjs';

const ID_RE = /^[A-Za-z0-9._:-]{8,80}$/;
const CLICK_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,255}$/;

export function redditCapiPixelId() {
  return resolveRedditPixelId(process.env.NEXT_PUBLIC_REDDIT_PIXEL_ID || process.env.REDDIT_PIXEL_ID);
}

export function redditCapiToken() {
  return String(process.env.REDDIT_CAPI_TOKEN || '').trim();
}

export function redditCapiEnabled() {
  return Boolean(redditCapiToken() && redditCapiPixelId());
}

const sha256 = (v) => createHash('sha256').update(v).digest('hex');

function cleanEmail(email) {
  if (typeof email !== 'string') return '';
  const v = email.trim().toLowerCase();
  return v && v.length <= 254 && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v) ? v : '';
}

function cleanShort(value, max) {
  if (typeof value !== 'string') return '';
  const t = value.trim();
  return t && t.length <= max ? t : '';
}

/** Build the v3 payload (exported for tests). */
export function buildSignUpPayload(input = {}, now = Date.now()) {
  const conversionId = cleanShort(input.conversionId, 80);
  if (!conversionId || !ID_RE.test(conversionId)) return null;
  const user = {};
  const email = cleanEmail(input.email);
  if (email) user.email = sha256(email);
  const ip = cleanShort(input.clientIp, 64);
  const ua = cleanShort(input.userAgent, 512);
  const uuid = cleanShort(input.rdtUuid, 128);
  if (ip) user.ip_address = ip;
  if (ua) user.user_agent = ua;
  if (uuid) user.uuid = uuid;
  const event = {
    event_at: now,
    action_source: 'WEBSITE',
    event_source_url: cleanShort(input.eventSourceUrl, 500) || 'https://smarter.poker/auth/signup',
    type: { tracking_type: 'SIGN_UP' },
    metadata: { conversion_id: conversionId },
    user,
  };
  const clickId = cleanShort(input.clickId, 256);
  if (clickId && CLICK_RE.test(clickId)) event.click_id = clickId;
  const data = { events: [event] };
  const testId = cleanShort(process.env.REDDIT_CAPI_TEST_ID || '', 80);
  if (testId) data.test_id = testId;
  return { data };
}

/**
 * Describe the SignUp body without posting it. Used for a dry run and for
 * @smarter-poker-qa.invalid signups so tests do not create a real conversion.
 * The hash, token, IP, and user agent are not returned.
 */
export function describeSignUpProbe(input = {}) {
  const payload = buildSignUpPayload(input);
  const event = payload && payload.data && payload.data.events && payload.data.events[0];
  const user = event && event.user;
  return {
    ok: true,
    sent: false,
    dryRun: true,
    ready: redditCapiEnabled(),
    conversionId: event ? event.metadata.conversion_id : null,
    hasClickId: Boolean(event && event.click_id),
    hasEmailHash: Boolean(user && user.email),
    hasIp: Boolean(user && user.ip_address),
    hasUserAgent: Boolean(user && user.user_agent),
    trackingType: event ? event.type.tracking_type : null,
  };
}

export function isQaSignupEmail(email) {
  return typeof email === 'string' && email.trim().toLowerCase().endsWith('@smarter-poker-qa.invalid');
}

/** Send SignUp. Never throws; returns { sent:false, reason } when unset. */
export async function sendRedditSignUp(input = {}, fetchImpl = globalThis.fetch) {
  if (!redditCapiEnabled()) return { sent: false, reason: 'unset' };
  const payload = buildSignUpPayload(input);
  if (!payload) return { sent: false, reason: 'conversion_id' };
  const url = `https://ads-api.reddit.com/api/v3/pixels/${encodeURIComponent(redditCapiPixelId())}/conversion_events`;
  try {
    const response = await fetchImpl(url, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        Authorization: `Bearer ${redditCapiToken()}`,
        'User-Agent': 'smarter.poker-capi/1.0',
      },
      body: JSON.stringify(payload),
    });
    return { sent: response.ok === true, status: response.status };
  } catch (_) {
    return { sent: false, reason: 'network' };
  }
}
