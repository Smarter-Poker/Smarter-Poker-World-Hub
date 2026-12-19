/**
 * POST /api/meta/complete-registration
 *
 * Authenticated, database-idempotent server-side Meta CAPI CompleteRegistration
 * endpoint. Requires a verified Supabase Bearer JWT (prevents unauthenticated
 * bot/scraper conversion poisoning of Dataset 1146750628163022), derives userId
 * and email strictly from the verified session, merges first-party sp_meta_attr
 * cookies + Lead Ads CRM lead_id lookup, and deduplicates atomically per user.
 */
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { sendCompleteRegistration } from '../../../src/lib/meta/conversionsApi.mjs';
import {
  claimMetaConversionReceipt,
  extractClientIp,
  getMetaServiceSupabase,
  lookupAndMatchLeadId,
  markMetaConversionReceiptSent,
  readMetaCookiesFromRequest,
  resolveAuthenticatedCapiCaller,
} from '../../../src/lib/meta/capiServer.mjs';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Allow', 'POST');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });

  const caller = await resolveAuthenticatedCapiCaller(req);
  if (!caller) {
    return res.status(401).json({ ok: false, error: 'Authentication required.' });
  }
  if (!applyRateLimit(req, res, LIMITS.write)) return;

  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const { fbp, fbc, attr } = readMetaCookiesFromRequest(req);
  const supabase = getMetaServiceSupabase();

  const fbclid =
    (typeof body.fbclid === 'string' && body.fbclid.trim()) ||
    (attr && attr.fbclid) ||
    undefined;
  let leadId =
    (typeof body.leadId === 'string' && body.leadId.trim()) ||
    (attr && attr.leadId) ||
    '';
  if (!leadId && supabase && caller.email) {
    leadId = await lookupAndMatchLeadId(supabase, { email: caller.email, userId: caller.userId });
  }

  const claim = await claimMetaConversionReceipt(supabase, {
    userId: caller.userId,
    eventName: 'CompleteRegistration',
    dedupeKey: 'once',
    eventId: body.eventId || `reg_${caller.userId}`,
    leadId: leadId || null,
  });
  if (claim.duplicate) {
    return res.status(200).json({ ok: true, sent: false, duplicate: true });
  }

  const result = await sendCompleteRegistration({
    eventId: body.eventId,
    userId: caller.userId,
    email: caller.email,
    firstName: (typeof body.firstName === 'string' && body.firstName.trim()) || caller.firstName || undefined,
    lastName: (typeof body.lastName === 'string' && body.lastName.trim()) || caller.lastName || undefined,
    fbclid,
    leadId: leadId || undefined,
    eventSourceUrl: body.eventSourceUrl,
    clientIp: extractClientIp(req),
    userAgent: req.headers['user-agent'],
    fbp,
    fbc,
  });

  if (result.sent === true) {
    await markMetaConversionReceiptSent(supabase, {
      userId: caller.userId,
      eventName: 'CompleteRegistration',
      dedupeKey: 'once',
    });
  }
  return res.status(200).json({ ok: true, sent: result.sent === true });
}
