/**
 * Server-Side Kings Club Ad Offer Seeding, Auto-Payout & 30-Day Expiry Runner.
 *
 * Coordinates with Postgres `fn_claim_kings_club_ad_offer` and
 * `fn_expire_kings_club_ad_promo_tickets` (migration 20261220180500):
 *   - Seeds the player's first-touch ad offer (`chips25` | `ticket35`) into
 *     `public.club_invite_promo_offers` (also recovering offer_type from
 *     `meta_lead_ads_intake` when Facebook's Thank You button stripped params).
 *   - Attempts atomic auto-payout from Midway Union promo wallet once the player
 *     has BOTH verified phone AND verified email + real Poker Alias + Kings Club join.
 *   - Sends branded confirmation email to the player on payout and concise
 *     owner notification to Dan on auto-payout, daily cap (50/day), or manual review.
 *   - Runs hourly 30-day unused ticket expiration sweep + verified-pending retry.
 */

import { sendTransactionalEmail } from '../email/transactionalEmail.mjs';
import { hashEmailForCrm } from '../meta/conversionsApi.mjs';
import { hashPhoneForLeadMatch } from '../meta/leadPhoneMatch.mjs';
import {
  KINGS_CLUB_AD_OFFER_DAILY_CAP,
  describeKingsClubAdOffer,
  inferKingsClubAdOfferFromCampaign,
  normalizeKingsClubAdOffer,
} from './kingsClubAdOffers.mjs';

export const KINGS_CLUB_UUID = 'a41434bb-8d0c-400a-8f0d-e8b3d65afed4';
export const MIDWAY_UNION_UUID = 'fade0000-0000-0000-0000-000000000001';
export const OWNER_USER_ID = '47965354-0e56-43ef-931c-ddaab82af765';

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

/**
 * Look up a player's bound Kings Club ad offer across all authoritative sources
 * in strict priority order:
 *   1. Existing `club_invite_promo_offers` row (first offer wins)
 *   2. Explicit offer parameter / signed `app_metadata.signup_referral.adOffer`
 *   3. `user_metadata.club_invite_offer`
 *   4. `club_invite_ticket_queue.offer_type`
 *   5. Matched `meta_lead_ads_intake` row (by matched_user_id, phone_sha256, or email_sha256)
 */
export async function resolveUserKingsClubAdOffer(
  supabase,
  { userId, explicitOffer = null, email = '', phone = '', utmCampaign = '', utmContent = '' } = {},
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
  let adId = null;
  let formId = null;
  let resolvedCampaign = cleanShort(utmCampaign, 120) || null;
  let offerSource = offerType ? 'explicit_param' : null;
  let resolvedEmail = cleanShort(email, 254);

  if (!offerType && typeof supabase.auth?.admin?.getUserById === 'function') {
    try {
      const { data: authRes } = await supabase.auth.admin.getUserById(userId);
      const u = authRes?.user;
      if (u) {
        if (!resolvedEmail && typeof u.email === 'string') resolvedEmail = u.email.trim();
        const appRef = u.app_metadata?.signup_referral;
        const metaOffer = normalizeKingsClubAdOffer(appRef?.adOffer || u.user_metadata?.club_invite_offer);
        if (metaOffer) {
          offerType = metaOffer;
          offerSource = appRef?.adOffer ? 'signed_referral' : 'user_metadata';
          inviteCode = cleanShort(appRef?.code || u.user_metadata?.club_invite_code || 'ZG9YGMZ', 24).toUpperCase() || 'ZG9YGMZ';
          adId = cleanShort(appRef?.adId || u.user_metadata?.club_invite_ad_id, 64) || null;
          formId = cleanShort(appRef?.formId || u.user_metadata?.club_invite_form_id, 64) || null;
        }
        if (!offerType) {
          const inferredMeta = inferKingsClubAdOfferFromCampaign({
            utmCampaign: u.user_metadata?.acquisition_utm_campaign || resolvedCampaign,
            utmContent: u.user_metadata?.acquisition_utm_content || utmContent,
          });
          if (inferredMeta) {
            offerType = inferredMeta;
            offerSource = 'utm_campaign';
            resolvedCampaign = cleanShort(u.user_metadata?.acquisition_utm_campaign || resolvedCampaign, 120) || null;
          }
        }
      }
    } catch { /* non-blocking auth read */ }
  }

  if (!offerType) {
    try {
      const { data: qRow } = await supabase
        .from('club_invite_ticket_queue')
        .select('offer_type, invite_code, utm_campaign, utm_content')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      const qOffer = normalizeKingsClubAdOffer(qRow?.offer_type)
        || inferKingsClubAdOfferFromCampaign({ utmCampaign: qRow?.utm_campaign, utmContent: qRow?.utm_content });
      if (qOffer) {
        offerType = qOffer;
        inviteCode = cleanShort(qRow?.invite_code || inviteCode, 24).toUpperCase() || 'ZG9YGMZ';
        resolvedCampaign = cleanShort(qRow?.utm_campaign || resolvedCampaign, 120) || null;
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
          .select('offer_type, ad_name, ad_id, form_id')
          .eq('phone_sha256', phoneSha)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle();
        if (byPhone) leadRow = byPhone;
      }

      if (!leadRow && emailSha) {
        const { data: byEmail } = await supabase
          .from('meta_lead_ads_intake')
          .select('offer_type, ad_name, ad_id, form_id')
          .eq('email_sha256', emailSha)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle();
        if (byEmail) leadRow = byEmail;
      }

      if (leadRow) {
        const inferredLead = normalizeKingsClubAdOffer(leadRow.offer_type)
          || inferKingsClubAdOfferFromCampaign({ adName: leadRow.ad_name });
        if (inferredLead) {
          offerType = inferredLead;
          adId = cleanShort(leadRow.ad_id, 64) || adId;
          formId = cleanShort(leadRow.form_id, 64) || formId;
          offerSource = 'meta_lead_intake';
        }
      }
    } catch { /* non-blocking lead intake fallback */ }
  }

  if (!offerType) {
    const fallbackUtm = inferKingsClubAdOfferFromCampaign({ utmCampaign: resolvedCampaign, utmContent });
    if (fallbackUtm) {
      offerType = fallbackUtm;
      offerSource = 'utm_fallback';
    }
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
  } = {},
) {
  if (!supabase || !userId) return { seeded: false, offerType: null };

  const resolved = await resolveUserKingsClubAdOffer(supabase, {
    userId,
    explicitOffer: offerType,
    email,
    phone,
    utmCampaign,
    utmContent,
  });

  if (!resolved?.offerType) return { seeded: false, offerType: null };

  const canonical = describeKingsClubAdOffer(resolved.offerType);
  if (!canonical) return { seeded: false, offerType: null };

  const cleanCode = cleanShort(inviteCode || resolved.inviteCode || 'ZG9YGMZ', 24).toUpperCase() || 'ZG9YGMZ';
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
        ad_id: cleanShort(adId || resolved.adId, 64) || null,
        form_id: cleanShort(formId || resolved.formId, 64) || null,
        utm_campaign: cleanShort(utmCampaign || resolved.utmCampaign, 120) || null,
        offer_source: cleanShort(offerSource || resolved.offerSource, 64) || null,
      },
      { onConflict: 'user_id', ignoreDuplicates: true },
    );
  } catch { /* non-blocking seed */ }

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

export function buildAutoPayoutConfirmationEmail({ offerType, username = '', expiresAt = null }) {
  const offer = describeKingsClubAdOffer(offerType);
  if (!offer) return null;
  const alias = cleanShort(username, 40) || 'Player';
  const playUrl = offer.key === 'ticket35'
    ? `https://smarter.poker/hub/club-arena/clubs/${KINGS_CLUB_UUID}/cashier?tab=tickets`
    : 'https://smarter.poker/hub/club-arena/?welcome=chips';

  if (offer.key === 'chips25') {
    const subject = 'Your 25 Free Bankroll Builder Chips Are In KINGS CLUB!';
    const text = [
      `Hey ${alias},`,
      '',
      'Both your phone and email are verified, and your 25 Free Bankroll Builder Chips have been automatically added to your KINGS CLUB wallet!',
      '',
      `Open KINGS CLUB and start playing: ${playUrl}`,
      '',
      'Good luck at the tables,',
      'Dan (KingFish) & The Smarter.Poker Team',
    ].join('\n');
    const html = `<!DOCTYPE html><html><body style="margin:0;padding:24px;background:#0b0f17;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;color:#e8eef7;">
<div style="max-width:520px;margin:0 auto;background:#121a26;border:1px solid #223047;border-radius:12px;padding:28px;">
<h1 style="margin:0 0 12px;font-size:22px;color:#ffffff;">25 Free Chips Added To KINGS CLUB</h1>
<p style="margin:0 0 14px;font-size:15px;line-height:1.5;">Hey ${escapeHtml(alias)}, both your phone and email are verified and your <strong>25 Free Bankroll Builder Chips</strong> are ready in your KINGS CLUB wallet.</p>
<p style="margin:0 0 20px;"><a href="${playUrl}" style="display:inline-block;background:#10b981;color:#052e16;text-decoration:none;font-weight:700;padding:12px 22px;border-radius:8px;">Open KINGS CLUB Tables</a></p>
<p style="margin:0;font-size:12px;color:#8fa3bf;">Good luck at the tables - Dan (KingFish) &amp; Smarter.Poker</p>
</div></body></html>`;
    return { subject, text, html };
  }

  const expiryText = expiresAt
    ? new Date(expiresAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'America/Chicago' })
    : '30 days from today';
  const subject = 'Your 35 Free KINGS CLUB Tournament Ticket Is Ready!';
  const text = [
    `Hey ${alias},`,
    '',
    'Both your phone and email are verified, and your 35 Free Tournament Ticket has been automatically added to your KINGS CLUB Cashier under Tickets!',
    '',
    `Use it to enter any 35-chip KINGS CLUB tournament before ${expiryText} (valid for 30 days).`,
    '',
    `View your ticket now: ${playUrl}`,
    '',
    'Good luck at the tables,',
    'Dan (KingFish) & The Smarter.Poker Team',
  ].join('\n');
  const html = `<!DOCTYPE html><html><body style="margin:0;padding:24px;background:#0b0f17;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;color:#e8eef7;">
<div style="max-width:520px;margin:0 auto;background:#121a26;border:1px solid #223047;border-radius:12px;padding:28px;">
<h1 style="margin:0 0 12px;font-size:22px;color:#ffffff;">35 Tournament Ticket Added To KINGS CLUB</h1>
<p style="margin:0 0 14px;font-size:15px;line-height:1.5;">Hey ${escapeHtml(alias)}, both your phone and email are verified and your <strong>35 Free Tournament Ticket</strong> is waiting in your KINGS CLUB Cashier under Tickets.</p>
<p style="margin:0 0 16px;font-size:14px;line-height:1.5;color:#cbd5e1;">Use it to enter any 35-chip tournament before <strong>${escapeHtml(expiryText)}</strong> (valid 30 days).</p>
<p style="margin:0 0 20px;"><a href="${playUrl}" style="display:inline-block;background:#f59e0b;color:#1f1300;text-decoration:none;font-weight:700;padding:12px 22px;border-radius:8px;">View My 35 Ticket In Cashier</a></p>
<p style="margin:0;font-size:12px;color:#8fa3bf;">Good luck at the tables - Dan (KingFish) &amp; Smarter.Poker</p>
</div></body></html>`;
  return { subject, text, html };
}

/**
 * Attempt atomic auto-payout of a player's bound Kings Club ad offer
 * (`chips25` or `ticket35`) from the Midway Union promo wallet.
 *
 * Safe to call repeatedly from verify-otp, email/verify, admin override, or cron.
 */
export async function attemptKingsClubAdOfferAutoPayout(
  supabase,
  {
    userId,
    explicitOffer = null,
    email = '',
    phone = '',
    deviceId = null,
    adminOverride = false,
    sendEmail = sendTransactionalEmail,
    notifyOwner = null,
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

  const { data, error } = await supabase.rpc('fn_claim_kings_club_ad_offer', {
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

  if (error) {
    return { attempted: true, success: false, status: 'rpc_error', error: error.message, offerType: resolved.offerType };
  }

  const status = data?.status || 'unknown';
  const offerType = normalizeKingsClubAdOffer(data?.offer_type) || resolved.offerType;
  const offer = describeKingsClubAdOffer(offerType);

  // Send confirmation email + concise owner notice on fresh auto-payout.
  if (data?.success === true && status === 'auto_issued' && data?.replayed !== true) {
    let playerEmail = cleanShort(email, 254);
    let username = '';
    try {
      const [{ data: prof }, authLookup] = await Promise.all([
        supabase.from('profiles').select('username').eq('id', userId).maybeSingle(),
        playerEmail || typeof supabase.auth?.admin?.getUserById !== 'function'
          ? Promise.resolve({ data: null })
          : supabase.auth.admin.getUserById(userId).catch(() => ({ data: null })),
      ]);
      username = prof?.username || '';
      if (!playerEmail && authLookup?.data?.user?.email) {
        playerEmail = authLookup.data.user.email.trim();
      }
    } catch { /* non-blocking lookup */ }

    if (playerEmail && typeof sendEmail === 'function') {
      try {
        const msg = buildAutoPayoutConfirmationEmail({
          offerType,
          username,
          expiresAt: data?.expires_at || null,
        });
        if (msg) {
          await sendEmail({
            to: playerEmail,
            subject: msg.subject,
            html: msg.html,
            text: msg.text,
            idempotencyKey: `kc-ad-offer-paid:${userId}:${offerType}`,
          });
        }
      } catch { /* non-blocking confirmation email */ }
    }

    if (typeof notifyOwner === 'function') {
      try {
        const capInfo = `${Number(data?.today_count || 1)}/${Number(data?.daily_cap || KINGS_CLUB_AD_OFFER_DAILY_CAP)}`;
        await notifyOwner({
          userId: OWNER_USER_ID,
          title: `Auto-Issued ${offer?.shortLabel || offerType} To ${username || 'New Player'}`,
          body: `${username || 'New Player'} Verified Phone & Email In KINGS CLUB. ${offer?.label || offerType} Paid From Midway Union Promo Wallet (${capInfo} Daily Cap).`,
          url: '/admin/signup-health',
          tag: `kc_ad_offer_paid:${userId}:${offerType}`,
          data: {
            source: 'kings_club_ad_offer_autopayout',
            player_user_id: userId,
            offer_type: offerType,
            amount: data?.amount || offer?.amount || 0,
            ticket_id: data?.ticket_id || null,
            transaction_id: data?.transaction_id || null,
          },
        });
      } catch { /* non-blocking owner notice */ }
    }
  } else if (
    typeof notifyOwner === 'function'
    && (status === 'daily_cap_reached' || status === 'insufficient_promo_balance')
  ) {
    try {
      const todayKey = new Date().toISOString().slice(0, 10);
      await notifyOwner({
        userId: OWNER_USER_ID,
        title: status === 'daily_cap_reached'
          ? 'Kings Club Auto-Payout Daily Cap Reached'
          : 'Midway Union Promo Wallet Low For Auto-Payout',
        body: status === 'daily_cap_reached'
          ? `Reached ${data?.today_count || KINGS_CLUB_AD_OFFER_DAILY_CAP}/${data?.daily_cap || KINGS_CLUB_AD_OFFER_DAILY_CAP} Auto-Payouts Today. New Signups Are Queued For Manual Review In /admin/signup-health.`
          : 'Midway Union Promo Wallet Balance Is Too Low To Auto-Issue Kings Club Ad Offers. Top Up Promo Wallet Or Review Queue.',
        url: '/admin/signup-health',
        tag: `kc_ad_offer_breaker:${status}:${todayKey}`,
        data: { source: 'kings_club_ad_offer_breaker', status, offer_type: offerType },
      });
    } catch { /* non-blocking breaker alert */ }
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
  };
}

/**
 * Hourly cron job step (rides existing /api/cron/signup-welcome-back):
 *   1. Expires any unused 35-chip promo tickets past their 30-day window and
 *      atomically returns the 35 chips to Midway Union promo_wallet.
 *   2. Retries pending verified offers (e.g. player verified before joining club
 *      or during a brief maintenance freeze).
 */
export async function runKingsClubAdOfferSweep(
  supabase,
  { sendEmail = sendTransactionalEmail, notifyOwner = null, limit = 50, log = () => {} } = {},
) {
  const out = { expiredCount: 0, expireFailedCount: 0, retriedCount: 0, paidCount: 0 };
  if (!supabase || typeof supabase.rpc !== 'function') return out;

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

  try {
    const { data: pendingRows } = await supabase
      .from('club_invite_promo_offers')
      .select('user_id, offer_type')
      .eq('status', 'pending')
      .order('created_at', { ascending: true })
      .limit(Math.max(1, Math.min(Number(limit) || 50, 50)));

    if (Array.isArray(pendingRows) && pendingRows.length > 0) {
      const userIds = [...new Set(pendingRows.map((r) => r.user_id).filter(Boolean))];
      const verifiedSet = new Set();
      for (let i = 0; i < userIds.length; i += 50) {
        const batch = userIds.slice(i, i + 50);
        const { data: profs } = await supabase
          .from('profiles')
          .select('id, phone_verified, email_verified')
          .in('id', batch);
        for (const p of profs || []) {
          if (p?.id && p.phone_verified === true && p.email_verified === true) {
            verifiedSet.add(p.id);
          }
        }
      }

      for (const row of pendingRows) {
        if (!verifiedSet.has(row.user_id)) continue;
        out.retriedCount += 1;
        const res = await attemptKingsClubAdOfferAutoPayout(supabase, {
          userId: row.user_id,
          explicitOffer: row.offer_type,
          sendEmail,
          notifyOwner,
        });
        if (res?.success && res?.status === 'auto_issued' && !res?.replayed) {
          out.paidCount += 1;
        }
      }
    }
  } catch (err) {
    log(`[kings-club-ad-offers] pending retry failed: ${err?.message || err}`);
  }

  return out;
}
