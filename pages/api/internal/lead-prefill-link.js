/**
 * POST /api/internal/lead-prefill-link
 *
 * Mints a 7-day AES-256-GCM encrypted zero-PII signup prefill URL
 * (`https://smarter.poker/i/ZG9YGMZ?p=<ciphertext>`) for the owner's Mac Lead
 * Watcher so Facebook Instant Form leads land on Smarter.Poker with Name,
 * Email, and Phone already filled in — with zero PII in the URL or HTTP logs.
 *
 * Auth: `x-lead-key` header (32-128 chars), verified against
 * `smarter_private.lead_capture_keys` via `service_role`-only RPC
 * `public.fn_service_lead_key_ok`. Fails closed (401) on missing/invalid key.
 */
import { exactEmailPattern } from '../../../src/lib/security/exactEmailPattern.mjs';
import { latestSendTime } from '../../../src/lib/promoCampaigns/sendRules.mjs';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { getMetaServiceSupabase } from '../../../src/lib/meta/capiServer.mjs';
import { hashEmailForCrm } from '../../../src/lib/meta/conversionsApi.mjs';
import { hashPhoneForLeadMatch } from '../../../src/lib/meta/leadPhoneMatch.mjs';
import { buildLeadFollowupEmail } from '../../../src/lib/meta/leadAdsWebhook.mjs';
import { sendTransactionalEmail } from '../../../src/lib/email/transactionalEmail.mjs';
import { sealPrefillToken } from '../../../src/lib/signupPrefillToken.js';
import {
  autoRegisterObservedMetaAd,
  inferKingsClubAdOfferFromCampaign,
} from '../../../src/lib/acquisition/kingsClubAdOffers.mjs';

const INVITE_CODE_RE = /^[A-HJ-NP-Z2-9]{7}$/;
const DEFAULT_INVITE_CODE = 'ZG9YGMZ';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Allow', 'POST');

  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Method Not Allowed' });
  }
  if (!applyRateLimit(req, res, LIMITS.write)) return;

  const leadKey = typeof req.headers['x-lead-key'] === 'string' ? req.headers['x-lead-key'].trim() : '';
  if (leadKey.length < 32 || leadKey.length > 128) {
    return res.status(401).json({ ok: false, error: 'Unauthorized' });
  }

  const supabase = getMetaServiceSupabase();
  if (!supabase) {
    return res.status(503).json({ ok: false, error: 'Service unavailable' });
  }

  const { data: keyOk, error: keyErr } = await supabase.rpc('fn_service_lead_key_ok', { p_key: leadKey });
  if (keyErr || keyOk !== true) {
    return res.status(401).json({ ok: false, error: 'Unauthorized' });
  }

  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const rawCode = typeof body.inviteCode === 'string' ? body.inviteCode.trim().toUpperCase() : DEFAULT_INVITE_CODE;
  const inviteCode = INVITE_CODE_RE.test(rawCode) ? rawCode : DEFAULT_INVITE_CODE;
  let adName = typeof body.adName === 'string' && body.adName.trim() ? body.adName.trim().slice(0, 160) : null;
  const formName = typeof body.formName === 'string' && body.formName.trim() ? body.formName.trim().slice(0, 160) : null;
  const adIdTop = typeof body.adId === 'string' && body.adId.trim() ? body.adId.trim().slice(0, 64) : null;
  const formIdTop = typeof body.formId === 'string' && body.formId.trim() ? body.formId.trim().slice(0, 64) : null;
  let offerType = inferKingsClubAdOfferFromCampaign({
    offer: body.offer || body.offerType,
    adName: adName || '',
    formName: formName || '',
    utmCampaign: typeof body.utmCampaign === 'string' ? body.utmCampaign : '',
  });
  if ((!offerType || !adName) && (adIdTop || formIdTop)) {
    try {
      const lookupKeys = [adIdTop, formIdTop].filter(Boolean);
      const { data: mapped } = await supabase
        .from('club_invite_ad_offer_map')
        .select('offer_type, label')
        .in('ad_or_campaign_id', lookupKeys.slice(0, 4))
        .limit(1);
      if (Array.isArray(mapped) && mapped[0]) {
        if (!offerType && mapped[0].offer_type) {
          offerType = inferKingsClubAdOfferFromCampaign({ offer: mapped[0].offer_type }) || null;
        }
        if (!adName && typeof mapped[0].label === 'string' && mapped[0].label.trim()) {
          adName = mapped[0].label.trim().slice(0, 160);
        }
      }
    } catch { /* non-blocking map fallback */ }
  }
  // Every Meta Lead Ad defaults to 25 Promo Chips unless explicitly classified as ticket35 (Dan 2026-12-21).
  if (!offerType) {
    offerType = 'chips25';
  }
  // Auto-register newly observed Meta ad creatives from the Mac Lead Watcher intake
  // so no ad_id written to meta_lead_ads_intake falls out of club_invite_ad_offer_map.
  if (adIdTop && offerType) {
    await autoRegisterObservedMetaAd(supabase, {
      adId: adIdTop,
      offerType,
      label: adName || adIdTop,
    });
  }

  const rawLeadCandidateTop = body.leadgenId ?? body.leadgen_id ?? body.leadId;
  const rawLeadIdTop = (typeof rawLeadCandidateTop === 'string' || typeof rawLeadCandidateTop === 'number')
    ? String(rawLeadCandidateTop).trim()
    : '';
  const validLeadIdTop = /^[0-9]{5,32}$/.test(rawLeadIdTop) ? rawLeadIdTop : '';

  const prefillPayload = {
    firstName: typeof body.firstName === 'string' ? body.firstName : undefined,
    lastName: typeof body.lastName === 'string' ? body.lastName : undefined,
    fullName: typeof body.fullName === 'string' ? body.fullName : (typeof body.name === 'string' ? body.name : undefined),
    email: typeof body.email === 'string' ? body.email : undefined,
    phone: typeof body.phone === 'string' ? body.phone : undefined,
    offer: offerType || undefined,
    adId: adIdTop || undefined,
    formId: formIdTop || undefined,
    leadgenId: validLeadIdTop || undefined,
  };
  const token = sealPrefillToken(prefillPayload);

  if (!token) {
    return res.status(400).json({ ok: false, error: 'No valid lead details or signing key unavailable' });
  }

  const offerSuffix = offerType ? `&offer=${encodeURIComponent(offerType)}` : '';
  const url = `https://smarter.poker/i/${inviteCode}?p=${encodeURIComponent(token)}${offerSuffix}`;
  // Dedicated email-only link carries signed `emailProven: true` so clicking
  // from their own inbox auto-verifies email ownership (never minted for SMS).
  const emailToken = prefillPayload.email && prefillPayload.email.trim()
    ? sealPrefillToken({ ...prefillPayload, emailProven: true })
    : null;
  const emailUrl = emailToken
    ? `https://smarter.poker/i/${inviteCode}?p=${encodeURIComponent(emailToken)}${offerSuffix}`
    : url;
  let scheduledFollowups = 0;
  const followupErrors = [];

  // Persist sealed Route B prefill + phone_sha256 + ad attribution on meta_lead_ads_intake
  // AND idempotently schedule Day 1 (+24h) / Day 3 (+72h) encrypted ?p= follow-up emails
  // for unmatched leads handled by the Mac Lead Watcher.
  try {
    const cleanEmail = typeof body.email === 'string' ? body.email.trim() : '';
    const cleanPhone = typeof body.phone === 'string' ? body.phone.trim() : '';
    const rawFullName = typeof body.fullName === 'string' ? body.fullName.trim() : (typeof body.name === 'string' ? body.name.trim() : '');
    const nameParts = rawFullName.split(/\s+/).filter(Boolean);
    const firstName = (typeof body.firstName === 'string' && body.firstName.trim()) || nameParts[0] || '';
    const lastName = (typeof body.lastName === 'string' && body.lastName.trim()) || nameParts.slice(1).join(' ') || '';
    const phoneSha256 = hashPhoneForLeadMatch(cleanPhone);
    const emailSha256 = hashEmailForCrm(cleanEmail);
    const rawLeadCandidate = body.leadgenId ?? body.leadgen_id ?? body.leadId;
    const rawLeadId = (typeof rawLeadCandidate === 'string' || typeof rawLeadCandidate === 'number')
      ? String(rawLeadCandidate).trim()
      : '';
    const adId = typeof body.adId === 'string' && body.adId.trim() ? body.adId.trim().slice(0, 64) : null;
    const adgroupId = typeof body.adgroupId === 'string' && body.adgroupId.trim() ? body.adgroupId.trim().slice(0, 64) : null;
    const formId = typeof body.formId === 'string' && body.formId.trim() ? body.formId.trim().slice(0, 64) : null;
    const pageId = typeof body.pageId === 'string' && body.pageId.trim() ? body.pageId.trim().slice(0, 64) : null;

    let targetLeadRow = null;
    if (phoneSha256 || emailSha256) {
      if (rawLeadId && /^[0-9]{5,32}$/.test(rawLeadId)) {
        const { data: existing } = await supabase
          .from('meta_lead_ads_intake')
          .select('leadgen_id, matched_user_id, followup_24h_email_id, followup_72h_email_id')
          .eq('leadgen_id', rawLeadId)
          .maybeSingle();
        const { error: upsErr } = await supabase.from('meta_lead_ads_intake').upsert({
          leadgen_id: rawLeadId,
          ...(emailSha256 ? { email_sha256: emailSha256 } : {}),
          ...(phoneSha256 ? { phone_sha256: phoneSha256 } : {}),
          ...(adId ? { ad_id: adId } : {}),
          ...(adgroupId ? { adgroup_id: adgroupId } : {}),
          ...(formId ? { form_id: formId } : {}),
          ...(pageId ? { page_id: pageId } : {}),
          ...(adName ? { ad_name: adName } : {}),
          ...(offerType ? { offer_type: offerType } : {}),
          encrypted_prefill: token,
          ...(firstName ? { first_name: firstName.slice(0, 64) } : {}),
        }, { onConflict: 'leadgen_id' });
        if (upsErr) console.warn('[lead-prefill-link] meta_lead_ads_intake upsert failed:', upsErr.message);
        targetLeadRow = existing || { leadgen_id: rawLeadId, matched_user_id: null, followup_24h_email_id: null, followup_72h_email_id: null };
      } else if (emailSha256) {
        const { data: latest } = await supabase
          .from('meta_lead_ads_intake')
          .select('leadgen_id, matched_user_id, followup_24h_email_id, followup_72h_email_id')
          .eq('email_sha256', emailSha256)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle();
        if (latest?.leadgen_id) {
          const { data: updRows, error: updErr } = await supabase.from('meta_lead_ads_intake').update({
            ...(phoneSha256 ? { phone_sha256: phoneSha256 } : {}),
            ...(adId ? { ad_id: adId } : {}),
            ...(adgroupId ? { adgroup_id: adgroupId } : {}),
            ...(formId ? { form_id: formId } : {}),
            ...(pageId ? { page_id: pageId } : {}),
            ...(adName ? { ad_name: adName } : {}),
            ...(offerType ? { offer_type: offerType } : {}),
            encrypted_prefill: token,
          }).eq('leadgen_id', latest.leadgen_id).select('leadgen_id');
          if (updErr || !updRows?.length) {
            console.warn('[lead-prefill-link] meta_lead_ads_intake update failed:', updErr?.message || 'no_rows');
          }
          targetLeadRow = latest;
        }
      }
    }

    // Close fast 1-click Thank-You-button signup race: if the player already created
    // their Smarter.Poker account before the Mac watcher synced this lead, backfill
    // matched_user_id on meta_lead_ads_intake immediately so per-ad attribution never drops.
    if (targetLeadRow?.leadgen_id && !targetLeadRow.matched_user_id && cleanEmail) {
      try {
        const { data: existingProf } = await supabase
          .from('profiles')
          .select('id')
          .ilike('email', exactEmailPattern(cleanEmail))
          .limit(1)
          .maybeSingle();
        if (existingProf?.id) {
          const { error: matchErr } = await supabase
            .from('meta_lead_ads_intake')
            .update({ matched_user_id: existingProf.id, matched_at: new Date().toISOString() })
            .eq('leadgen_id', targetLeadRow.leadgen_id)
            .is('matched_user_id', null);
          if (!matchErr) {
            targetLeadRow = { ...targetLeadRow, matched_user_id: existingProf.id };
          }
        }
      } catch { /* non-blocking fast-signup attribution backfill */ }
    }

    let followupEligible = Boolean(
      body.skipFollowups !== true
      && cleanEmail
      && targetLeadRow?.leadgen_id
      && !targetLeadRow.matched_user_id
    );
    if (followupEligible && typeof supabase.rpc === 'function') {
      const { data: elig, error: eligErr } = await supabase.rpc('fn_service_lead_followup_eligible', {
        p_lead_id: targetLeadRow.leadgen_id,
        p_email: cleanEmail,
      });
      if (eligErr || !elig || elig.eligible !== true) {
        followupEligible = false;
        if (eligErr) {
          console.warn('[lead-prefill-link] fn_service_lead_followup_eligible failed (fail-closed):', eligErr.message);
        }
      }
    }

    if (followupEligible) {
      const nowMs = Date.now();
      const fuPatch = {};
      if (!targetLeadRow.followup_24h_email_id) {
        const d1 = buildLeadFollowupEmail({
          day: 1,
          firstName,
          lastName,
          email: cleanEmail,
          phone: cleanPhone,
          leadgenId: targetLeadRow.leadgen_id,
          inviteCode,
          signupUrlOverride: emailUrl,
          offerType: offerType || '',
        });
        const d1Res = await sendTransactionalEmail({
          to: cleanEmail,
          subject: d1.subject,
          html: d1.html,
          text: d1.text,
          idempotencyKey: d1.idempotencyKey,
          scheduledAt: latestSendTime(nowMs + 24 * 60 * 60 * 1000).toISOString(),
          retryOn429: true,
        });
        if (d1Res.ok && d1Res.id) {
          fuPatch.followup_24h_email_id = d1Res.id;
          scheduledFollowups += 1;
        } else {
          followupErrors.push(`d1:${d1Res.error || 'unknown'}`);
          console.warn('[lead-prefill-link] Day 1 follow-up scheduling failed:', d1Res.error, d1Res.detail || '');
        }
      }
      if (!targetLeadRow.followup_72h_email_id) {
        const d3 = buildLeadFollowupEmail({
          day: 3,
          firstName,
          lastName,
          email: cleanEmail,
          phone: cleanPhone,
          leadgenId: targetLeadRow.leadgen_id,
          inviteCode,
          signupUrlOverride: emailUrl,
          offerType: offerType || '',
        });
        const d3Res = await sendTransactionalEmail({
          to: cleanEmail,
          subject: d3.subject,
          html: d3.html,
          text: d3.text,
          idempotencyKey: d3.idempotencyKey,
          scheduledAt: latestSendTime(nowMs + 71 * 60 * 60 * 1000).toISOString(),
          retryOn429: true,
        });
        if (d3Res.ok && d3Res.id) {
          fuPatch.followup_72h_email_id = d3Res.id;
          scheduledFollowups += 1;
        } else {
          followupErrors.push(`d3:${d3Res.error || 'unknown'}`);
          console.warn('[lead-prefill-link] Day 3 follow-up scheduling failed:', d3Res.error, d3Res.detail || '');
        }
      }
      if (Object.keys(fuPatch).length > 0) {
        const { data: fuRows, error: fuErr } = await supabase
          .from('meta_lead_ads_intake')
          .update(fuPatch)
          .eq('leadgen_id', targetLeadRow.leadgen_id)
          .select('leadgen_id');
        if (fuErr || !fuRows?.length) {
          console.warn('[lead-prefill-link] follow-up ID persistence failed:', fuErr?.message || 'no_rows');
        }
      }
    }
  } catch (err) {
    console.warn('[lead-prefill-link] Route B persistence/follow-up threw:', err?.message || err);
  }

  return res.status(200).json({
    ok: true,
    inviteCode,
    offerType: offerType || null,
    url,
    ...(emailToken ? { emailUrl } : {}),
    scheduledFollowups,
    ...(followupErrors.length > 0 ? { followupErrors } : {}),
  });
}
