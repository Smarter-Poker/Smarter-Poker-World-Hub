/**
 * POST /api/meta/track-event
 *
 * Authenticated, allowlisted, database-idempotent server-side Meta Conversions API
 * endpoint for high-intent post-signup player activation milestones
 * (`PhoneVerified`, `FirstHandPlayed`, `FirstDrillCompleted`,
 * `FirstTriviaCompleted`, `StartTrial`).
 *
 * Rejects unauthenticated callers with HTTP 401 so bots cannot poison Meta Ads
 * bidding on Dataset 1146750628163022. No-ops cleanly with `{ ok: true, sent: false }`
 * until META_CAPI_TOKEN is set.
 */
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import {
  META_ACTIVATION_EVENTS,
  sendMetaActivationEvent,
} from '../../../src/lib/meta/conversionsApi.mjs';
import {
  claimMetaConversionReceipt,
  extractClientIp,
  getMetaServiceSupabase,
  lookupAndMatchLeadId,
  markMetaConversionReceiptSent,
  readMetaCookiesFromRequest,
  resolveAuthenticatedCapiCaller,
} from '../../../src/lib/meta/capiServer.mjs';

// Purchase events are emitted strictly server-side from verified Stripe webhook
// settlement (pages/api/store/webhooks/stripe.js) so client callers can never
// forge arbitrary revenue figures.
const CLIENT_ALLOWED_EVENTS = new Set([
  'PhoneVerified',
  'FirstHandPlayed',
  'FirstDrillCompleted',
  'FirstTriviaCompleted',
  'StartTrial',
]);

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
  const eventName = typeof body.eventName === 'string' ? body.eventName.trim() : '';
  if (!CLIENT_ALLOWED_EVENTS.has(eventName) || !META_ACTIVATION_EVENTS.has(eventName)) {
    return res.status(400).json({ ok: false, error: 'Unsupported activation event.' });
  }

  const { fbp, fbc, attr } = readMetaCookiesFromRequest(req);
  const supabase = getMetaServiceSupabase();
  const dedupeKey =
    eventName === 'StartTrial' && typeof body.dedupeKey === 'string' && body.dedupeKey.trim()
      ? body.dedupeKey.trim().slice(0, 120)
      : 'once';

  const fbclid =
    (typeof body.fbclid === 'string' && body.fbclid.trim()) ||
    (attr && attr.fbclid) ||
    undefined;
  let leadId = (typeof body.leadId === 'string' && body.leadId.trim()) || (attr && attr.leadId) || '';
  const bodyPhone = typeof body.phone === 'string' ? body.phone.trim() : '';
  if (supabase && (caller.email || bodyPhone || leadId)) {
    const matchedLeadId = await lookupAndMatchLeadId(supabase, {
      email: caller.email,
      phone: bodyPhone,
      leadId,
      userId: caller.userId,
    });
    if (matchedLeadId) leadId = matchedLeadId;
  }

  const resolvedEventId =
    (typeof body.eventId === 'string' && body.eventId.trim()) || `${eventName}_${caller.userId}`;
  const claim = await claimMetaConversionReceipt(supabase, {
    userId: caller.userId,
    eventName,
    dedupeKey,
    eventId: resolvedEventId,
    leadId: leadId || null,
  });
  if (claim.duplicate) {
    return res.status(200).json({ ok: true, sent: false, duplicate: true });
  }

  const effectiveEventId = claim.existingEventId || resolvedEventId;
  const result = await sendMetaActivationEvent({
    eventName,
    eventId: effectiveEventId,
    userId: caller.userId,
    email: caller.email,
    firstName: (typeof body.firstName === 'string' && body.firstName.trim()) || caller.firstName || undefined,
    lastName: (typeof body.lastName === 'string' && body.lastName.trim()) || caller.lastName || undefined,
    phone: typeof body.phone === 'string' && body.phone.trim() ? body.phone.trim() : undefined,
    city: typeof body.city === 'string' && body.city.trim() ? body.city.trim() : undefined,
    state: typeof body.state === 'string' && body.state.trim() ? body.state.trim() : undefined,
    country: typeof body.country === 'string' && body.country.trim() ? body.country.trim() : undefined,
    fbclid,
    fbclidTs: attr?.ts || undefined,
    leadId: leadId || undefined,
    eventSourceUrl: body.eventSourceUrl,
    customData: body.customData,
    clientIp: extractClientIp(req),
    userAgent: req.headers['user-agent'],
    fbp,
    fbc,
  });

  if (result.sent === true) {
    await markMetaConversionReceiptSent(supabase, {
      userId: caller.userId,
      eventName,
      dedupeKey,
    });
  }

  // Non-blocking ticket-queue & funnel status sync when an invited player plays their first hand.
  if (supabase && eventName === 'FirstHandPlayed') {
    try {
      const { data: qRows } = await supabase
        .from('club_invite_ticket_queue')
        .update({ first_hand_played: true, updated_at: new Date().toISOString() })
        .eq('user_id', caller.userId)
        .eq('first_hand_played', false)
        .select('invite_code, auth_method');
      if (Array.isArray(qRows) && qRows.length > 0) {
        for (const r of qRows) {
          if (r?.invite_code) {
            await supabase.from('club_invite_funnel_events').insert({
              invite_code: r.invite_code,
              step: 'first_hand',
              provider: r.auth_method || null,
            });
          }
        }
      }
    } catch { /* non-blocking first-hand sync */ }
  }

  return res.status(200).json({ ok: true, sent: result.sent === true });
}
