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

  const resolvedEventId =
    (typeof body.eventId === 'string' && body.eventId.trim()) || `reg_${caller.userId}`;
  const claim = await claimMetaConversionReceipt(supabase, {
    userId: caller.userId,
    eventName: 'CompleteRegistration',
    dedupeKey: 'once',
    eventId: resolvedEventId,
    leadId: leadId || null,
  });
  if (claim.duplicate) {
    return res.status(200).json({ ok: true, sent: false, duplicate: true });
  }

  const effectiveEventId = claim.existingEventId || resolvedEventId;
  const result = await sendCompleteRegistration({
    eventId: effectiveEventId,
    userId: caller.userId,
    email: caller.email,
    firstName: (typeof body.firstName === 'string' && body.firstName.trim()) || caller.firstName || undefined,
    lastName: (typeof body.lastName === 'string' && body.lastName.trim()) || caller.lastName || undefined,
    city: typeof body.city === 'string' && body.city.trim() ? body.city.trim() : undefined,
    state: typeof body.state === 'string' && body.state.trim() ? body.state.trim() : undefined,
    country: typeof body.country === 'string' && body.country.trim() ? body.country.trim() : undefined,
    phone: typeof body.phone === 'string' && body.phone.trim() ? body.phone.trim() : undefined,
    fbclid,
    fbclidTs: attr?.ts || undefined,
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

  // Non-blocking fallback for email/OTP club-invited signups: if the player
  // signed up through a club invite link, ensure they are queued in
  // club_invite_ticket_queue and the host receives an idempotent ticket alert.
  if (supabase && caller.userId) {
    try {
      const [{ data: attrRow }, { data: profRow }] = await Promise.all([
        supabase
          .from('club_invite_attributions')
          .select('code, club_id, inviter_id, device_id')
          .eq('user_id', caller.userId)
          .order('claimed_at', { ascending: false })
          .limit(1)
          .maybeSingle(),
        supabase
          .from('profiles')
          .select('username, phone_verified')
          .eq('id', caller.userId)
          .maybeSingle(),
      ]);
      if (attrRow?.code) {
        const { recordAndNotifyHostClubInviteSignup } = await import(
          '../../../src/lib/acquisition/hostInviteTicketAlert.mjs'
        );
        await recordAndNotifyHostClubInviteSignup(supabase, {
          userId: caller.userId,
          email: caller.email,
          firstName: (typeof body.firstName === 'string' && body.firstName.trim()) || caller.firstName || '',
          lastName: (typeof body.lastName === 'string' && body.lastName.trim()) || caller.lastName || '',
          username: profRow?.username || '',
          inviteCode: attrRow.code,
          clubId: attrRow.club_id || undefined,
          inviterId: attrRow.inviter_id || undefined,
          authMethod: typeof body.authMethod === 'string' ? body.authMethod : 'email',
          utm: attr || null,
          deviceId: attrRow.device_id || '',
          phoneVerified: profRow?.phone_verified === true,
        });
      }
    } catch {
      /* host ticket alert never breaks CAPI response */
    }
  }
  return res.status(200).json({ ok: true, sent: result.sent === true });
}
