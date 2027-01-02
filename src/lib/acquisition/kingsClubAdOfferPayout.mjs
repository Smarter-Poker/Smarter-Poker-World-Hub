/**
 * Server-Side Kings Club Ad Offer Seeding, Auto-Payout, Lifecycle Nudges & 30-Day Expiry Runner.
 *
 * Coordinates with Postgres `fn_claim_kings_club_ad_offer` and
 * `fn_expire_kings_club_ad_promo_tickets` (migrations 20261220180500 / 20261220213025 / 20261220224447):
 *   - Seeds the player's first-touch ad offer (`chips25` | `ticket35`) into
 *     `public.club_invite_promo_offers` (recovering offer_type from
 *     `meta_lead_ads_intake` and `club_invite_ad_offer_map` when Meta strips params).
 *   - Stamps claim IP hash + carrier type before calling `fn_claim_kings_club_ad_offer`
 *     so VoIP / IP-velocity / kill-switch / promo-wallet-floor rules run atomically.
 *   - Sends branded confirmation email (including next 35-chip KINGS CLUB tournament
 *     time & direct lobby deep-link for `ticket35`), and fires deduplicated server-side
 *     Meta CAPI `OfferAutoIssued` so Meta optimizes toward verified funded players.
 *   - Runs hourly sweep (riding `/api/cron/signup-welcome-back`, zero new crons):
 *       1. 30-day unused `ticket35` expiration & Midway Union promo wallet refund.
 *       2. Pending verified offer retry.
 *       3. 45-min verification nudge (SMS if phone verified & email missing; email if phone missing).
 *       4. Day 23 (7d left) & Day 28 (2d left) `ticket35` expiry reminders.
 *       5. 24h first-hand activation nudge for auto-paid players still at 0 hands played.
 *       6. Silent auto-payout stall canary alert (`fn_record_operational_alert`).
 */

import { sendTransactionalEmail } from '../email/transactionalEmail.mjs';
import { completeMarketingEmail, marketingFooter, optedOutOfEmail } from '../email/marketingFooter.mjs';
import { createPromoLimit } from '../promoCampaigns/promoLimit.mjs';
import { hashClaimIpAddress } from '../email/emailVerifyCode.mjs';
import { hashEmailForCrm, sendMetaActivationEvent } from '../meta/conversionsApi.mjs';
import { claimMetaConversionReceipt, markMetaConversionReceiptSent } from '../meta/capiReceipts.mjs';
import { isDecemberSignup } from '../decemberSignupChips.mjs';
import { hashPhoneForLeadMatch } from '../meta/leadPhoneMatch.mjs';
import {
  KINGS_CLUB_AD_OFFER_DAILY_CAP,
  describeKingsClubAdOffer,
  extractMetaAdIdFromParams,
  inferKingsClubAdOfferFromCampaign,
  isFacebookAcquisitionSource,
  normalizeKingsClubAdOffer,
} from './kingsClubAdOffers.mjs';

export const KINGS_CLUB_UUID = 'a41434bb-8d0c-400a-8f0d-e8b3d65afed4';

// 10-minute settlement grace window clears both normal async webhook latency
// and the 7-minute (:58-:05) 3-hour engine cutover maintenance break where
// signup chips are intentionally held in smarter_private.signup_chips_held_by_break.
export const PENDING_DUAL_VERIFIED_GRACE_MS = 10 * 60 * 1000;
const NON_STALL_HOLD_REASONS = new Set(['waiting_alias', 'waiting_club_join']);

export function isDualVerifiedOfferStalled({
  phoneVerified,
  emailVerified,
  offer,
  alreadyAwarded = false,
  alreadyDenied = false,
  platformFrozen = false,
  nowMs = Date.now(),
  graceMs = PENDING_DUAL_VERIFIED_GRACE_MS,
}) {
  if (platformFrozen) return false;
  if (phoneVerified !== true || emailVerified !== true) return false;
  if (!offer || offer.status !== 'pending') return false;
  if (alreadyAwarded || alreadyDenied) return false;
  if (offer.hold_reason && NON_STALL_HOLD_REASONS.has(String(offer.hold_reason))) return false;
  const refIso = offer.updated_at || offer.created_at;
  const refMs = refIso ? Date.parse(refIso) : NaN;
  if (Number.isFinite(refMs) && (nowMs - refMs) < graceMs) return false;
  return true;
}

export function buildStalledBreakdown(stalledOffers = [], nowMs = Date.now()) {
  const stalledBreakdown = {};
  let oldestStalledMinutes = null;
  for (const offer of stalledOffers || []) {
    const key = String(offer?.hold_reason || 'pending_unsettled').trim() || 'pending_unsettled';
    stalledBreakdown[key] = (stalledBreakdown[key] || 0) + 1;
    const refIso = offer?.updated_at || offer?.created_at;
    const refMs = refIso ? Date.parse(refIso) : NaN;
    if (Number.isFinite(refMs)) {
      const mins = Math.max(0, Math.floor((nowMs - refMs) / 60000));
      if (oldestStalledMinutes === null || mins > oldestStalledMinutes) {
        oldestStalledMinutes = mins;
      }
    }
  }
  return { stalledBreakdown, oldestStalledMinutes };
}

export function shouldSkipRedundantAdOfferRpc({ offerType, alreadySettledBySignupBonus = false } = {}) {
  return normalizeKingsClubAdOffer(offerType) === 'chips25' && alreadySettledBySignupBonus === true;
}
export const MIDWAY_UNION_UUID = 'fade0000-0000-0000-0000-000000000001';
export const OWNER_USER_ID = '47965354-0e56-43ef-931c-ddaab82af765';
export const MIDWAY_PROMO_WALLET_WARN_THRESHOLD = 10000;

/**
 * Signed up with Facebook, inside the free chips offer, and never shared an email
 * (Dan, 2026-12-31). Such an account had no reserved offer, so the verify page
 * finished after the phone and never asked for the email the chips wait on.
 */
export function isFacebookSignupWithoutEmail(user) {
  return user?.app_metadata?.provider === 'facebook' && !user.email_confirmed_at && isDecemberSignup(user.created_at);
}

export function chips25OfferLabel(offerSource = null) {
  return offerSource === 'facebook_welcome_default'
    ? '25 Free Welcome Promo Chips'
    : '25 Free Bankroll Builder Chips';
}

/**
 * Keep `profiles.email_verified` in sync with `auth.users.email_confirmed_at`
 * so Google OAuth and Supabase-confirmed email users never stall in
 * `waiting_email_verification` inside `fn_claim_kings_club_ad_offer`.
 */
export async function syncEmailVerifiedFromAuth(supabase, userId, { profileEmailVerified = null } = {}) {
  if (profileEmailVerified === true) return true;
  if (!supabase || !userId || typeof supabase.auth?.admin?.getUserById !== 'function') {
    return profileEmailVerified === true;
  }
  try {
    const { data: authRes } = await supabase.auth.admin.getUserById(userId);
    const confirmed = Boolean(authRes?.user?.email_confirmed_at);
    if (!confirmed) return false;
    if (typeof supabase.from === 'function') {
      await supabase
        .from('profiles')
        .update({ email_verified: true, updated_at: new Date().toISOString() })
        .eq('id', userId)
        .neq('email_verified', true);
    }
    return true;
  } catch {
    return profileEmailVerified === true;
  }
}

function escapeHtml(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function cleanShort(value, max = 120) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function formatCentralDateTime(isoString) {
  if (!isoString) return '';
  try {
    const dt = new Date(isoString);
    if (Number.isNaN(dt.getTime())) return '';
    return dt.toLocaleString('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      timeZone: 'America/Chicago',
      timeZoneName: 'short',
    });
  } catch {
    return '';
  }
}

/**
 * Look up the next upcoming or registering 35-chip tournament in KINGS CLUB
 * (or Midway Union) so ticket winners get an exact time and direct deep-link.
 * Fail-open: returns null if none scheduled or if the table is unavailable.
 */
export async function lookupNextKingsClub35Tournament(supabase, { nowMs = Date.now() } = {}) {
  if (!supabase || typeof supabase.from !== 'function') return null;
  try {
    const cutoffIso = new Date(nowMs - 30 * 60 * 1000).toISOString();
    const { data, error } = await supabase
      .from('tournaments')
      .select('id, name, club_id, union_id, status, start_time, buy_in_amount, guaranteed_prize')
      .in('status', ['scheduled', 'registering', 'announced', 'ANNOUNCED', 'REGISTERING', 'SCHEDULED'])
      .gte('start_time', cutoffIso)
      .order('start_time', { ascending: true })
      .limit(40);
    if (error || !Array.isArray(data) || data.length === 0) return null;

    const match = data.find((t) => {
      const buyIn = Number(t?.buy_in_amount || 0);
      const belongs = t?.club_id === KINGS_CLUB_UUID || t?.union_id === MIDWAY_UNION_UUID;
      return belongs && buyIn >= 30 && buyIn <= 35;
    }) || data.find((t) => t?.club_id === KINGS_CLUB_UUID && Number(t?.buy_in_amount || 0) > 0);

    if (!match?.id) return null;
    const startLabel = formatCentralDateTime(match.start_time);
    return {
      id: match.id,
      name: cleanShort(match.name, 90) || '35-Chip KINGS CLUB Tournament',
      buyIn: Number(match.buy_in_amount || 35),
      guaranteedPrize: Number(match.guaranteed_prize || 0),
      startTime: match.start_time || null,
      startLabel,
      url: `https://smarter.poker/hub/club-arena/tournaments/${encodeURIComponent(match.id)}`,
      path: `/hub/club-arena/tournaments/${encodeURIComponent(match.id)}`,
    };
  } catch {
    return null;
  }
}

async function lookupOfferInAdMap(supabase, candidates = []) {
  const keys = [...new Set(candidates.map((v) => cleanShort(v, 120)).filter(Boolean))];
  if (!supabase || typeof supabase.from !== 'function' || keys.length === 0) return null;
  try {
    const { data } = await supabase
      .from('club_invite_ad_offer_map')
      .select('ad_or_campaign_id, offer_type, label')
      .in('ad_or_campaign_id', keys.slice(0, 10))
      .limit(5);
    const hit = Array.isArray(data) && data.length > 0 ? data[0] : null;
    const normalized = normalizeKingsClubAdOffer(hit?.offer_type);
    if (!normalized) return null;
    return {
      offerType: normalized,
      adId: hit.ad_or_campaign_id,
      label: hit.label || null,
    };
  } catch {
    return null;
  }
}

/**
 * Look up a player's bound Kings Club ad offer across all authoritative sources
 * in strict priority order:
 *   1. Existing `club_invite_promo_offers` row (first offer wins)
 *   2. Explicit offer parameter / signed `app_metadata.signup_referral.adOffer`
 *   3. `user_metadata.club_invite_offer`
 *   4. `club_invite_ticket_queue.offer_type`
 *   5. Matched `meta_lead_ads_intake` row (by matched_user_id, phone_sha256, or email_sha256)
 *   6. Numeric `ad_id` / `utm_campaign` / `utm_content` lookup in `club_invite_ad_offer_map`
 */
export async function resolveUserKingsClubAdOffer(
  supabase,
  { userId, explicitOffer = null, explicitAdId = null, email = '', phone = '', utmCampaign = '', utmContent = '' } = {},
) {
  if (!supabase || !userId) return null;

  try {
    const { data: existing } = await supabase
      .from('club_invite_promo_offers')
      .select('offer_type, invite_code, ad_id, form_id, utm_campaign, offer_source, status, ticket_id, expires_at')
      .eq('user_id', userId)
      .maybeSingle();
    if (existing?.offer_type) {
      return {
        offerType: normalizeKingsClubAdOffer(existing.offer_type),
        inviteCode: existing.invite_code || 'ZG9YGMZ',
        adId: existing.ad_id || null,
        formId: existing.form_id || null,
        utmCampaign: existing.utm_campaign || null,
        offerSource: existing.offer_source || 'existing_row',
        status: existing.status || 'pending',
        ticketId: existing.ticket_id || null,
        expiresAt: existing.expires_at || null,
      };
    }
  } catch { /* non-blocking lookup */ }

  let offerType = normalizeKingsClubAdOffer(explicitOffer);
  let inviteCode = 'ZG9YGMZ';
  let adId = extractMetaAdIdFromParams({ adId: explicitAdId, utmContent }) || cleanShort(explicitAdId, 64) || null;
  let formId = null;
  let resolvedCampaign = cleanShort(utmCampaign, 120) || null;
  let resolvedContent = cleanShort(utmContent, 120) || null;
  let resolvedSource = null;
  let resolvedFbclid = null;
  let matchedMetaLead = false;
  let facebookWithoutEmail = false;
  let offerSource = offerType ? 'explicit_param' : null;
  let resolvedEmail = cleanShort(email, 254);

  if ((!offerType || !adId || !resolvedCampaign) && typeof supabase.auth?.admin?.getUserById === 'function') {
    try {
      const { data: authRes } = await supabase.auth.admin.getUserById(userId);
      const u = authRes?.user;
      if (u) {
        facebookWithoutEmail = isFacebookSignupWithoutEmail(u);
        if (!resolvedEmail && typeof u.email === 'string') resolvedEmail = u.email.trim();
        const appRef = u.app_metadata?.signup_referral;
        resolvedCampaign = cleanShort(resolvedCampaign || u.user_metadata?.acquisition_utm_campaign, 120) || null;
        resolvedContent = cleanShort(resolvedContent || u.user_metadata?.acquisition_utm_content, 120) || null;
        adId = cleanShort(
          adId
            || appRef?.adId
            || u.user_metadata?.club_invite_ad_id
            || extractMetaAdIdFromParams({ utmContent: resolvedContent }),
          64,
        ) || null;
        formId = cleanShort(formId || appRef?.formId || u.user_metadata?.club_invite_form_id, 64) || null;
        resolvedSource = cleanShort(u.user_metadata?.acquisition_utm_source || u.user_metadata?.utm_source, 64) || resolvedSource;
        resolvedFbclid = cleanShort(u.user_metadata?.acquisition_fbclid || u.user_metadata?.fbclid, 120) || resolvedFbclid;
        if (!offerType) {
          const metaOffer = normalizeKingsClubAdOffer(appRef?.adOffer || u.user_metadata?.club_invite_offer);
          if (metaOffer) {
            offerType = metaOffer;
            offerSource = appRef?.adOffer ? 'signed_referral' : 'user_metadata';
            inviteCode = cleanShort(appRef?.code || u.user_metadata?.club_invite_code || 'ZG9YGMZ', 24).toUpperCase() || 'ZG9YGMZ';
          }
        }
        if (!offerType) {
          const inferredMeta = inferKingsClubAdOfferFromCampaign({
            utmCampaign: resolvedCampaign,
            utmContent: resolvedContent,
          });
          if (inferredMeta) {
            offerType = inferredMeta;
            offerSource = 'utm_campaign';
          }
        }
      }
    } catch { /* non-blocking auth read */ }
  }

  if (!adId && resolvedContent) {
    adId = extractMetaAdIdFromParams({ utmContent: resolvedContent }) || null;
  }

  if (!offerType) {
    try {
      const { data: qRow } = await supabase
        .from('club_invite_ticket_queue')
        .select('offer_type, invite_code, utm_source, utm_campaign, utm_content')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (qRow?.utm_source && !resolvedSource) resolvedSource = cleanShort(qRow.utm_source, 64) || null;
      if (qRow?.utm_campaign && !resolvedCampaign) resolvedCampaign = cleanShort(qRow.utm_campaign, 120) || null;
      if (qRow?.utm_content && !resolvedContent) resolvedContent = cleanShort(qRow.utm_content, 120) || null;
      const qOffer = normalizeKingsClubAdOffer(qRow?.offer_type)
        || inferKingsClubAdOfferFromCampaign({ utmCampaign: qRow?.utm_campaign, utmContent: qRow?.utm_content });
      if (qOffer) {
        offerType = qOffer;
        inviteCode = cleanShort(qRow?.invite_code || inviteCode, 24).toUpperCase() || 'ZG9YGMZ';
        offerSource = 'ticket_queue';
      }
    } catch { /* non-blocking queue read */ }
  }

  if (!offerType) {
    try {
      const emailSha = resolvedEmail ? hashEmailForCrm(resolvedEmail) : '';
      const phoneSha = phone ? hashPhoneForLeadMatch(phone) : '';
      let leadRow = null;

      const { data: byUser } = await supabase
        .from('meta_lead_ads_intake')
        .select('offer_type, ad_name, ad_id, form_id')
        .eq('matched_user_id', userId)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (byUser) leadRow = byUser;

      if (!leadRow && phoneSha) {
        const { data: byPhone } = await supabase
          .from('meta_lead_ads_intake')
          .select('leadgen_id, matched_user_id, offer_type, ad_name, ad_id, form_id')
          .eq('phone_sha256', phoneSha)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle();
        if (byPhone) leadRow = byPhone;
      }

      if (!leadRow && emailSha) {
        const { data: byEmail } = await supabase
          .from('meta_lead_ads_intake')
          .select('leadgen_id, matched_user_id, offer_type, ad_name, ad_id, form_id')
          .eq('email_sha256', emailSha)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle();
        if (byEmail) leadRow = byEmail;
      }

      if (leadRow) {
        matchedMetaLead = true;
        // Cross-email / phone match: durably link matched_user_id so attribution and
        // owner alert deduplication recognize this user as a Facebook lead everywhere.
        if (leadRow.leadgen_id && !leadRow.matched_user_id) {
          try {
            await supabase
              .from('meta_lead_ads_intake')
              .update({ matched_user_id: userId, matched_at: new Date().toISOString() })
              .eq('leadgen_id', leadRow.leadgen_id)
              .is('matched_user_id', null);
          } catch { /* non-blocking attribution link */ }
        }
        adId = cleanShort(leadRow.ad_id, 64) || adId;
        formId = cleanShort(leadRow.form_id, 64) || formId;
        const inferredLead = normalizeKingsClubAdOffer(leadRow.offer_type)
          || inferKingsClubAdOfferFromCampaign({ adName: leadRow.ad_name });
        if (inferredLead) {
          offerType = inferredLead;
          offerSource = 'meta_lead_intake';
        }
      }
    } catch { /* non-blocking lead intake fallback */ }
  }

  if (!offerType) {
    const fallbackUtm = inferKingsClubAdOfferFromCampaign({ utmCampaign: resolvedCampaign, utmContent: resolvedContent });
    if (fallbackUtm) {
      offerType = fallbackUtm;
      offerSource = 'utm_fallback';
    }
  }

  if (!offerType) {
    const mapHit = await lookupOfferInAdMap(supabase, [adId, formId, resolvedCampaign, resolvedContent]);
    if (mapHit?.offerType) {
      offerType = mapHit.offerType;
      adId = adId || mapHit.adId;
      offerSource = 'ad_offer_map';
    }
  }

  // Every Facebook / Meta signup that did not explicitly match ticket35 defaults
  // to 25 Free Promo Chips (Welcome Promo / Bankroll Builder, Dan 2026-12-21).
  if (
    !offerType
    && (
      matchedMetaLead
      || Boolean(adId)
      || Boolean(formId)
      || facebookWithoutEmail
      || isFacebookAcquisitionSource({ utmSource: resolvedSource, fbclid: resolvedFbclid })
    )
  ) {
    offerType = 'chips25';
    offerSource = 'facebook_welcome_default';
  }

  if (!offerType) return null;

  return {
    offerType,
    inviteCode,
    adId,
    formId,
    utmCampaign: resolvedCampaign,
    offerSource: offerSource || 'inferred',
    status: 'pending',
    ticketId: null,
    expiresAt: null,
  };
}

/**
 * Idempotently record a user's first-touch Kings Club ad offer in
 * `public.club_invite_promo_offers` and stamp `club_invite_ticket_queue.offer_type`.
 * Never disburses money; safe to call at signup completion before verification.
 */
export async function seedKingsClubAdOffer(
  supabase,
  {
    userId,
    offerType = null,
    inviteCode = 'ZG9YGMZ',
    adId = null,
    formId = null,
    utmCampaign = null,
    utmContent = null,
    offerSource = null,
    email = '',
    phone = '',
    clientIp = '',
    carrierType = null,
  } = {},
) {
  if (!supabase || !userId) return { seeded: false, offerType: null };

  const resolved = await resolveUserKingsClubAdOffer(supabase, {
    userId,
    explicitOffer: offerType,
    explicitAdId: adId,
    email,
    phone,
    utmCampaign,
    utmContent,
  });

  if (!resolved?.offerType) return { seeded: false, offerType: null };

  const canonical = describeKingsClubAdOffer(resolved.offerType);
  if (!canonical) return { seeded: false, offerType: null };

  const cleanCode = cleanShort(inviteCode || resolved.inviteCode || 'ZG9YGMZ', 24).toUpperCase() || 'ZG9YGMZ';
  const ipHash = clientIp ? hashClaimIpAddress(clientIp) : '';
  const cleanCarrier = cleanShort(carrierType, 40).toLowerCase() || null;

  try {
    await supabase.from('club_invite_promo_offers').upsert(
      {
        user_id: userId,
        club_id: KINGS_CLUB_UUID,
        union_id: MIDWAY_UNION_UUID,
        invite_code: cleanCode,
        offer_type: canonical.key,
        amount: canonical.amount,
        status: 'pending',
        ad_id: cleanShort(adId || resolved.adId || extractMetaAdIdFromParams({ utmContent }), 64) || null,
        form_id: cleanShort(formId || resolved.formId, 64) || null,
        utm_campaign: cleanShort(utmCampaign || resolved.utmCampaign, 120) || null,
        offer_source: cleanShort(offerSource || resolved.offerSource, 64) || null,
        ...(ipHash ? { claim_ip_sha256: ipHash } : {}),
        ...(cleanCarrier ? { carrier_type: cleanCarrier } : {}),
      },
      { onConflict: 'user_id', ignoreDuplicates: true },
    );
  } catch { /* non-blocking seed */ }

  if (ipHash || cleanCarrier) {
    try {
      const patch = { updated_at: new Date().toISOString() };
      if (ipHash) patch.claim_ip_sha256 = ipHash;
      if (cleanCarrier) patch.carrier_type = cleanCarrier;
      await supabase
        .from('club_invite_promo_offers')
        .update(patch)
        .eq('user_id', userId)
        .in('status', ['pending', 'manual_review']);
    } catch { /* non-blocking telemetry stamp */ }
  }

  try {
    await supabase
      .from('club_invite_ticket_queue')
      .update({
        offer_type: canonical.key,
        updated_at: new Date().toISOString(),
      })
      .eq('user_id', userId)
      .is('offer_type', null);
  } catch { /* non-blocking queue stamp */ }

  return { seeded: true, offerType: canonical.key, amount: canonical.amount, offer: canonical };
}

export function buildAutoPayoutConfirmationEmail({
  offerType,
  offerSource = null,
  username = '',
  expiresAt = null,
  nextTournament35 = null,
}) {
  const offer = describeKingsClubAdOffer(offerType);
  if (!offer) return null;
  const alias = cleanShort(username, 40) || 'Player';
  const playUrl = offer.key === 'ticket35'
    ? (nextTournament35?.url || `https://smarter.poker/hub/club-arena/clubs/${KINGS_CLUB_UUID}/cashier?tab=tickets`)
    : 'https://smarter.poker/hub/club-arena/?welcome=chips';

  if (offer.key === 'chips25') {
    const chipsLabel = chips25OfferLabel(offerSource);
    const subject = `Your ${chipsLabel} Are In KINGS CLUB!`;
    const text = [
      `Hey ${alias},`,
      '',
      `Both your phone and email are verified, and your ${chipsLabel} have been automatically added to your KINGS CLUB wallet!`,
      '',
      `Open KINGS CLUB and start playing: ${playUrl}`,
      '',
      'Good luck at the tables,',
      'Dan (KingFish) & The Smarter.Poker Team',
    ].join('\n');
    const html = `<!DOCTYPE html><html><body style="margin:0;padding:24px;background:#0b0f17;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;color:#e8eef7;">
<div style="max-width:520px;margin:0 auto;background:#121a26;border:1px solid #223047;border-radius:12px;padding:28px;">
<h1 style="margin:0 0 12px;font-size:22px;color:#ffffff;">25 Free Chips Added To KINGS CLUB</h1>
<p style="margin:0 0 14px;font-size:15px;line-height:1.5;">Hey ${escapeHtml(alias)}, both your phone and email are verified and your <strong>${escapeHtml(chipsLabel)}</strong> are ready in your KINGS CLUB wallet.</p>
<p style="margin:0 0 20px;"><a href="${playUrl}" style="display:inline-block;background:#38bdf8;color:#082f49;text-decoration:none;font-weight:700;padding:12px 22px;border-radius:8px;">Open KINGS CLUB Tables</a></p>
<p style="margin:0;font-size:12px;color:#8fa3bf;">Good luck at the tables - Dan (KingFish) &amp; Smarter.Poker</p>
</div></body></html>`;
    return { subject, text, html };
  }

  const expiryText = expiresAt
    ? new Date(expiresAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'America/Chicago' })
    : '30 days from today';
  const nextEventLine = nextTournament35?.name
    ? `Next 35-chip tournament: ${nextTournament35.name}${nextTournament35.startLabel ? ` (${nextTournament35.startLabel})` : ''}.`
    : '';
  const ctaText = nextTournament35?.name ? 'Register For The Next 35 Tournament' : 'View My 35 Ticket In Cashier';

  const subject = 'Your 35 Free KINGS CLUB Tournament Ticket Is Ready!';
  const text = [
    `Hey ${alias},`,
    '',
    'Both your phone and email are verified, and your 35 Free Tournament Ticket has been automatically added to your KINGS CLUB Cashier under Tickets!',
    '',
    'How to use your ticket in 2 steps:',
    '1. Tap Redeem in KINGS CLUB Cashier -> Tickets.',
    '2. Register for any 35-chip KINGS CLUB tournament (such as tonight\'s Nightly 35K).',
    '',
    ...(nextEventLine ? [nextEventLine, ''] : []),
    `Use it before ${expiryText} (valid for 30 days).`,
    '',
    `${ctaText}: ${playUrl}`,
    '',
    'Good luck at the tables,',
    'Dan (KingFish) & The Smarter.Poker Team',
  ].join('\n');
  const html = `<!DOCTYPE html><html><body style="margin:0;padding:24px;background:#0b0f17;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;color:#e8eef7;">
<div style="max-width:520px;margin:0 auto;background:#121a26;border:1px solid #223047;border-radius:12px;padding:28px;">
<h1 style="margin:0 0 12px;font-size:22px;color:#ffffff;">35 Tournament Ticket Added To KINGS CLUB</h1>
<p style="margin:0 0 14px;font-size:15px;line-height:1.5;">Hey ${escapeHtml(alias)}, both your phone and email are verified and your <strong>35 Free Tournament Ticket</strong> is waiting in your KINGS CLUB Cashier under Tickets.</p>
<ol style="margin:0 0 14px;padding-left:20px;font-size:14px;line-height:1.6;color:#cbd5e1;"><li>Tap <strong>Redeem</strong> in KINGS CLUB Cashier &rarr; Tickets.</li><li>Register for any 35-chip tournament (including tonight&apos;s Nightly 35K).</li></ol>
${nextEventLine ? `<p style="margin:0 0 14px;padding:10px 12px;background:#0b1322;border:1px solid #38bdf8;border-radius:8px;font-size:14px;color:#dff4ff;"><strong>${escapeHtml(nextEventLine)}</strong></p>` : ''}
<p style="margin:0 0 16px;font-size:14px;line-height:1.5;color:#cbd5e1;">Use it before <strong>${escapeHtml(expiryText)}</strong> (valid 30 days).</p>
<p style="margin:0 0 20px;"><a href="${escapeHtml(playUrl)}" style="display:inline-block;background:#38bdf8;color:#06121f;text-decoration:none;font-weight:700;padding:12px 22px;border-radius:8px;">${escapeHtml(ctaText)}</a></p>
<p style="margin:0;font-size:12px;color:#8fa3bf;">Good luck at the tables - Dan (KingFish) &amp; Smarter.Poker</p>
</div></body></html>`;
  return { subject, text, html };
}

/**
 * Concise, personal host welcome SMS sent right when a player's Kings Club
 * ad offer (25 Free Chips or 35 Free Tournament Ticket) auto-issues.
 */
export function buildAutoPayoutWelcomeSms({
  offerType,
  offerSource = null,
  username = '',
  nextTournament35 = null,
}) {
  const offer = describeKingsClubAdOffer(offerType);
  if (!offer) return '';
  const alias = cleanShort(username, 40) || 'Player';
  if (offer.key === 'ticket35') {
    const tourneyUrl = nextTournament35?.url || `https://smarter.poker/hub/club-arena/clubs/${KINGS_CLUB_UUID}/cashier?tab=tickets`;
    return `Hey ${alias}, it is Dan from KINGS CLUB on Smarter.Poker! Your 35 Free Nightly 35K Tournament Ticket is live in your account. Enter here: ${tourneyUrl} Reply STOP to opt out.`;
  }
  const chipsLabel = chips25OfferLabel(offerSource);
  return `Hey ${alias}, it is Dan from KINGS CLUB on Smarter.Poker! Your ${chipsLabel} are live in your wallet. Pick a table and jump in: https://smarter.poker/hub/club-arena/?welcome=chips Reply STOP to opt out.`;
}

/**
 * Attempt atomic auto-payout of a player's bound Kings Club ad offer
 * (`chips25` or `ticket35`) from the Midway Union promo wallet.
 *
 * Safe to call repeatedly from verify-otp, email/verify, email/verify-code,
 * signup-details, complete-registration, admin override, or cron.
 */
export async function attemptKingsClubAdOfferAutoPayout(
  supabase,
  {
    userId,
    explicitOffer = null,
    email = '',
    phone = '',
    deviceId = null,
    clientIp = '',
    carrierType = null,
    adminOverride = false,
    alreadySettledBySignupBonus = false,
    settledReceipt = null,
    sendEmail = sendTransactionalEmail,
    sendSms = null,
    sendCapi = sendMetaActivationEvent,
    notifyPlayer = null,
  } = {},
) {
  if (!supabase || !userId || typeof supabase.rpc !== 'function') {
    return { attempted: false, status: 'unavailable' };
  }

  const resolved = await resolveUserKingsClubAdOffer(supabase, {
    userId,
    explicitOffer,
    email,
    phone,
  });

  if (!resolved?.offerType) {
    return { attempted: false, status: 'no_offer' };
  }

  // Stamp claim IP hash & carrier type before RPC so velocity & VoIP guards run atomically.
  // If carrierType was not passed by the caller (e.g. email verify / join / cron),
  // compute a zero-cost libphonenumber-js line-type fallback from the player's phone.
  const ipHash = clientIp ? hashClaimIpAddress(clientIp) : '';
  let cleanCarrier = cleanShort(carrierType, 40).toLowerCase() || null;
  if (!cleanCarrier) {
    try {
      let phoneForType = cleanShort(phone, 32);
      if (!phoneForType && typeof supabase.from === 'function') {
        const { data: pRow } = await supabase
          .from('profiles')
          .select('phone')
          .eq('id', userId)
          .maybeSingle();
        if (typeof pRow?.phone === 'string') phoneForType = pRow.phone.trim();
      }
      if (phoneForType) {
        const smsGuard = await import('../smsSendGuard.mjs').catch(() => null);
        const detected = typeof smsGuard?.checkSmsDestination === 'function'
          ? smsGuard.checkSmsDestination(phoneForType)?.type
          : null;
        if (detected) cleanCarrier = cleanShort(detected, 40).toLowerCase() || null;
      }
    } catch { /* non-blocking zero-cost carrier fallback */ }
  }
  if (ipHash || cleanCarrier) {
    try {
      await seedKingsClubAdOffer(supabase, {
        userId,
        offerType: resolved.offerType,
        inviteCode: resolved.inviteCode || 'ZG9YGMZ',
        adId: resolved.adId || null,
        formId: resolved.formId || null,
        utmCampaign: resolved.utmCampaign || null,
        offerSource: resolved.offerSource || null,
        email,
        phone,
        clientIp,
        carrierType: cleanCarrier,
      });
    } catch { /* non-blocking pre-stamp */ }
  }

  // Sync profiles.email_verified from auth.users.email_confirmed_at before RPC so
  // Google OAuth & Supabase-confirmed email signups never stall on waiting_email_verification.
  await syncEmailVerifiedFromAuth(supabase, userId);

  let data = null;
  let error = null;
  if (shouldSkipRedundantAdOfferRpc({ offerType: resolved.offerType, alreadySettledBySignupBonus })) {
    // The profiles.phone_verified trigger already awarded chips25 via fn_ca_signup_bonus
    // and the atomic trigger synced club_invite_promo_offers + club_invite_ticket_queue.
    // Skip the redundant fn_claim_kings_club_ad_offer RPC while keeping welcome SMS/email/CAPI/DM.
    data = {
      success: true,
      replayed: false,
      status: 'auto_issued',
      offer_type: 'chips25',
      amount: Number(settledReceipt?.amount || 25),
      transaction_id: settledReceipt?.transactionId || null,
      skipped_redundant_rpc: true,
    };
  } else {
    const rpcRes = await supabase.rpc('fn_claim_kings_club_ad_offer', {
      p_user_id: userId,
      p_offer_type: resolved.offerType,
      p_invite_code: resolved.inviteCode || 'ZG9YGMZ',
      p_ad_id: resolved.adId || null,
      p_form_id: resolved.formId || null,
      p_utm_campaign: resolved.utmCampaign || null,
      p_offer_source: resolved.offerSource || null,
      p_device_id: deviceId || null,
      p_admin_override: adminOverride === true,
    });
    data = rpcRes?.data ?? null;
    error = rpcRes?.error ?? null;
  }

  if (error) {
    return { attempted: true, success: false, status: 'rpc_error', error: error.message, offerType: resolved.offerType };
  }

  const status = data?.status || 'unknown';
  const offerType = normalizeKingsClubAdOffer(data?.offer_type) || resolved.offerType;
  let nextTournament35 = null;
  if (offerType === 'ticket35' && (status === 'auto_issued' || status === 'already_issued')) {
    nextTournament35 = await lookupNextKingsClub35Tournament(supabase);
  }
  const playUrl = offerType === 'ticket35'
    ? (nextTournament35?.path || `/hub/club-arena/clubs/${KINGS_CLUB_UUID}/cashier?tab=tickets&welcome=ticket`)
    : '/hub/club-arena/?welcome=chips';

  // Player confirmation & Meta CAPI are separate. The host's original card reads the persisted status.
  if (data?.success === true && status === 'auto_issued' && data?.replayed !== true) {
    let playerEmail = cleanShort(email, 254);
    let playerPhone = cleanShort(phone, 32);
    let username = '';
    try {
      const [{ data: prof }, authLookup] = await Promise.all([
        supabase.from('profiles').select('username, phone').eq('id', userId).maybeSingle(),
        playerEmail || typeof supabase.auth?.admin?.getUserById !== 'function'
          ? Promise.resolve({ data: null })
          : supabase.auth.admin.getUserById(userId).catch(() => ({ data: null })),
      ]);
      username = prof?.username || '';
      if (!playerPhone && typeof prof?.phone === 'string') playerPhone = prof.phone.trim();
      if (!playerEmail && authLookup?.data?.user?.email) {
        playerEmail = authLookup.data.user.email.trim();
      }
    } catch { /* non-blocking lookup */ }

    if (playerPhone && sendSms !== false) {
      try {
        const dispatchSms = typeof sendSms === 'function'
          ? sendSms
          : await import('../dailyDigest/delivery.mjs')
            // From a page rather than the hourly job: the same gate, asked here.
            .then((m) => (typeof m?.sendSms === 'function' ? createPromoLimit(supabase, { sendSms: m.sendSms }).sendSms : null))
            .catch(() => null);
        if (typeof dispatchSms === 'function') {
          const smsBody = buildAutoPayoutWelcomeSms({
            offerType,
            offerSource: resolved.offerSource || null,
            username,
            nextTournament35,
          });
          if (smsBody) {
            await dispatchSms(smsBody, {
              to: playerPhone,
              sb: supabase,
              userId,
              messageKey: `kc-ad-offer-welcome-sms:${userId}:${offerType}`,
            });
          }
        }
      } catch { /* non-blocking personal host welcome SMS */ }
    }

    if (playerEmail && typeof sendEmail === 'function') {
      try {
        const msg = buildAutoPayoutConfirmationEmail({
          offerType,
          offerSource: resolved.offerSource || null,
          username,
          expiresAt: data?.expires_at || null,
          nextTournament35,
        });
        if (msg) {
          const mail = completeMarketingEmail({ html: msg.html, text: msg.text }, userId);
          await sendEmail({
            to: playerEmail,
            subject: msg.subject,
            html: mail.html,
            text: mail.text,
            headers: mail.headers,
            idempotencyKey: `kc-ad-offer-paid:${userId}:${offerType}`,
          });
        }
      } catch { /* non-blocking confirmation email */ }
    }

    if (typeof sendCapi === 'function') {
      try {
        let offerLeadId = '';
        if (typeof supabase?.from === 'function') {
          try {
            const { data: leadRow } = await supabase
              .from('meta_lead_ads_intake')
              .select('leadgen_id')
              .eq('matched_user_id', userId)
              .order('created_at', { ascending: false })
              .limit(1)
              .maybeSingle();
            if (leadRow?.leadgen_id) offerLeadId = String(leadRow.leadgen_id).trim();
          } catch { /* non-blocking lead_id lookup */ }
        }
        const canonicalEventId = `kc_offer_paid_${userId}_${offerType}`;
        const dedupeKey = `offer_auto_issued:${offerType}`;
        const receiptClaim = await claimMetaConversionReceipt(supabase, {
          userId,
          eventName: 'OfferAutoIssued',
          dedupeKey,
          eventId: canonicalEventId,
          leadId: offerLeadId || null,
        });
        if (!receiptClaim.duplicate) {
          const capiRes = await sendCapi({
            eventName: 'OfferAutoIssued',
            eventId: receiptClaim.existingEventId || canonicalEventId,
            userId,
            email: playerEmail,
            phone: playerPhone,
            leadId: offerLeadId || undefined,
            clientIp: cleanShort(clientIp, 64) || undefined,
            eventSourceUrl: 'https://smarter.poker/hub/club-arena/',
            customData: {
              offer_type: offerType,
              amount: Number(data?.amount || (offerType === 'ticket35' ? 35 : 25)),
              club_id: KINGS_CLUB_UUID,
              invite_code: resolved.inviteCode || 'ZG9YGMZ',
            },
          });
          if (capiRes?.sent === true) {
            await markMetaConversionReceiptSent(supabase, {
              userId,
              eventName: 'OfferAutoIssued',
              dedupeKey,
            });
          }
        }
      } catch { /* non-blocking CAPI feedback */ }
    }

    // Immediate in-app + Web Push celebration notification (non-blocking)
    try {
      const dispatchNotify = typeof notifyPlayer === 'function'
        ? notifyPlayer
        : await import('../notify.js').then((m) => (typeof m?.notify === 'function' ? m.notify : null)).catch(() => null);
      if (typeof dispatchNotify === 'function') {
        const isTicket = offerType === 'ticket35';
        const chipsLabel = chips25OfferLabel(resolved.offerSource || null);
        await dispatchNotify(supabase, {
          userId,
          type: 'kings_club_ad_offer_unlocked',
          title: isTicket
            ? '35 Free KINGS CLUB Ticket Unlocked!'
            : '25 Free KINGS CLUB Chips Added!',
          body: isTicket
            ? 'Open Cashier -> Tickets To Redeem And Enter Tonight\'s Nightly 35K.'
            : `Your ${chipsLabel} Are Live In Your KINGS CLUB Wallet.`,
          url: playUrl,
          tag: `kc_ad_offer_unlocked:${userId}:${offerType}`,
          data: {
            offer_type: offerType,
            amount: Number(data?.amount || (isTicket ? 35 : 25)),
            club_id: KINGS_CLUB_UUID,
          },
        });
      }
    } catch { /* celebration push never blocks payout */ }

    // Direct KingFish welcome Messenger thread (best-effort, strictly once per player)
    try {
      await openKingFishWelcomeThread(supabase, {
        userId,
        offerType,
        offerSource: resolved.offerSource || null,
      });
    } catch { /* welcome DM never blocks payout */ }

  } else if (status === 'declined' || status === 'review_denied' || status === 'chip_dumping_disqualified') {
    // Reconcile club_invite_ticket_queue immediately for ALL declined/denied outcomes
    // (including review_denied & chip_dumping_disqualified) so admin join cards never stay Pending.
    try {
      await supabase
        .from('club_invite_ticket_queue')
        .update({
          ticket_status: 'declined',
          offer_type: offerType,
          auto_payout_status: 'declined',
          updated_at: new Date().toISOString(),
        })
        .eq('user_id', userId)
        .eq('ticket_status', 'pending');
    } catch { /* non-blocking queue reconciliation */ }
    if (status === 'declined' && (data?.reason === 'duplicate_device' || data?.reason === 'duplicate_identity')) {
      // Send a 1-to-1 Club Messenger notice in the KingFish <-> player thread so BOTH
      // the player and Dan see why the free chips were auto-denied (idempotent: once per player).
      try {
        await sendDuplicateAccountDenialMessengerNotice(supabase, {
          userId,
          offerType,
          reason: data.reason,
        });
      } catch { /* denial DM never blocks response */ }
    }

  } else if (status === 'already_claimed') {
    // Reconcile club_invite_ticket_queue immediately so admin join cards never stay stuck on Pending.
    try {
      await supabase
        .from('club_invite_ticket_queue')
        .update({
          ticket_status: 'issued',
          offer_type: offerType,
          auto_payout_status: 'already_claimed',
          updated_at: new Date().toISOString(),
        })
        .eq('user_id', userId)
        .eq('ticket_status', 'pending');
    } catch { /* non-blocking queue reconciliation */ }

  } else {
    const breakerReason = status === 'manual_review' && data?.reason === 'offer_paused'
      ? 'paused'
      : (status === 'daily_cap_reached' || status === 'insufficient_promo_balance' || status === 'paused'
          ? status
          : null);
    if (breakerReason) {
      // One operational incident per reason per day. No player details or personal push.
      try {
        const summaryText = breakerReason === 'daily_cap_reached'
          ? 'Daily cap reached. Review queued offers in Signup Health.'
          : breakerReason === 'paused'
            ? `Auto-payouts are currently paused (${offerType}). Review queued offers in Signup Health.`
            : 'Midway Union promo wallet reached its reserve floor. Review queued offers in Signup Health.';
        const { error: issue } = await supabase.rpc('fn_record_operational_alert', {
          p_source: 'kings-club-ad-offers',
          p_event_key: `kc_ad_offer_breaker:${breakerReason}:${new Date().toISOString().slice(0, 10)}`,
          p_alertname: 'KingsClubAdOfferNeedsReview',
          p_status: 'firing',
          p_severity: 'warning',
          p_payload: {
            target_task_id: '01a09b86-5ba8-7290-8657-1041f13dd3ca',
            problem_key: `kc_ad_offer_breaker:${breakerReason}`,
            summary: summaryText,
            status: breakerReason,
            rpc_status: status,
            offer_type: offerType,
            url: '/admin/signup-health#kings-club-tickets',
          },
        });
        if (issue) throw issue;
      } catch (issue) {
        console.warn('[kings-club-ad-offer] Operational receipt unavailable', issue?.code || 'write_failed');
      }
    }
  }

  return {
    attempted: true,
    success: data?.success === true,
    replayed: data?.replayed === true,
    status,
    reason: data?.reason || null,
    offerType,
    amount: Number(data?.amount || 0),
    ticketId: data?.ticket_id || null,
    transactionId: data?.transaction_id || null,
    expiresAt: data?.expires_at || null,
    todayCount: data?.today_count ?? null,
    dailyCap: data?.daily_cap ?? KINGS_CLUB_AD_OFFER_DAILY_CAP,
    nextTournament35,
    playUrl,
  };
}

/**
 * Hourly cron job step (rides existing /api/cron/signup-welcome-back — zero net-new crons):
 *   1. Expires unused 35-chip promo tickets past 30 days & refunds Midway Union promo wallet.
 *   2. Retries pending dual-verified offers (e.g. player verified before joining club or during freeze).
 *   3. 45-min verification nudge for pending ad offers (SMS if phone verified & email missing; email if phone missing).
 *   4. Day 23 (7d left) & Day 28 (2d left) `ticket35` unused expiry reminders.
 *   5. 24h first-hand activation nudge for auto-paid players still at 0 hands played.
 *   6. Silent auto-payout stall canary alert (`fn_record_operational_alert`).
 */
export async function runKingsClubAdOfferSweep(
  supabase,
  { sendEmail = sendTransactionalEmail, sendSms = null, notify = null, sendCapi = sendMetaActivationEvent, limit = 50, nowMs = Date.now(), log = () => {} } = {},
) {
  const out = {
    expiredCount: 0,
    expireFailedCount: 0,
    retriedCount: 0,
    paidCount: 0,
    verifyNudgesSent: 0,
    bounceSmsNudgesSent: 0,
    expiryWarn7dSent: 0,
    expiryWarn2dSent: 0,
    firstHandNudgesSent: 0,
    queueReconciledCount: 0,
    firstHandCapiSentCount: 0,
    activatedCapiSentCount: 0,
    dormantChipsNudgesSent: 0,
    lowChipReloadNudgesSent: 0,
    held: 0,
    stallCanaryAlerted: false,
    lowPromoWalletAlerted: false,
  };
  if (!supabase || typeof supabase.rpc !== 'function') return out;

  const nowIso = new Date(nowMs).toISOString();
  const cappedLimit = Math.max(1, Math.min(Number(limit) || 50, 50));

  // 1. 30-day unused ticket expiration sweep
  try {
    const { data: expRes, error: expErr } = await supabase.rpc('fn_expire_kings_club_ad_promo_tickets', {
      p_limit: Math.max(1, Math.min(Number(limit) || 50, 200)),
    });
    if (!expErr && expRes) {
      out.expiredCount = Number(expRes.expired_count || 0);
      out.expireFailedCount = Number(expRes.failed_count || 0);
    }
  } catch (err) {
    log(`[kings-club-ad-offers] expiry sweep failed: ${err?.message || err}`);
  }

  // 2. Pending verified retry + 45-min verification nudge
  try {
    const { data: pendingRows } = await supabase
      .from('club_invite_promo_offers')
      .select('user_id, offer_type, offer_source, created_at, verify_nudge_sent_at, email_bounce_reason')
      .eq('status', 'pending')
      .order('created_at', { ascending: true })
      .limit(cappedLimit);

    if (Array.isArray(pendingRows) && pendingRows.length > 0) {
      const userIds = [...new Set(pendingRows.map((r) => r.user_id).filter(Boolean))];
      const profById = new Map();
      for (let i = 0; i < userIds.length; i += 50) {
        const batch = userIds.slice(i, i + 50);
        const { data: profs } = await supabase
          .from('profiles')
          .select('id, username, email, phone, phone_verified, email_verified')
          .in('id', batch);
        for (const p of profs || []) {
          if (p?.id) profById.set(p.id, p);
        }
      }

      const nudgeMinMs = 15 * 60 * 1000;
      const nudgeMaxMs = 24 * 60 * 60 * 1000;

      for (const row of pendingRows) {
        const prof = profById.get(row.user_id);
        if (!prof) continue;

        const emailVerified = prof.email_verified === true
          ? true
          : await syncEmailVerifiedFromAuth(supabase, row.user_id, { profileEmailVerified: prof.email_verified });

        if (prof.phone_verified === true && emailVerified === true) {
          out.retriedCount += 1;
          const res = await attemptKingsClubAdOfferAutoPayout(supabase, {
            userId: row.user_id,
            explicitOffer: row.offer_type,
            email: prof.email || '',
            phone: prof.phone || '',
            sendEmail,
          });
          if (res?.success && res?.status === 'auto_issued' && !res?.replayed) {
            out.paidCount += 1;
          }
          continue;
        }

        // 45-min to 24h single verification nudge
        const ageMs = row.created_at ? (nowMs - Date.parse(row.created_at)) : 0;
        if (!row.verify_nudge_sent_at && ageMs >= nudgeMinMs && ageMs <= nudgeMaxMs) {
          const offerDesc = describeKingsClubAdOffer(row.offer_type);
          if (!offerDesc) continue;
          const rewardLabel = offerDesc.key === 'ticket35'
            ? '35 Free KINGS CLUB Tournament Ticket'
            : chips25OfferLabel(row.offer_source || null);
          let nudged = false;

          // Case A: Phone verified, email still missing -> send SMS nudge (bounce-aware if email bounced!)
          if (prof.phone_verified === true && emailVerified !== true && typeof sendSms === 'function' && prof.phone) {
            try {
              const hasBounce = Boolean(row.email_bounce_reason);
              const smsBody = hasBounce
                ? `Smarter.Poker KINGS CLUB: Your email bounced so we could not send your code! Tap here to fix your email typo & unlock your ${rewardLabel}: https://smarter.poker/hub/verify-phone`
                : `Smarter.Poker KINGS CLUB: Your ${rewardLabel} is reserved! Enter your 6-digit email code or tap the email link to auto-unlock it now: https://smarter.poker/hub/verify-phone`;
              const smsRes = await sendSms(smsBody, { to: prof.phone, sb: supabase, messageKey: `kc-offer-verify-nudge:${row.user_id}` });
              nudged = Boolean(smsRes?.ok);
              if (nudged && hasBounce) out.bounceSmsNudgesSent += 1;
              // No permission for texts, and the email is the part that is not proven: the bell tells them.
              if (smsRes?.blocked && typeof notify === 'function') {
                const bell = await notify(supabase, {
                  messageKey: `kc-offer-verify-nudge:${row.user_id}`,
                  userId: row.user_id,
                  type: 'bonus',
                  title: hasBounce ? 'Fix Your Email To Get Your Reward' : 'One Step Left To Get Your Reward',
                  body: `Your ${rewardLabel} Is Reserved. ${hasBounce ? 'Your Email Bounced, So Check The Address.' : 'Enter Your 6-Digit Email Code To Get It.'}`,
                  url: '/hub/verify-phone',
                  tag: `kc_offer_verify:${row.user_id}`,
                });
                nudged = Boolean(bell?.ok);
              }
            } catch { /* non-blocking SMS nudge */ }
          }

          // Case B: Phone missing, email available -> send concise email nudge
          if (!nudged && prof.phone_verified !== true && typeof sendEmail === 'function' && prof.email) {
            try {
              const alias = cleanShort(prof.username, 40) || 'Player';
              const verifyUrl = 'https://smarter.poker/hub/verify-phone';
              const eRes = await sendEmail({
                to: prof.email,
                subject: `Your ${rewardLabel} Is Still Waiting In KINGS CLUB`,
                text: `Hey ${alias},\n\nYour ${rewardLabel} is reserved for your KINGS CLUB account. Finish verifying your phone & email in 15 seconds to unlock it automatically:\n${verifyUrl}\n\nDan (KingFish) & Smarter.Poker`,
                html: `<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;max-width:520px;margin:0 auto;padding:24px;background:#121a26;color:#e8eef7;border:1px solid #223047;border-radius:12px;"><h2 style="margin:0 0 12px;color:#ffffff;">Your ${escapeHtml(rewardLabel)} Is Waiting</h2><p style="margin:0 0 16px;font-size:15px;line-height:1.5;">Hey ${escapeHtml(alias)}, finish verifying your phone &amp; email in 15 seconds and your <strong>${escapeHtml(rewardLabel)}</strong> will drop into KINGS CLUB automatically.</p><p style="margin:0;"><a href="${verifyUrl}" style="display:inline-block;background:#38bdf8;color:#06121f;text-decoration:none;font-weight:700;padding:12px 20px;border-radius:8px;">Unlock My KINGS CLUB Offer</a></p></div>`,
                idempotencyKey: `kc-offer-verify-nudge:${row.user_id}`,
              });
              if (!eRes?.ok && !eRes?.held && !eRes?.blocked) {
                log(`[kings-club-ad-offers] verify nudge email failed for ${row.user_id}: ${eRes?.error || 'unknown'}`);
              }
              nudged = Boolean(eRes?.ok);
            } catch { /* non-blocking email nudge */ }
          }

          if (nudged) {
            out.verifyNudgesSent += 1;
            try {
              await supabase
                .from('club_invite_promo_offers')
                .update({ verify_nudge_sent_at: nowIso, updated_at: nowIso })
                .eq('user_id', row.user_id)
                .is('verify_nudge_sent_at', null);
            } catch { /* non-blocking stamp */ }
          }
        }
      }
    }
  } catch (err) {
    log(`[kings-club-ad-offers] pending retry/nudge failed: ${err?.message || err}`);
  }

  // 3. Day 23 (7d left) & Day 28 (2d left) unused ticket35 expiry reminders
  try {
    const sevenDaysAheadIso = new Date(nowMs + 7 * 24 * 60 * 60 * 1000).toISOString();
    const { data: expSoonRows, error: expSoonErr } = await supabase
      .from('club_invite_promo_offers')
      .select('user_id, ticket_id, expires_at, expiry_warn_7d_sent_at, expiry_warn_2d_sent_at')
      .eq('status', 'auto_issued')
      .eq('offer_type', 'ticket35')
      .not('ticket_id', 'is', null)
      .gt('expires_at', nowIso)
      .lte('expires_at', sevenDaysAheadIso)
      .limit(30);
    if (expSoonErr) throw expSoonErr;

    if (Array.isArray(expSoonRows) && expSoonRows.length > 0) {
      const ticketIds = [...new Set(expSoonRows.map((r) => r.ticket_id).filter(Boolean))];
      const unusedTicketIds = new Set();
      if (ticketIds.length > 0) {
        const { data: tickets, error: ticketErr } = await supabase
          .from('tournament_tickets')
          .select('id, status')
          .in('id', ticketIds.slice(0, 30));
        if (ticketErr) throw ticketErr;
        // The table allows issued, redeemed and cancelled; issued is a ticket not used yet.
        for (const t of tickets || []) if (t?.status === 'issued') unusedTicketIds.add(t.id);
      }

      const nextTournament35 = unusedTicketIds.size > 0
        ? await lookupNextKingsClub35Tournament(supabase, { nowMs })
        : null;

      for (const row of expSoonRows) {
        if (!unusedTicketIds.has(row.ticket_id)) continue;
        const msLeft = Date.parse(row.expires_at) - nowMs;
        const is2dWindow = msLeft <= 2 * 24 * 60 * 60 * 1000;
        const needs2d = is2dWindow && !row.expiry_warn_2d_sent_at;
        const needs7d = !is2dWindow && !row.expiry_warn_7d_sent_at;
        if (!needs2d && !needs7d) continue;

        const { data: prof } = await supabase
          .from('profiles')
          .select('username, email')
          .eq('id', row.user_id)
          .maybeSingle();
        if (!prof?.email || typeof sendEmail !== 'function') continue;
        if ((await optedOutOfEmail(supabase, [row.user_id])).has(row.user_id)) continue;

        const daysLeft = Math.max(1, Math.ceil(msLeft / (24 * 60 * 60 * 1000)));
        const alias = cleanShort(prof.username, 40) || 'Player';
        const link = nextTournament35?.url || `https://smarter.poker/hub/club-arena/clubs/${KINGS_CLUB_UUID}/cashier?tab=tickets`;
        const stageTag = needs2d ? '2d' : '7d';
        const foot = marketingFooter(row.user_id);
        const eRes = await sendEmail({
          to: prof.email,
          subject: `Reminder: Your 35 KINGS CLUB Ticket Expires In ${daysLeft} Day${daysLeft === 1 ? '' : 's'}`,
          text: `Hey ${alias},\n\nYour free 35-chip KINGS CLUB tournament ticket expires in ${daysLeft} day${daysLeft === 1 ? '' : 's'}. Register for an upcoming 35-chip tournament before it expires:\n${link}\n\nGood luck at the tables,\nDan (KingFish) & Smarter.Poker` + foot.text,
          html: `<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;max-width:520px;margin:0 auto;padding:24px;background:#121a26;color:#e8eef7;border:1px solid #223047;border-radius:12px;"><h2 style="margin:0 0 12px;color:#ffffff;">Your 35 Ticket Expires In ${daysLeft} Day${daysLeft === 1 ? '' : 's'}</h2><p style="margin:0 0 16px;font-size:15px;line-height:1.5;">Hey ${escapeHtml(alias)}, do not let your free <strong>35-chip KINGS CLUB Tournament Ticket</strong> go unused!${nextTournament35?.name ? ` Next up: <strong>${escapeHtml(nextTournament35.name)}</strong>${nextTournament35.startLabel ? ` (${escapeHtml(nextTournament35.startLabel)})` : ''}.` : ''}</p><p style="margin:0;"><a href="${escapeHtml(link)}" style="display:inline-block;background:#38bdf8;color:#06121f;text-decoration:none;font-weight:700;padding:12px 20px;border-radius:8px;">Use My 35 Ticket Now</a></p></div>` + foot.html,
          userId: row.user_id,
          idempotencyKey: `kc-ticket-expiry-warn:${row.ticket_id}:${stageTag}`,
        }).catch(() => ({ ok: false }));
        if (!eRes?.ok && !eRes?.held && !eRes?.blocked) {
          log(`[kings-club-ad-offers] expiry warning email (${stageTag}) failed for ${row.user_id}: ${eRes?.error || 'unknown'}`);
        }

        if (eRes?.ok) {
          const col = needs2d ? 'expiry_warn_2d_sent_at' : 'expiry_warn_7d_sent_at';
          if (needs2d) out.expiryWarn2dSent += 1;
          else out.expiryWarn7dSent += 1;
          await supabase
            .from('club_invite_promo_offers')
            .update({ [col]: nowIso, updated_at: nowIso })
            .eq('user_id', row.user_id)
            .is(col, null);
        }
      }
    }
  } catch (err) {
    log(`[kings-club-ad-offers] expiry warning sweep failed: ${err?.message || err}`);
  }

  // 4. 2h Same-Evening First-Hand Activation Nudge for auto-paid players still at 0 hands played
  //    (lowered from 24h so afternoon claimers get nudged the same evening while intent is warm)
  try {
    const cutoff2hIso = new Date(nowMs - 2 * 60 * 60 * 1000).toISOString();
    const cutoff7dIso = new Date(nowMs - 7 * 24 * 60 * 60 * 1000).toISOString();
    const { data: paidRows } = await supabase
      .from('club_invite_promo_offers')
      .select('user_id, offer_type, offer_source, claimed_at')
      .eq('status', 'auto_issued')
      .is('first_hand_nudge_sent_at', null)
      .lte('claimed_at', cutoff2hIso)
      .gte('claimed_at', cutoff7dIso)
      .limit(25);

    if (Array.isArray(paidRows) && paidRows.length > 0 && typeof sendEmail === 'function') {
      const uids = [...new Set(paidRows.map((r) => r.user_id).filter(Boolean))];
      const { data: profs } = await supabase
        .from('profiles')
        .select('id, username, email, phone, total_hands_played')
        .in('id', uids.slice(0, 25));
      const profMap = new Map((profs || []).map((p) => [p.id, p]));
      const leadIdByUser = new Map();
      try {
        const { data: leadRows } = await supabase
          .from('meta_lead_ads_intake')
          .select('matched_user_id, leadgen_id')
          .in('matched_user_id', uids.slice(0, 25));
        for (const lr of leadRows || []) {
          if (lr?.matched_user_id && lr?.leadgen_id && !leadIdByUser.has(lr.matched_user_id)) {
            leadIdByUser.set(lr.matched_user_id, String(lr.leadgen_id).trim());
          }
        }
      } catch { /* non-blocking lead_id batch lookup */ }
      const optedOut = await optedOutOfEmail(supabase, uids);

      for (const row of paidRows) {
        const prof = profMap.get(row.user_id);
        if (!prof?.email) continue;
        if (Number(prof.total_hands_played || 0) > 0) {
          if (typeof sendCapi === 'function') {
            try {
              const fhRes = await sendCapi({
                eventName: 'FirstHandPlayed',
                eventId: `kc_first_hand_${row.user_id}`,
                userId: row.user_id,
                email: prof.email || '',
                phone: prof.phone || undefined,
                leadId: leadIdByUser.get(row.user_id) || undefined,
                eventSourceUrl: 'https://smarter.poker/hub/club-arena/',
                customData: {
                  offer_type: row.offer_type,
                  hands_played: Number(prof.total_hands_played || 1),
                  club_id: KINGS_CLUB_UUID,
                },
              }).catch(() => ({ sent: false }));
              if (fhRes?.sent === true) out.firstHandCapiSentCount += 1;
            } catch { /* non-blocking FirstHandPlayed CAPI */ }
          }
          await supabase
            .from('club_invite_promo_offers')
            .update({ first_hand_nudge_sent_at: nowIso, updated_at: nowIso })
            .eq('user_id', row.user_id)
            .is('first_hand_nudge_sent_at', null);
          continue;
        }
        if (optedOut.has(row.user_id)) continue;
        const alias = cleanShort(prof.username, 40) || 'Player';
        const isTicket = row.offer_type === 'ticket35';
        const chipsLabel = chips25OfferLabel(row.offer_source || null);
        const url = isTicket
          ? `https://smarter.poker/hub/club-arena/clubs/${KINGS_CLUB_UUID}/cashier?tab=tickets`
          : 'https://smarter.poker/hub/club-arena/';
        const foot = marketingFooter(row.user_id);
        const eRes = await sendEmail({
          to: prof.email,
          subject: isTicket
            ? 'Your 35 Free KINGS CLUB Ticket Is Sitting In Your Cashier'
            : 'Your 25 Free KINGS CLUB Chips Are Ready At The Tables',
          text: `Hey ${alias},\n\nYour ${isTicket ? '35 Free Tournament Ticket is' : `${chipsLabel} are`} already live in KINGS CLUB waiting for your first hand!\n\nJump in now: ${url}\n\nSee you at the tables,\nDan (KingFish) & Smarter.Poker` + foot.text,
          html: `<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;max-width:520px;margin:0 auto;padding:24px;background:#121a26;color:#e8eef7;border:1px solid #223047;border-radius:12px;"><h2 style="margin:0 0 12px;color:#ffffff;">Ready For Your First Hand In KINGS CLUB?</h2><p style="margin:0 0 16px;font-size:15px;line-height:1.5;">Hey ${escapeHtml(alias)}, your <strong>${isTicket ? '35 Free Tournament Ticket is' : `${escapeHtml(chipsLabel)} are`}</strong> already waiting for you in KINGS CLUB.</p><p style="margin:0;"><a href="${escapeHtml(url)}" style="display:inline-block;background:#38bdf8;color:#082f49;text-decoration:none;font-weight:700;padding:12px 20px;border-radius:8px;">Open KINGS CLUB Now</a></p></div>` + foot.html,
          idempotencyKey: `kc-offer-first-hand-nudge:${row.user_id}`,
        }).catch(() => ({ ok: false }));
        if (eRes?.held) out.held += 1;
        else if (!eRes?.ok && !eRes?.blocked) {
          log(`[kings-club-ad-offers] first-hand nudge email failed for ${row.user_id}: ${eRes?.error || 'unknown'}`);
        }
        if (eRes?.ok) {
          out.firstHandNudgesSent += 1;
          await supabase
            .from('club_invite_promo_offers')
            .update({ first_hand_nudge_sent_at: nowIso, updated_at: nowIso })
            .eq('user_id', row.user_id)
            .is('first_hand_nudge_sent_at', null);
        }
      }
    }
  } catch (err) {
    log(`[kings-club-ad-offers] first-hand nudge failed: ${err?.message || err}`);
  }

  // 4b. 7-Day Dormant chips25 Reactivation Nudge (0 hands played 7-14d after receiving 25 promo chips)
  try {
    const cutoff7dDormantIso = new Date(nowMs - 7 * 24 * 60 * 60 * 1000).toISOString();
    const cutoff14dDormantIso = new Date(nowMs - 14 * 24 * 60 * 60 * 1000).toISOString();
    const { data: dormantRows } = await supabase
      .from('club_invite_promo_offers')
      .select('user_id, offer_source, claimed_at')
      .eq('status', 'auto_issued')
      .eq('offer_type', 'chips25')
      .is('expiry_warn_7d_sent_at', null)
      .lte('claimed_at', cutoff7dDormantIso)
      .gte('claimed_at', cutoff14dDormantIso)
      .limit(20);
    if (Array.isArray(dormantRows) && dormantRows.length > 0 && typeof sendEmail === 'function') {
      const uids = [...new Set(dormantRows.map((r) => r.user_id).filter(Boolean))];
      const { data: profs } = await supabase
        .from('profiles')
        .select('id, username, email, total_hands_played')
        .in('id', uids.slice(0, 20));
      const profMap = new Map((profs || []).map((p) => [p.id, p]));
      const optedOut = await optedOutOfEmail(supabase, uids);
      for (const row of dormantRows) {
        if (optedOut.has(row.user_id)) continue;
        const prof = profMap.get(row.user_id);
        if (!prof?.email) continue;
        if (Number(prof.total_hands_played || 0) > 0) {
          await supabase
            .from('club_invite_promo_offers')
            .update({ expiry_warn_7d_sent_at: nowIso, updated_at: nowIso })
            .eq('user_id', row.user_id)
            .is('expiry_warn_7d_sent_at', null);
          continue;
        }
        const alias = cleanShort(prof.username, 40) || 'Player';
        const chipsLabel = chips25OfferLabel(row.offer_source || null);
        const url = 'https://smarter.poker/hub/club-arena/?welcome=chips';
        const foot = marketingFooter(row.user_id);
        const eRes = await sendEmail({
          to: prof.email,
          subject: 'Your 25 Free KINGS CLUB Chips Are Still Waiting For Your First Hand',
          text: `Hey ${alias},\n\nYour ${chipsLabel} are still sitting in your KINGS CLUB wallet - jump in and play your first hand tonight:\n${url}\n\nSee you at the tables,\nDan (KingFish) & Smarter.Poker` + foot.text,
          html: `<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;max-width:520px;margin:0 auto;padding:24px;background:#121a26;color:#e8eef7;border:1px solid #223047;border-radius:12px;"><h2 style="margin:0 0 12px;color:#ffffff;">Your 25 Free Chips Are Still Waiting</h2><p style="margin:0 0 16px;font-size:15px;line-height:1.5;">Hey ${escapeHtml(alias)}, your <strong>${escapeHtml(chipsLabel)}</strong> are still ready in KINGS CLUB. Sit down at any table and play your first hand tonight.</p><p style="margin:0;"><a href="${url}" style="display:inline-block;background:#38bdf8;color:#082f49;text-decoration:none;font-weight:700;padding:12px 20px;border-radius:8px;">Play KINGS CLUB Now</a></p></div>` + foot.html,
          idempotencyKey: `kc-chips25-dormant-7d:${row.user_id}`,
        }).catch(() => ({ ok: false }));
        if (eRes?.held) out.held += 1;
        if (eRes?.ok) {
          out.dormantChipsNudgesSent += 1;
          await supabase
            .from('club_invite_promo_offers')
            .update({ expiry_warn_7d_sent_at: nowIso, updated_at: nowIso })
            .eq('user_id', row.user_id)
            .is('expiry_warn_7d_sent_at', null);
        }
      }
    }
  } catch (err) {
    log(`[kings-club-ad-offers] dormant chips25 nudge failed: ${err?.message || err}`);
  }

  // 4c. First-Deposit Low-Chip Reload Nudge (active chips25 players who played >= 5 hands and dropped < 5 chips)
  try {
    // Who qualifies is worked out over every unstamped offer. Taking the newest
    // 25 first and filtering after left whoever was behind them waiting for ever.
    const { data: activeChipsRows } = await supabase
      .from('club_invite_promo_offers')
      .select('user_id')
      .eq('status', 'auto_issued')
      .eq('offer_type', 'chips25')
      .is('expiry_warn_2d_sent_at', null)
      .order('claimed_at', { ascending: false })
      .limit(1000);
    if (Array.isArray(activeChipsRows) && activeChipsRows.length > 0) {
      const uids = [...new Set(activeChipsRows.map((r) => r.user_id).filter(Boolean))];
      const balByUid = new Map();
      const handsByUid = new Map();
      const seated = new Set();
      for (let start = 0; start < uids.length; start += 100) {
        const batch = uids.slice(start, start + 100);
        const [members, profs, seats] = await Promise.all([
          supabase.from('club_members').select('user_id, chip_balance').eq('club_id', KINGS_CLUB_UUID).in('user_id', batch),
          supabase.from('profiles').select('id, total_hands_played').in('id', batch),
          supabase.from('table_seats').select('user_id').is('left_at', null).in('user_id', batch),
        ]);
        const unread = [members, profs, seats].find((r) => r.error);
        if (unread) throw new Error(unread.error.message);
        for (const m of members.data || []) balByUid.set(m.user_id, Number(m.chip_balance));
        for (const p of profs.data || []) handsByUid.set(p.id, Number(p.total_hands_played || 0));
        for (const t of seats.data || []) seated.add(t.user_id);
      }
      const due = uids.filter((uid) => balByUid.get(uid) < 5 && (handsByUid.get(uid) || 0) >= 5 && !seated.has(uid));
      const dispatchNotify = notify || await import('../notify.js')
        .then((m) => (typeof m?.notify === 'function' ? m.notify : null))
        .catch(() => null);
      if (typeof dispatchNotify === 'function') {
        for (const uid of due) {
          if (out.lowChipReloadNudgesSent >= 25) break;
          const bal = balByUid.get(uid);
          const hands = handsByUid.get(uid) || 0;
          const told = await dispatchNotify(supabase, {
            messageKey: `kc-low-chip-reload:${uid}`,
            userId: uid,
            type: 'kings_club_reload_ready',
            title: 'Ready To Reload In KINGS CLUB?',
            body: 'Your Promo Stack Is Running Low. Open The KINGS CLUB Cashier Or Message Your Host To Top Up.',
            url: `/hub/club-arena/clubs/${KINGS_CLUB_UUID}/cashier`,
            tag: `kc_low_chip_reload:${uid}`,
            data: { club_id: KINGS_CLUB_UUID, chip_balance: bal, hands_played: hands },
          }).catch(() => null);
          if (told?.held) out.held += 1;
          if (!told?.ok) continue; // stamped only when the player was told
          out.lowChipReloadNudgesSent += 1;
          await supabase
            .from('club_invite_promo_offers')
            .update({ expiry_warn_2d_sent_at: nowIso, updated_at: nowIso })
            .eq('user_id', uid)
            .is('expiry_warn_2d_sent_at', null);
        }
      }
    }
  } catch (err) {
    log(`[kings-club-ad-offers] low-chip reload nudge failed: ${err?.message || err}`);
  }

  // 5. Zero-drift queue & offer reconciliation
  // (auto_issued & already_claimed -> club_invite_ticket_queue;
  //  declined offers, sp_signup_welcome_back_awards & ca_signup_bonus_reviews -> club_invite_ticket_queue)
  // Updates drifted rows AND backfills missing queue rows for ad-matched players who
  // arrived without /i/ZG9YGMZ so /admin/signup-health always shows 100% of settled offers.
  try {
    const { data: issuedOffers } = await supabase
      .from('club_invite_promo_offers')
      .select('user_id, club_id, invite_code, offer_type, status, ticket_id, transaction_id, expires_at, claimed_at, utm_campaign')
      .in('status', ['auto_issued', 'already_claimed'])
      .order('updated_at', { ascending: false })
      .limit(100);
    if (Array.isArray(issuedOffers) && issuedOffers.length > 0) {
      const issuedUids = [...new Set(issuedOffers.map((r) => r.user_id).filter(Boolean))];
      const { data: existingQ } = await supabase
        .from('club_invite_ticket_queue')
        .select('id, user_id, ticket_status, auto_payout_status')
        .in('user_id', issuedUids.slice(0, 100))
        .limit(100);
      const qByUid = new Map((existingQ || []).map((q) => [q.user_id, q]));
      const byUid = new Map(issuedOffers.map((o) => [o.user_id, o]));
      for (const q of existingQ || []) {
        const o = byUid.get(q.user_id);
        if (!o) continue;
        const targetAutoStatus = o.status === 'already_claimed' ? 'already_claimed' : 'auto_issued';
        if (q.ticket_status === 'issued' && q.auto_payout_status === targetAutoStatus) continue;
        const { error: recErr } = await supabase
          .from('club_invite_ticket_queue')
          .update({
            ticket_status: 'issued',
            ticket_issued_at: o.claimed_at || nowIso,
            offer_type: o.offer_type,
            auto_payout_status: targetAutoStatus,
            auto_payout_ticket_id: o.ticket_id || null,
            auto_payout_expires_at: o.expires_at || null,
            updated_at: nowIso,
          })
          .eq('id', q.id);
        if (!recErr) out.queueReconciledCount += 1;
      }
      const missingOffers = issuedOffers.filter((o) => o?.user_id && o.status === 'auto_issued' && !qByUid.has(o.user_id));
      if (missingOffers.length > 0) {
        const missUids = missingOffers.map((o) => o.user_id).slice(0, 50);
        const { data: missProfs } = await supabase
          .from('profiles')
          .select('id, username, total_hands_played')
          .in('id', missUids.slice(0, 50));
        const profMap = new Map((missProfs || []).map((p) => [p.id, p]));
        for (const o of missingOffers) {
          const p = profMap.get(o.user_id);
          const { error: insErr } = await supabase
            .from('club_invite_ticket_queue')
            .insert({
              user_id: o.user_id,
              club_id: o.club_id || KINGS_CLUB_UUID,
              invite_code: o.invite_code || 'ZG9YGMZ',
              username: p?.username || null,
              display_name: p?.username || null,
              phone_verified: true,
              club_joined: true,
              first_hand_played: Number(p?.total_hands_played || 0) > 0,
              utm_campaign: o.utm_campaign || null,
              offer_type: o.offer_type,
              ticket_status: 'issued',
              ticket_issued_at: o.claimed_at || nowIso,
              auto_payout_status: 'auto_issued',
              auto_payout_ticket_id: o.ticket_id || null,
              auto_payout_transaction_id: o.transaction_id || null,
              auto_payout_expires_at: o.expires_at || null,
              notes: `Auto-Reconciled From Midway Union Promo Wallet (${o.offer_type})`,
              updated_at: nowIso,
            });
          if (!insErr) out.queueReconciledCount += 1;
        }
      }
    }

    // 5b. Reconcile pending club_invite_ticket_queue rows whose player was already paid
    // via sp_signup_welcome_back_awards (including non-ZG9YGMZ invite codes without an offer row)
    // or denied via ca_signup_bonus_reviews.
    const { data: pendingQueueRows } = await supabase
      .from('club_invite_ticket_queue')
      .select('id, user_id, offer_type')
      .eq('ticket_status', 'pending')
      .order('created_at', { ascending: false })
      .limit(100);
    if (Array.isArray(pendingQueueRows) && pendingQueueRows.length > 0) {
      const pqUids = [...new Set(pendingQueueRows.map((q) => q.user_id).filter(Boolean))].slice(0, 100);
      const [{ data: pqAwards }, { data: pqDenials }, { data: pqDeclinedOffers }] = await Promise.all([
        supabase
          .from('sp_signup_welcome_back_awards')
          .select('user_id, awarded_at, transaction_id')
          .eq('status', 'awarded')
          .in('user_id', pqUids.slice(0, 100)),
        supabase
          .from('ca_signup_bonus_reviews')
          .select('user_id')
          .eq('decision', 'denied')
          .in('user_id', pqUids.slice(0, 100)),
        supabase
          .from('club_invite_promo_offers')
          .select('user_id, offer_type')
          .eq('status', 'declined')
          .in('user_id', pqUids.slice(0, 100)),
      ]);
      const awardByUid = new Map((pqAwards || []).map((a) => [a.user_id, a]));
      const deniedSet = new Set([
        ...(pqDenials || []).map((r) => r.user_id),
        ...(pqDeclinedOffers || []).map((r) => r.user_id),
      ]);
      for (const q of pendingQueueRows) {
        const aw = awardByUid.get(q.user_id);
        if (aw) {
          const { error: qAwErr } = await supabase
            .from('club_invite_ticket_queue')
            .update({
              ticket_status: 'issued',
              ticket_issued_at: aw.awarded_at || nowIso,
              offer_type: q.offer_type || 'chips25',
              auto_payout_status: 'already_claimed',
              auto_payout_transaction_id: aw.transaction_id || null,
              updated_at: nowIso,
            })
            .eq('id', q.id);
          if (!qAwErr) out.queueReconciledCount += 1;
        } else if (deniedSet.has(q.user_id)) {
          const { error: qDenErr } = await supabase
            .from('club_invite_ticket_queue')
            .update({
              ticket_status: 'declined',
              offer_type: q.offer_type || 'chips25',
              auto_payout_status: 'declined',
              updated_at: nowIso,
            })
            .eq('id', q.id);
          if (!qDenErr) out.queueReconciledCount += 1;
        }
      }
    }
  } catch (err) {
    log(`[kings-club-ad-offers] queue reconciliation failed: ${err?.message || err}`);
  }

  // 5c. Post-thaw / DB-settled player welcome SMS, Meta CAPI OfferAutoIssued & KingFish DM catch-up.
  // Players settled by Postgres thaw (fn_ca_finish_break_held_signup_chips) or 30m reconcile
  // bypass the HTTP route; dispatch deduplicated comms + CAPI once here.
  out.postThawNotifiedCount = 0;
  try {
    const since6h = new Date(nowMs - 6 * 60 * 60 * 1000).toISOString();
    const { data: recentAwards } = await supabase
      .from('sp_signup_welcome_back_awards')
      .select('user_id, amount, phone, sms_sent_at, awarded_at')
      .eq('status', 'awarded')
      .gte('awarded_at', since6h)
      .order('awarded_at', { ascending: false })
      .limit(30);
    if (Array.isArray(recentAwards) && recentAwards.length > 0) {
      const awUids = [...new Set(recentAwards.map((r) => r.user_id).filter(Boolean))];
      const [{ data: awOffers }, { data: existingCapi }, { data: awProfs }] = await Promise.all([
        supabase
          .from('club_invite_promo_offers')
          .select('user_id, offer_type, offer_source, invite_code, ad_id, amount, status')
          .in('user_id', awUids.slice(0, 30))
          .in('status', ['already_claimed', 'auto_issued']),
        supabase
          .from('meta_conversion_receipts')
          .select('user_id')
          .eq('event_name', 'OfferAutoIssued')
          .in('user_id', awUids.slice(0, 30)),
        supabase
          .from('profiles')
          .select('id, username, email, phone')
          .in('id', awUids.slice(0, 30)),
      ]);
      const offerByUid = new Map((awOffers || []).map((o) => [o.user_id, o]));
      const capiDoneSet = new Set((existingCapi || []).map((c) => c.user_id));
      const profByUid = new Map((awProfs || []).map((p) => [p.id, p]));
      for (const aw of recentAwards) {
        const uid = aw.user_id;
        const off = offerByUid.get(uid);
        if (!off || capiDoneSet.has(uid)) continue;
        const prof = profByUid.get(uid) || {};
        const offerType = normalizeKingsClubAdOffer(off.offer_type) || 'chips25';
        const playerPhone = cleanShort(aw.phone || prof.phone || '', 32);
        const playerEmail = cleanShort(prof.email || '', 254);

        if (typeof sendCapi === 'function') {
          const canonicalEventId = `kc_offer_paid_${uid}_${offerType}`;
          const dedupeKey = `offer_auto_issued:${offerType}`;
          const receiptClaim = await claimMetaConversionReceipt(supabase, {
            userId: uid,
            eventName: 'OfferAutoIssued',
            dedupeKey,
            eventId: canonicalEventId,
          });
          if (!receiptClaim.duplicate) {
            const capiRes = await sendCapi({
              eventName: 'OfferAutoIssued',
              eventId: receiptClaim.existingEventId || canonicalEventId,
              userId: uid,
              email: playerEmail,
              phone: playerPhone,
              eventSourceUrl: 'https://smarter.poker/hub/club-arena/',
              customData: {
                offer_type: offerType,
                amount: Number(off.amount || aw.amount || 25),
                club_id: KINGS_CLUB_UUID,
                invite_code: off.invite_code || 'ZG9YGMZ',
                ...(off.ad_id ? { ad_id: off.ad_id } : {}),
              },
            }).catch(() => ({ sent: false }));
            if (capiRes?.sent === true) {
              await markMetaConversionReceiptSent(supabase, {
                userId: uid,
                eventName: 'OfferAutoIssued',
                dedupeKey,
              });
            }
          }
        }

        if (playerPhone && !aw.sms_sent_at && sendSms !== false) {
          try {
            const dispatchSms = typeof sendSms === 'function'
              ? sendSms
              : await import('../dailyDigest/delivery.mjs')
                .then((m) => (typeof m?.sendSms === 'function' ? createPromoLimit(supabase, { sendSms: m.sendSms }).sendSms : null))
                .catch(() => null);
            if (typeof dispatchSms === 'function') {
              const smsBody = buildAutoPayoutWelcomeSms({
                offerType,
                offerSource: off.offer_source || null,
                username: prof.username || '',
              });
              if (smsBody) {
                await dispatchSms(smsBody, {
                  to: playerPhone,
                  sb: supabase,
                  userId: uid,
                  messageKey: `kc-ad-offer-welcome-sms:${uid}:${offerType}`,
                });
              }
            }
          } catch { /* non-blocking post-thaw welcome SMS */ }
        }

        await openKingFishWelcomeThread(supabase, {
          userId: uid,
          offerType,
          offerSource: off.offer_source || null,
        }).catch(() => null);

        out.postThawNotifiedCount += 1;
      }
    }
  } catch (err) {
    log(`[kings-club-ad-offers] post-thaw notification catch-up failed: ${err?.message || err}`);
  }

  // 6. Downstream Meta CAPI `ActivatedPlayer` (50+ hands played) for auto-paid ad players
  if (typeof sendCapi === 'function') {
    try {
      const { data: unactivated } = await supabase
        .from('club_invite_promo_offers')
        .select('user_id, offer_type, amount, invite_code, ad_id')
        .eq('status', 'auto_issued')
        .is('activated_capi_sent_at', null)
        .order('claimed_at', { ascending: false })
        .limit(30);
      if (Array.isArray(unactivated) && unactivated.length > 0) {
        const uids = [...new Set(unactivated.map((r) => r.user_id).filter(Boolean))];
        const { data: profs } = await supabase
          .from('profiles')
          .select('id, email, phone, total_hands_played')
          .in('id', uids.slice(0, 30))
          .gte('total_hands_played', 50);
        const profById = new Map((profs || []).map((p) => [p.id, p]));
        for (const row of unactivated) {
          const prof = profById.get(row.user_id);
          if (!prof) continue;
          const capiRes = await sendCapi({
            eventName: 'ActivatedPlayer',
            eventId: `kc_activated_50h_${row.user_id}`,
            userId: row.user_id,
            email: prof.email || '',
            phone: prof.phone || '',
            eventSourceUrl: 'https://smarter.poker/hub/club-arena/',
            customData: {
              offer_type: row.offer_type,
              amount: Number(row.amount || 0),
              hands_played: Number(prof.total_hands_played || 50),
              club_id: KINGS_CLUB_UUID,
              invite_code: row.invite_code || 'ZG9YGMZ',
              ...(row.ad_id ? { ad_id: row.ad_id } : {}),
            },
          }).catch(() => ({ sent: false }));
          if (capiRes?.sent === true) {
            out.activatedCapiSentCount += 1;
            await supabase
              .from('club_invite_promo_offers')
              .update({ activated_capi_sent_at: nowIso, updated_at: nowIso })
              .eq('user_id', row.user_id)
              .is('activated_capi_sent_at', null);
          }
        }
      }
    } catch (err) {
      log(`[kings-club-ad-offers] ActivatedPlayer CAPI pass failed: ${err?.message || err}`);
    }
  }

  async function resolveOpenKingsClubAlerts(alertname, summary, extraPayload = {}) {
    if (!supabase || typeof supabase.from !== 'function' || typeof supabase.rpc !== 'function') return 0;
    try {
      const { data: openRows, error: openErr } = await supabase
        .from('operational_alert_events')
        .select('id, event_key')
        .eq('source', 'kings-club-ad-offers')
        .eq('alertname', alertname)
        .eq('status', 'firing')
        .in('investigation_status', ['new', 'investigating'])
        .limit(50);
      if (openErr || !Array.isArray(openRows) || openRows.length === 0) return 0;
      const openIds = openRows.map((r) => Number(r?.id)).filter((id) => Number.isSafeInteger(id) && id > 0);
      if (!openIds.length) return 0;
      const baseKey = String(openRows[0]?.event_key || `kc_ad_offer:${alertname}`).replace(/:resolved$/, '');
      const { error: resErr } = await supabase.rpc('fn_record_operational_alert', {
        p_source: 'kings-club-ad-offers',
        p_event_key: `${baseKey}:resolved`,
        p_alertname: alertname,
        p_status: 'resolved',
        p_severity: 'info',
        p_payload: {
          target_task_id: '01a09b86-5ba8-7290-8657-1041f13dd3ca',
          resolves: baseKey,
          resolves_event_ids: openIds,
          resolved_at: nowIso,
          summary,
          url: '/admin/signup-health#kings-club-tickets',
          ...extraPayload,
        },
      });
      return resErr ? 0 : openIds.length;
    } catch {
      return 0;
    }
  }

  // 7. Silent Auto-Payout Stall Canary (>= 3 dual-verified pending offers > 15m old, OR >= 5 in 24h with 0 paid)
  let todayAutoIssuedCount = 0;
  try {
    const since24h = new Date(nowMs - 24 * 60 * 60 * 1000).toISOString();
    const todayPrefix = nowIso.slice(0, 10);
    const stale15mCutoffMs = nowMs - 15 * 60 * 1000;
    const { data: recentOffers, error: recentErr } = await supabase
      .from('club_invite_promo_offers')
      .select('user_id, status, created_at, claimed_at')
      .gte('created_at', since24h)
      .limit(200);
    if (!recentErr && Array.isArray(recentOffers)) {
      todayAutoIssuedCount = recentOffers.filter(
        (r) => r.status === 'auto_issued' && String(r.claimed_at || r.created_at || '').startsWith(todayPrefix)
      ).length;
      let shouldAlert = false;
      if (recentOffers.length >= 3) {
        const paid24h = recentOffers.filter((r) => r.status === 'auto_issued').length;
        const pendingRows24h = recentOffers.filter((r) => r.status === 'pending' && r.user_id);
        const pendingIds = pendingRows24h.map((r) => r.user_id);
        if (pendingIds.length >= 3) {
          const { data: dualProfs } = await supabase
            .from('profiles')
            .select('id')
            .in('id', pendingIds.slice(0, 50))
            .eq('phone_verified', true)
            .eq('email_verified', true);
          const dualSet = new Set((dualProfs || []).map((p) => p.id));
          const staleDualCount = pendingRows24h.filter((r) => dualSet.has(r.user_id) && (!r.created_at || Date.parse(r.created_at) <= stale15mCutoffMs)).length;
          shouldAlert = (paid24h === 0 && dualSet.size >= 5) || staleDualCount >= 3;
          if (shouldAlert) {
            const { error: canaryErr } = await supabase.rpc('fn_record_operational_alert', {
              p_source: 'kings-club-ad-offers',
              p_event_key: `kc_ad_offer_stall:${nowIso.slice(0, 10)}`,
              p_alertname: 'KingsClubAdOfferAutoPayoutStalled',
              p_status: 'firing',
              p_severity: 'critical',
              p_payload: {
                target_task_id: '01a09b86-5ba8-7290-8657-1041f13dd3ca',
                problem_key: 'kc_ad_offer_stall',
                summary: `${dualSet.size} dual-verified ad-offer players pending (${staleDualCount} older than 15m, ${paid24h} paid in 24h). Check pause switches, promo wallet floor, or RPC health.`,
                dual_verified_pending: dualSet.size,
                stale_dual_pending: staleDualCount,
                paid_24h: paid24h,
                url: '/admin/signup-health#kings-club-tickets',
              },
            });
            if (!canaryErr) out.stallCanaryAlerted = true;
          }
        }
      }
      if (!shouldAlert) {
        await resolveOpenKingsClubAlerts(
          'KingsClubAdOfferAutoPayoutStalled',
          'Kings Club ad-offer auto-payout stall cleared; dual-verified queue is healthy.'
        );
      }
    }
  } catch (err) {
    log(`[kings-club-ad-offers] stall canary check failed: ${err?.message || err}`);
  }

  // 8. Proactive Midway Union Promo Wallet Low-Balance Alert (< 10,000 chips warning before 5,000 floor)
  try {
    const { data: uwRow } = await supabase
      .from('union_wallets')
      .select('promo_wallet')
      .eq('union_id', MIDWAY_UNION_UUID)
      .maybeSingle();
    const promoBal = Number(uwRow?.promo_wallet);
    if (Number.isFinite(promoBal) && promoBal < MIDWAY_PROMO_WALLET_WARN_THRESHOLD) {
      const { error: lowErr } = await supabase.rpc('fn_record_operational_alert', {
        p_source: 'kings-club-ad-offers',
        p_event_key: `midway_promo_wallet_low:${nowIso.slice(0, 10)}`,
        p_alertname: 'MidwayUnionPromoWalletLow',
        p_status: 'firing',
        p_severity: 'warning',
        p_payload: {
          target_task_id: '01a09b86-5ba8-7290-8657-1041f13dd3ca',
          problem_key: 'midway_promo_wallet_low',
          summary: `Midway Union promo wallet is at ${promoBal.toFixed(2)} chips (below ${MIDWAY_PROMO_WALLET_WARN_THRESHOLD} warning threshold). Top up before hitting the 5,000 reserve floor.`,
          promo_wallet: promoBal,
          warn_threshold: MIDWAY_PROMO_WALLET_WARN_THRESHOLD,
          url: '/admin/signup-health#kings-club-tickets',
        },
      });
      if (!lowErr) out.lowPromoWalletAlerted = true;
    } else if (Number.isFinite(promoBal) && promoBal >= MIDWAY_PROMO_WALLET_WARN_THRESHOLD) {
      await resolveOpenKingsClubAlerts(
        'MidwayUnionPromoWalletLow',
        `Midway Union promo wallet recovered to ${promoBal.toFixed(2)} chips (at or above ${MIDWAY_PROMO_WALLET_WARN_THRESHOLD}).`,
        { promo_wallet: promoBal }
      );
    }

    if (Number.isFinite(promoBal) && promoBal >= 5000 && todayAutoIssuedCount < KINGS_CLUB_AD_OFFER_DAILY_CAP) {
      let anyPaused = false;
      if (out.paidCount === 0) {
        const { data: pauseRows } = await supabase
          .from('sp_digest_settings')
          .select('key, value')
          .in('key', [
            'kings_club_ad_offer_paused_all',
            'kings_club_ad_offer_paused_chips25',
            'kings_club_ad_offer_paused_ticket35',
          ]);
        anyPaused = Array.isArray(pauseRows) && pauseRows.some((r) => Number(r?.value || 0) >= 1);
      }
      if (!anyPaused) {
        await resolveOpenKingsClubAlerts(
          'KingsClubAdOfferNeedsReview',
          'Kings Club ad-offer circuit breaker conditions (pause switches, daily cap, and 5,000 reserve floor) are clear.',
          { promo_wallet: promoBal, today_auto_issued: todayAutoIssuedCount }
        );
      }
    }
  } catch (err) {
    log(`[kings-club-ad-offers] promo wallet balance check failed: ${err?.message || err}`);
  }

  return out;
}

export const DUPLICATE_ACCOUNT_DENIAL_REASONS = new Set(['duplicate_device', 'duplicate_identity']);

export function isDuplicateAccountDenial(offerOrResult) {
  if (!offerOrResult || typeof offerOrResult !== 'object') return false;
  const status = String(offerOrResult.status || '').toLowerCase();
  const reason = String(offerOrResult.reason || offerOrResult.holdReason || offerOrResult.hold_reason || '').toLowerCase();
  return status === 'declined' && DUPLICATE_ACCOUNT_DENIAL_REASONS.has(reason);
}

/**
 * Best-effort 1-to-1 Messenger notice from KingFish (OWNER_USER_ID) when a
 * player's free signup chips/ticket offer is auto-denied for sharing a device
 * or identity with another account. Appears inside the KingFish <-> player
 * thread so BOTH the player and Dan see it immediately in Messenger.
 * Idempotent: strictly once per player.
 */
export async function sendDuplicateAccountDenialMessengerNotice(
  supabase,
  { userId, offerType = 'chips25', reason = 'duplicate_device' } = {},
) {
  if (!supabase || !userId || userId === OWNER_USER_ID || typeof supabase.rpc !== 'function') {
    return { sent: false, reason: 'unavailable' };
  }
  const { data: convRes, error: convErr } = await supabase.rpc('fn_get_or_create_conversation', {
    p_user_id: OWNER_USER_ID,
    p_other_user_id: userId,
    p_context_entity_id: null,
    p_context_entity_type: null,
  });
  const convId = convRes?.conversation_id || null;
  if (convErr || !convId) return { sent: false, reason: 'no_conversation' };

  const { data: prior } = await supabase
    .from('social_messages')
    .select('id, content, media_metadata')
    .eq('conversation_id', convId)
    .eq('sender_id', OWNER_USER_ID)
    .order('created_at', { ascending: false })
    .limit(20);
  if (
    Array.isArray(prior)
    && prior.some(
      (m) => Boolean(m?.media_metadata?.kc_ad_offer_denial)
        || (typeof m?.content === 'string' && m.content.includes('not eligible for free chips')),
    )
  ) {
    return { sent: false, reason: 'already_notified', conversationId: convId };
  }

  const rewardCopy = offerType === 'ticket35'
    ? '35 Free Tournament Ticket'
    : '25 Free Chips bonus';
  const content = `Auto-Denied Free Bonus Notice: Your account was automatically denied the ${rewardCopy} because you already have another account on this device and are not eligible for free chips. Free signup promos are limited to one account per device.`;
  const { error: msgErr } = await supabase.from('social_messages').insert({
    conversation_id: convId,
    sender_id: OWNER_USER_ID,
    content,
    media_metadata: {
      kc_ad_offer_denial: reason || 'duplicate_device',
      offer_type: offerType,
      club_id: KINGS_CLUB_UUID,
    },
  });
  if (msgErr) return { sent: false, reason: 'insert_failed' };
  return { sent: true, conversationId: convId };
}

/**
 * Best-effort 1-to-1 welcome Messenger thread from KingFish (OWNER_USER_ID) when
 * a Facebook player's promo offer auto-issues, giving them a direct reload thread.
 * Idempotent: skips if KingFish has already messaged the player in that conversation.
 */
export async function openKingFishWelcomeThread(
  supabase,
  { userId, offerType = 'chips25', offerSource = null } = {},
) {
  if (!supabase || !userId || userId === OWNER_USER_ID || typeof supabase.rpc !== 'function') {
    return { sent: false, reason: 'unavailable' };
  }
  const { data: convRes, error: convErr } = await supabase.rpc('fn_get_or_create_conversation', {
    p_user_id: OWNER_USER_ID,
    p_other_user_id: userId,
    p_context_entity_id: null,
    p_context_entity_type: null,
  });
  const convId = convRes?.conversation_id || null;
  if (convErr || !convId) return { sent: false, reason: 'no_conversation' };

  const { data: prior } = await supabase
    .from('social_messages')
    .select('id')
    .eq('conversation_id', convId)
    .eq('sender_id', OWNER_USER_ID)
    .limit(1);
  if (Array.isArray(prior) && prior.length > 0) {
    return { sent: false, reason: 'already_messaged', conversationId: convId };
  }

  const rewardCopy = offerType === 'ticket35'
    ? '35 Free Tournament Ticket is ready in Cashier -> Tickets'
    : `${chips25OfferLabel(offerSource)} are live in your wallet`;
  const content = `Welcome to KINGS CLUB! Your ${rewardCopy}. Reply here anytime if you need help finding a table or want a reload. - Dan (KingFish)`;
  const { error: msgErr } = await supabase.from('social_messages').insert({
    conversation_id: convId,
    sender_id: OWNER_USER_ID,
    content,
  });
  if (msgErr) return { sent: false, reason: 'insert_failed' };
  return { sent: true, conversationId: convId };
}

/**
 * Build a hashed-PII Meta Lookalike Audience seed of high-intent Facebook players
 * who received their auto-issued promo and played at least `minHands` real hands.
 * Returns only SHA-256 hashes (zero plaintext PII).
 */
export async function buildHighIntentLookalikeSeed(
  supabase,
  { minHands = 10, limit = 500 } = {},
) {
  if (!supabase || typeof supabase.from !== 'function') return [];
  const cap = Math.max(1, Math.min(Number(limit) || 500, 1000));
  const { data: offers } = await supabase
    .from('club_invite_promo_offers')
    .select('user_id, offer_type, email_sha256, phone_sha256, claimed_at')
    .eq('status', 'auto_issued')
    .order('claimed_at', { ascending: false })
    .limit(cap);
  if (!Array.isArray(offers) || offers.length === 0) return [];

  const uids = [...new Set(offers.map((o) => o.user_id).filter(Boolean))];
  const handsByUid = new Map();
  for (let i = 0; i < uids.length; i += 100) {
    const batch = uids.slice(i, i + 100);
    const { data: profs } = await supabase
      .from('profiles')
      .select('id, total_hands_played')
      .in('id', batch)
      .gte('total_hands_played', minHands);
    for (const p of profs || []) {
      if (p?.id) handsByUid.set(p.id, Number(p.total_hands_played || 0));
    }
  }
  return offers
    .filter((o) => handsByUid.has(o.user_id) && (o.email_sha256 || o.phone_sha256))
    .map((o) => ({
      email_sha256: o.email_sha256 || null,
      phone_sha256: o.phone_sha256 || null,
      offer_type: o.offer_type,
      hands_played: handsByUid.get(o.user_id),
      claimed_at: o.claimed_at || null,
    }));
}
