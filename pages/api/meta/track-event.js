/**
 * POST /api/meta/track-event
 *
 * Server-side Meta Conversions API endpoint for high-intent post-signup player
 * activation milestones (e.g. PhoneVerified, FirstHandPlayed, FirstDrillCompleted,
 * FirstTriviaCompleted, StartTrial). Strictly allowlisted and rate-limited.
 *
 * No-ops cleanly with `{ ok: true, sent: false }` until META_CAPI_TOKEN is set.
 */
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import {
  META_ACTIVATION_EVENTS,
  sendMetaActivationEvent,
} from '../../../src/lib/meta/conversionsApi.mjs';

function headerIp(req) {
  const forwarded = req.headers['x-forwarded-for'];
  const raw = Array.isArray(forwarded) ? forwarded[0] : forwarded || req.socket?.remoteAddress || '';
  return String(raw).split(',')[0].trim();
}

function cookieValue(req, name) {
  const raw = req.headers.cookie;
  if (typeof raw !== 'string' || !raw) return '';
  const parts = raw.split(';');
  for (const part of parts) {
    const trimmed = part.trim();
    if (trimmed.startsWith(`${name}=`)) {
      try {
        return decodeURIComponent(trimmed.slice(name.length + 1));
      } catch {
        return '';
      }
    }
  }
  return '';
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Allow', 'POST');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });
  if (!applyRateLimit(req, res, LIMITS.write)) return;

  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const eventName = typeof body.eventName === 'string' ? body.eventName.trim() : '';
  if (!META_ACTIVATION_EVENTS.has(eventName)) {
    return res.status(400).json({ ok: false, error: 'Unsupported activation event.' });
  }

  const result = await sendMetaActivationEvent({
    eventName,
    eventId: body.eventId,
    userId: body.userId,
    email: body.email,
    firstName: body.firstName,
    lastName: body.lastName,
    fbclid: body.fbclid,
    eventSourceUrl: body.eventSourceUrl,
    customData: body.customData,
    clientIp: headerIp(req),
    userAgent: req.headers['user-agent'],
    fbp: cookieValue(req, '_fbp'),
    fbc: cookieValue(req, '_fbc'),
  });
  return res.status(200).json({ ok: true, sent: result.sent === true });
}
