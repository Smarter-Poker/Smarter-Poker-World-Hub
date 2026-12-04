import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { sendRedditSignUp } from '../../../src/lib/reddit/conversionsApi.mjs';

function headerIp(req) {
  const forwarded = req.headers['x-forwarded-for'];
  const raw = Array.isArray(forwarded) ? forwarded[0] : forwarded || req.socket?.remoteAddress || '';
  return String(raw).split(',')[0].trim();
}

function cookieValue(req, name) {
  const raw = req.headers.cookie;
  if (typeof raw !== 'string' || !raw) return '';
  for (const part of raw.split(';')) {
    const trimmed = part.trim();
    if (trimmed.startsWith(`${name}=`)) {
      try {
        return decodeURIComponent(trimmed.slice(name.length + 1));
      } catch (_) {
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
  const result = await sendRedditSignUp({
    conversionId: body.conversionId,
    email: body.email,
    clickId: body.clickId,
    eventSourceUrl: body.eventSourceUrl,
    clientIp: headerIp(req),
    userAgent: req.headers['user-agent'],
    rdtUuid: cookieValue(req, '_rdt_uuid'),
  });
  return res.status(200).json({ ok: true, sent: result.sent === true });
}
