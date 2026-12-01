/**
 * Server-side Meta Conversions API. No-ops unless both META_CAPI_TOKEN and
 * the pixel id are set. The browser pixel and this call share event_id so
 * Meta can dedupe CompleteRegistration.
 */
import { createHash } from 'node:crypto';

const PIXEL_RE = /^\d{5,20}$/;
const EVENT_ID_RE = /^[A-Za-z0-9._:-]{8,80}$/;

export function metaCapiPixelId() {
  const id = String(process.env.NEXT_PUBLIC_META_PIXEL_ID || process.env.META_PIXEL_ID || '').trim();
  return PIXEL_RE.test(id) ? id : '';
}

export function metaCapiToken() {
  return String(process.env.META_CAPI_TOKEN || '').trim();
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

function cleanShort(value, max) {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > max) return '';
  return trimmed;
}

/**
 * Send CompleteRegistration. Returns { sent: false } when the token or pixel
 * id is unset, or when eventId is missing. Never throws for a Meta HTTP error.
 */
export async function sendCompleteRegistration(input = {}, fetchImpl = globalThis.fetch) {
  if (!metaCapiEnabled()) return { sent: false, reason: 'unset' };
  const eventId = cleanShort(input.eventId, 80);
  if (!eventId || !EVENT_ID_RE.test(eventId)) return { sent: false, reason: 'event_id' };
  const userData = {};
  const email = cleanEmail(input.email);
  if (email) userData.em = [sha256(email)];
  const ip = cleanShort(input.clientIp, 64);
  const userAgent = cleanShort(input.userAgent, 512);
  const fbp = cleanShort(input.fbp, 128);
  const fbc = cleanShort(input.fbc, 256);
  if (ip) userData.client_ip_address = ip;
  if (userAgent) userData.client_user_agent = userAgent;
  if (fbp) userData.fbp = fbp;
  if (fbc) userData.fbc = fbc;
  const source = cleanShort(input.eventSourceUrl, 500) || 'https://smarter.poker/auth/signup';
  const payload = {
    data: [
      {
        event_name: 'CompleteRegistration',
        event_time: Math.floor(Date.now() / 1000),
        event_id: eventId,
        action_source: 'website',
        event_source_url: source,
        user_data: userData,
      },
    ],
  };
  const url = `https://graph.facebook.com/v21.0/${metaCapiPixelId()}/events?access_token=${encodeURIComponent(metaCapiToken())}`;
  try {
    const response = await fetchImpl(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    return { sent: response.ok === true, status: response.status };
  } catch (_) {
    return { sent: false, reason: 'network' };
  }
}
