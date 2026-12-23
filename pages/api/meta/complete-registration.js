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
import { sendCompleteRegistration, sendMetaCrmConversion } from '../../../src/lib/meta/conversionsApi.mjs';
import {
  claimMetaConversionReceipt,
  enrichCapiUserData,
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
  const enriched = await enrichCapiUserData(req, supabase, caller, body);
  const result = await sendCompleteRegistration({
    eventId: effectiveEventId,
    userId: caller.userId,
    email: caller.email,
    firstName: enriched.firstName,
    lastName: enriched.lastName,
    city: enriched.city,
    state: enriched.state,
    country: enriched.country,
    phone: enriched.phone,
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

  // Parallel Meta Conversions API for CRM (`action_source: 'system_generated'`):
  // notifies Meta Leads Center / Conversion Leads that this Instant Form lead
  // completed Smarter.Poker signup (QualifiedLead). Idempotent per user via
  // existing `meta_conversion_receipts` PK `(user_id, 'CompleteRegistration', 'crm_qualified')`.
  if (supabase && leadId && /^[0-9]{6,32}$/.test(String(leadId).trim())) {
    try {
      const crmEventId = `crm_qual_${String(leadId).trim()}`;
      const crmClaim = await claimMetaConversionReceipt(supabase, {
        userId: caller.userId,
        eventName: 'CompleteRegistration',
        dedupeKey: 'crm_qualified',
        eventId: crmEventId,
        leadId: String(leadId).trim(),
      });
      if (!crmClaim.duplicate) {
        const crmRes = await sendMetaCrmConversion({
          stage: 'QualifiedLead',
          leadId: String(leadId).trim(),
          eventId: crmClaim.existingEventId || crmEventId,
          userId: caller.userId,
          email: caller.email,
          firstName: enriched.firstName,
          lastName: enriched.lastName,
          city: enriched.city,
          state: enriched.state,
          country: enriched.country,
          phone: enriched.phone,
        });
        if (crmRes?.sent === true) {
          await markMetaConversionReceiptSent(supabase, {
            userId: caller.userId,
            eventName: 'CompleteRegistration',
            dedupeKey: 'crm_qualified',
          });
        }
      }
    } catch { /* non-blocking CRM Conversion Leads feedback */ }
  }

  // Non-blocking fallback for email/OTP club-invited signups: if the player
  // signed up through a club invite link, ensure they are queued in
  // club_invite_ticket_queue (with accurate club_joined status) and CAPI KingsClubJoined fires.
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
          .select('username, phone_verified, phone')
          .eq('id', caller.userId)
          .maybeSingle(),
      ]);
      let inviteCode = attrRow?.code || caller.clubInviteCode || '';
      let resolvedClubId = attrRow?.club_id || undefined;
      let resolvedInviterId = attrRow?.inviter_id || undefined;
      let fullAuthUser = null;
      if (
        (!inviteCode || !attr?.utmSource || !attr?.utmCampaign)
        && typeof supabase.auth?.admin?.getUserById === 'function'
      ) {
        try {
          const { data: fullAuth } = await supabase.auth.admin.getUserById(caller.userId);
          fullAuthUser = fullAuth?.user || null;
          if (!inviteCode) {
            inviteCode = String(
              fullAuthUser?.user_metadata?.club_invite_code
              || fullAuthUser?.app_metadata?.signup_referral?.code
              || ''
            ).trim().toUpperCase();
          }
        } catch { /* best-effort metadata fallback */ }
      }
      const userMeta = fullAuthUser?.user_metadata && typeof fullAuthUser.user_metadata === 'object'
        ? fullAuthUser.user_metadata
        : {};
      const appMeta = fullAuthUser?.app_metadata && typeof fullAuthUser.app_metadata === 'object'
        ? fullAuthUser.app_metadata
        : {};
      const resolvedUtm = {
        utmSource: attr?.utmSource || userMeta.acquisition_utm_source || null,
        utmMedium: attr?.utmMedium || userMeta.acquisition_utm_medium || null,
        utmCampaign: attr?.utmCampaign || userMeta.acquisition_utm_campaign || null,
        utmContent: attr?.utmContent || userMeta.acquisition_utm_content || null,
        utmTerm: attr?.utmTerm || userMeta.acquisition_utm_term || null,
      };
      const hasResolvedUtm = Object.values(resolvedUtm).some(Boolean);
      const explicitOffer = (
        (typeof body.offer === 'string' && body.offer.trim())
        || (typeof userMeta.ad_offer_type === 'string' && userMeta.ad_offer_type.trim())
        || (typeof appMeta?.signup_referral?.adOffer === 'string' && appMeta.signup_referral.adOffer.trim())
        || null
      );
      if (inviteCode && (!resolvedClubId || !resolvedInviterId)) {
        try {
          const { data: linkRow } = await supabase
            .from('club_invite_links')
            .select('club_id, inviter_id')
            .eq('code', inviteCode)
            .maybeSingle();
          if (linkRow?.club_id) resolvedClubId = resolvedClubId || linkRow.club_id;
          if (linkRow?.inviter_id) resolvedInviterId = resolvedInviterId || linkRow.inviter_id;
        } catch { /* best-effort link lookup */ }
      }
      if (inviteCode) {
        const { KINGS_CLUB_UUID, recordClubInviteSignup } = await import(
          '../../../src/lib/acquisition/hostInviteTicketAlert.mjs'
        );
        await recordClubInviteSignup(supabase, {
          userId: caller.userId,
          email: caller.email,
          firstName: (typeof body.firstName === 'string' && body.firstName.trim()) || caller.firstName || '',
          lastName: (typeof body.lastName === 'string' && body.lastName.trim()) || caller.lastName || '',
          username: profRow?.username || '',
          inviteCode,
          clubId: resolvedClubId,
          inviterId: resolvedInviterId,
          authMethod: typeof body.authMethod === 'string' ? body.authMethod : 'email',
          utm: hasResolvedUtm ? resolvedUtm : null,
          deviceId: attrRow?.device_id || '',
          phoneVerified: profRow?.phone_verified === true,
        });
        try {
          const [
            { seedKingsClubAdOffer, attemptKingsClubAdOfferAutoPayout },
            { readDeviceIdFromRequest },
          ] = await Promise.all([
            import('../../../src/lib/acquisition/kingsClubAdOfferPayout.mjs'),
            import('../../../src/lib/acquisition/deviceIdCookie.mjs'),
          ]);
          const deviceId = readDeviceIdFromRequest(req) || attrRow?.device_id || null;
          const clientIp = extractClientIp(req);
          const seededOffer = await seedKingsClubAdOffer(supabase, {
            userId: caller.userId,
            inviteCode,
            offerType: explicitOffer,
            utmCampaign: resolvedUtm.utmCampaign || null,
            utmContent: resolvedUtm.utmContent || null,
            email: caller.email || '',
            clientIp,
          });
          if (seededOffer?.seeded && profRow?.phone_verified === true) {
            await attemptKingsClubAdOfferAutoPayout(supabase, {
              userId: caller.userId,
              explicitOffer: seededOffer.offerType,
              email: caller.email || '',
              deviceId,
              clientIp,
            });
          }
        } catch { /* non-blocking ad offer seed/payout */ }
        if (!resolvedClubId || String(resolvedClubId) === KINGS_CLUB_UUID) {
          try {
            const kcClaim = await claimMetaConversionReceipt(supabase, {
              userId: caller.userId,
              eventName: 'KingsClubJoined',
              dedupeKey: `kc_join_${caller.userId}_25450`,
              eventId: `kc_join_${caller.userId}_25450`,
              leadId: leadId || undefined,
            });
            if (kcClaim.claimed) {
              const { sendMetaActivationEvent } = await import('../../../src/lib/meta/conversionsApi.mjs');
              const kcPhone = (typeof body.phone === 'string' && body.phone.trim()) || profRow?.phone || undefined;
              const kcRes = await sendMetaActivationEvent({
                eventName: 'KingsClubJoined',
                eventId: `kc_join_${caller.userId}_25450`,
                userId: caller.userId,
                email: caller.email,
                phone: kcPhone,
                firstName: (typeof body.firstName === 'string' && body.firstName.trim()) || caller.firstName || undefined,
                lastName: (typeof body.lastName === 'string' && body.lastName.trim()) || caller.lastName || undefined,
                city: typeof body.city === 'string' && body.city.trim() ? body.city.trim() : undefined,
                state: typeof body.state === 'string' && body.state.trim() ? body.state.trim() : undefined,
                country: typeof body.country === 'string' && body.country.trim() ? body.country.trim() : undefined,
                fbclid,
                fbclidTs: attr?.ts || undefined,
                leadId: leadId || undefined,
                eventSourceUrl: body.eventSourceUrl || 'https://smarter.poker/auth/signup',
                clientIp: extractClientIp(req),
                userAgent: req.headers['user-agent'],
                fbp,
                fbc,
                customData: { club_number: '25450', invite_code: inviteCode, auth_method: typeof body.authMethod === 'string' ? body.authMethod : 'email' },
              });
              if (kcRes?.sent === true) {
                await markMetaConversionReceiptSent(supabase, {
                  userId: caller.userId,
                  eventName: 'KingsClubJoined',
                  dedupeKey: `kc_join_${caller.userId}_25450`,
                });
              }
            }
          } catch { /* non-blocking CAPI signal */ }
        }
      }
    } catch {
      /* ticket tracking never breaks CAPI response */
    }
  }
  return res.status(200).json({ ok: true, sent: result.sent === true });
}
