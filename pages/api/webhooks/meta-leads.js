/**
 * GET & POST /api/webhooks/meta-leads
 *
 * Meta Lead Ads webhook receiver for `Smarter Poker Lead Alerts` (App 3097921623904863).
 *
 * - GET: handles Meta webhook subscription verification (`hub.verify_token`
 *   compared in constant time against `META_LEADS_VERIFY_TOKEN`).
 * - POST: verifies `X-Hub-Signature-256` in constant time strictly against
 *   `META_LEADS_APP_SECRET` (fail-closed 503/401; never falls back to Website
 *   Login App `FACEBOOK_APP_SECRET`),
 *   fetches lead fields via Graph API v25.0 when `META_LEADS_ACCESS_TOKEN` is
 *   configured, stores `email_sha256 -> leadgen_id` in `public.meta_lead_ads_intake`
 *   (Meta Conversions API for CRM matching on signup), and fires an idempotent
 *   instant abandoned-lead recovery email via Resend.
 */
import { latestSendTime } from '../../../src/lib/promoCampaigns/sendRules.mjs';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { getMetaServiceSupabase } from '../../../src/lib/meta/capiServer.mjs';
import { hashEmailForCrm } from '../../../src/lib/meta/conversionsApi.mjs';
import { hashPhoneForLeadMatch } from '../../../src/lib/meta/leadPhoneMatch.mjs';
import { sendTransactionalEmail } from '../../../src/lib/email/transactionalEmail.mjs';
import { sealPrefillToken } from '../../../src/lib/signupPrefillToken.js';
import { inferKingsClubAdOfferFromCampaign } from '../../../src/lib/acquisition/kingsClubAdOffers.mjs';
import {
  buildLeadFollowupEmail,
  buildLeadRecoveryEmail,
  extractLeadgenEvents,
  fetchLeadDetailsFromGraph,
  parseLeadFieldData,
  verifyMetaHubSignature256,
  verifyMetaWebhookChallenge,
} from '../../../src/lib/meta/leadAdsWebhook.mjs';

export const config = {
  api: {
    bodyParser: false,
  },
};

async function readRawBody(req, maxBytes = 256 * 1024) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > maxBytes) throw new Error('Payload too large');
    chunks.push(buf);
  }
  return Buffer.concat(chunks);
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Allow', 'GET, POST');

  if (req.method === 'GET') {
    const check = verifyMetaWebhookChallenge(req.query, process.env.META_LEADS_VERIFY_TOKEN || '');
    if (!check.ok) {
      return res.status(check.status).json({ error: check.error });
    }
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    return res.status(200).send(check.challenge);
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }
  if (!applyRateLimit(req, res, LIMITS.write)) return;

  // Strictly require META_LEADS_APP_SECRET (App 3097921623904863). Never fall
  // back to FACEBOOK_APP_SECRET (Website Login App 838993589254717).
  const secret = String(process.env.META_LEADS_APP_SECRET || '').trim();
  if (!secret) {
    return res.status(503).json({ error: 'Meta Leads webhook is not configured.' });
  }

  let rawBody;
  try {
    rawBody = await readRawBody(req);
  } catch {
    return res.status(413).json({ error: 'Payload too large.' });
  }

  const sigCheck = verifyMetaHubSignature256(
    rawBody,
    req.headers['x-hub-signature-256'] || '',
    secret
  );
  if (!sigCheck.ok) {
    return res.status(401).json({ error: 'Invalid Meta webhook signature.' });
  }

  let payload;
  try {
    payload = JSON.parse(rawBody.toString('utf8'));
  } catch {
    return res.status(400).json({ error: 'Malformed JSON body.' });
  }

  const events = extractLeadgenEvents(payload);
  const supabase = getMetaServiceSupabase();
  const graphToken = (process.env.META_LEADS_ACCESS_TOKEN || process.env.META_LEADS_PAGE_ACCESS_TOKEN || '').trim();
  const defaultInviteCode = (process.env.META_LEADS_DEFAULT_INVITE_CODE || '').trim().toUpperCase();
  const defaultClubName = (process.env.META_LEADS_DEFAULT_CLUB_NAME || '').trim();
  const defaultHostName = (process.env.META_LEADS_DEFAULT_HOST_NAME || '').trim();
  let processed = 0;
  let emailed = 0;
  let scheduledFollowups = 0;

  for (const evt of events) {
    let fieldData = evt.fieldData;
    let adName = typeof evt.adName === 'string' && evt.adName.trim() ? evt.adName.trim().slice(0, 160) : null;
    let adId = evt.adId || null;
    let adgroupId = evt.adgroupId || null;
    let formId = evt.formId || null;
    if ((!fieldData || !adName) && graphToken) {
      const details = await fetchLeadDetailsFromGraph(evt.leadgenId, graphToken);
      if (!fieldData && details && Array.isArray(details.field_data)) {
        fieldData = details.field_data;
      }
      if (!adName && typeof details?.ad_name === 'string' && details.ad_name.trim()) {
        adName = details.ad_name.trim().slice(0, 160);
      }
      if (!adId && details?.ad_id) adId = String(details.ad_id).trim().slice(0, 64);
      if (!adgroupId && details?.adgroup_id) adgroupId = String(details.adgroup_id).trim().slice(0, 64);
      if (!formId && details?.form_id) formId = String(details.form_id).trim().slice(0, 64);
    }
    const { email, firstName, lastName, fullName, phone } = parseLeadFieldData(fieldData);
    const emailSha256 = hashEmailForCrm(email);
    const phoneSha256 = hashPhoneForLeadMatch(phone);
    if (!emailSha256 && !phoneSha256) continue;
    let offerType = inferKingsClubAdOfferFromCampaign({ adName: adName || '' });
    if ((!offerType || !adName) && supabase && (adId || formId)) {
      try {
        const keys = [adId, formId].filter(Boolean);
        const { data: mapped } = await supabase
          .from('club_invite_ad_offer_map')
          .select('offer_type, label')
          .in('ad_or_campaign_id', keys.slice(0, 4))
          .limit(1);
        if (Array.isArray(mapped) && mapped[0]) {
          if (!offerType && mapped[0].offer_type) {
            offerType = inferKingsClubAdOfferFromCampaign({ offer: mapped[0].offer_type }) || null;
          }
          if (!adName && typeof mapped[0].label === 'string' && mapped[0].label.trim()) {
            adName = mapped[0].label.trim().slice(0, 160);
          }
        }
      } catch { /* non-blocking ad_offer_map fallback */ }
    }
    // Every Meta Lead Ad defaults to 25 Promo Chips unless explicitly classified as ticket35 (Dan 2026-12-21).
    if (!offerType) {
      offerType = 'chips25';
    }
    // Auto-register newly observed Meta ad creatives (e.g. duplicated "... - Copy" ads)
    // in club_invite_ad_offer_map without overwriting explicit operator mappings.
    if (supabase && adId && (offerType === 'chips25' || offerType === 'ticket35')) {
      try {
        await supabase
          .from('club_invite_ad_offer_map')
          .upsert(
            {
              ad_or_campaign_id: adId,
              offer_type: offerType,
              label: (adName || adId).slice(0, 160),
              source: 'auto_inferred',
            },
            { onConflict: 'ad_or_campaign_id', ignoreDuplicates: true }
          );
      } catch { /* non-blocking ad_offer_map auto-registration */ }
    }
    const prefillBase = {
      firstName,
      lastName,
      fullName,
      email,
      phone,
      offer: offerType || undefined,
      adId: adId || undefined,
      formId: formId || undefined,
      leadgenId: evt.leadgenId,
    };
    // Stored in meta_lead_ads_intake.encrypted_prefill without emailProven so
    // Route B phone-number lookup never auto-verifies an unproven email inbox.
    const prefillToken = sealPrefillToken(prefillBase);
    // Minted strictly for links delivered inside the lead's own email inbox.
    const emailPrefillToken = email
      ? sealPrefillToken({ ...prefillBase, emailProven: true })
      : null;

    let alreadyEmailed = false;
    let welcomeClaimed = false;
    let ineligibleForFollowups = false;
    let existingFollowup24h = null;
    let existingFollowup72h = null;
    let alreadyMatched = false;
    if (supabase) {
      const { data: existing, error: selErr } = await supabase
        .from('meta_lead_ads_intake')
        .select('leadgen_id, welcome_email_sent_at, matched_user_id, followup_24h_email_id, followup_72h_email_id, phone_sha256, encrypted_prefill, ad_id, form_id, ad_name, offer_type')
        .eq('leadgen_id', evt.leadgenId)
        .maybeSingle();
      if (selErr) {
        console.warn('[meta-leads] meta_lead_ads_intake lookup failed:', selErr.message);
      }

      if (existing) {
        alreadyEmailed = Boolean(existing.welcome_email_sent_at);
        existingFollowup24h = existing.followup_24h_email_id || null;
        existingFollowup72h = existing.followup_72h_email_id || null;
        alreadyMatched = Boolean(existing.matched_user_id);
        const backfillPatch = {};
        if (phoneSha256 && !existing.phone_sha256) backfillPatch.phone_sha256 = phoneSha256;
        if (prefillToken && !existing.encrypted_prefill) backfillPatch.encrypted_prefill = prefillToken;
        if (adId && !existing.ad_id) backfillPatch.ad_id = adId;
        if (formId && !existing.form_id) backfillPatch.form_id = formId;
        if (adName && !existing.ad_name) backfillPatch.ad_name = adName;
        if (offerType && !existing.offer_type) backfillPatch.offer_type = offerType;
        if (Object.keys(backfillPatch).length > 0) {
          const { data: updRows, error: updErr } = await supabase
            .from('meta_lead_ads_intake')
            .update(backfillPatch)
            .eq('leadgen_id', evt.leadgenId)
            .select('leadgen_id');
          if (updErr || !updRows?.length) {
            console.warn('[meta-leads] meta_lead_ads_intake backfill failed:', updErr?.message || 'no_rows');
          }
        }
      } else {
        const { error: insErr } = await supabase.from('meta_lead_ads_intake').insert({
          leadgen_id: evt.leadgenId,
          page_id: evt.pageId,
          form_id: formId,
          ad_id: adId,
          adgroup_id: adgroupId,
          ad_name: adName || null,
          offer_type: offerType || null,
          email_sha256: emailSha256 || null,
          phone_sha256: phoneSha256 || null,
          encrypted_prefill: prefillToken || null,
          first_name: firstName || null,
        });
        if (insErr) console.warn('[meta-leads] meta_lead_ads_intake insert failed:', insErr.message);
      }

      // Auto-register newly seen Facebook ads in club_invite_ad_offer_map (ignoreDuplicates
      // preserves any explicit admin override such as ticket35).
      if (adId && offerType) {
        try {
          await supabase.from('club_invite_ad_offer_map').upsert(
            {
              ad_or_campaign_id: String(adId).trim().slice(0, 120),
              offer_type: offerType,
              label: adName ? String(adName).trim().slice(0, 120) : null,
            },
            { onConflict: 'ad_or_campaign_id', ignoreDuplicates: true },
          );
        } catch { /* non-blocking ad map registration */ }
      }

      // Cross-system atomic welcome claim shared with the Mac Lead Watcher so
      // neither system can ever send a second welcome email to the same lead.
      // Fail CLOSED on RPC error so transient DB errors never double-email.
      if (!alreadyEmailed && email && typeof supabase.rpc === 'function') {
        const { data: claim, error: claimErr } = await supabase.rpc('fn_service_lead_welcome_claim', {
          p_lead_id: evt.leadgenId,
          p_email: email,
          p_source: 'meta_webhook',
        });
        if (claimErr) {
          console.warn('[meta-leads] fn_service_lead_welcome_claim failed (fail-closed):', claimErr.message);
          alreadyEmailed = true;
        } else if (claim === 'claimed') {
          welcomeClaimed = true;
        } else {
          alreadyEmailed = true;
          if (claim === 'has_account' || claim === 'suppressed') {
            ineligibleForFollowups = true;
          }
        }
      }
    }

    processed += 1;

    const targetCode = defaultInviteCode || 'ZG9YGMZ';
    const emailLinkToken = emailPrefillToken || prefillToken;
    const signupUrlOverride = emailLinkToken
      ? `https://smarter.poker/i/${encodeURIComponent(targetCode)}?p=${encodeURIComponent(emailLinkToken)}${offerType ? `&offer=${encodeURIComponent(offerType)}` : ''}`
      : '';
    const updatePatch = {};

    if (!alreadyEmailed && email) {
      const msg = buildLeadRecoveryEmail({
        firstName,
        lastName,
        email,
        phone,
        leadgenId: evt.leadgenId,
        inviteCode: targetCode,
        clubName: defaultClubName,
        hostName: defaultHostName,
        signupUrlOverride,
        offerType: offerType || '',
      });
      const mailResult = await sendTransactionalEmail({
        to: email,
        subject: msg.subject,
        html: msg.html,
        text: msg.text,
        idempotencyKey: msg.idempotencyKey,
      });
      if (mailResult.ok) {
        emailed += 1;
        updatePatch.welcome_email_sent_at = new Date().toISOString();
        updatePatch.welcome_email_id = mailResult.id || null;
      } else if (welcomeClaimed && supabase && typeof supabase.rpc === 'function') {
        // Release cross-system welcome claim on send failure so a retry can succeed.
        try {
          await supabase.rpc('fn_service_lead_welcome_unclaim', {
            p_lead_id: evt.leadgenId,
            p_source: 'meta_webhook',
          });
        } catch {
          /* best-effort unclaim on send failure */
        }
      }
    }

    // Schedule Day 1 (+24h) and Day 3 (+72h) auto-chase via Resend scheduled_at
    // strictly for eligible unmatched leads (verified against unsubscribes, bounces,
    // existing accounts, and replies via fn_service_lead_followup_eligible; fail-closed).
    if (email && !alreadyMatched) {
      let followupEligible = !ineligibleForFollowups;
      if (followupEligible && supabase && typeof supabase.rpc === 'function') {
        const { data: elig, error: eligErr } = await supabase.rpc('fn_service_lead_followup_eligible', {
          p_lead_id: evt.leadgenId,
          p_email: email,
        });
        if (eligErr || !elig || elig.eligible !== true) {
          followupEligible = false;
          if (eligErr) {
            console.warn('[meta-leads] fn_service_lead_followup_eligible failed (fail-closed):', eligErr.message);
          }
        }
      }
      if (followupEligible) {
        const nowMs = Date.now();
        if (!existingFollowup24h) {
          const d1 = buildLeadFollowupEmail({
            day: 1,
            firstName,
            lastName,
            email,
            phone,
            leadgenId: evt.leadgenId,
            inviteCode: targetCode,
            clubName: defaultClubName,
            hostName: defaultHostName,
            signupUrlOverride,
            offerType: offerType || '',
          });
          const d1Res = await sendTransactionalEmail({
            to: email,
            subject: d1.subject,
            html: d1.html,
            text: d1.text,
            idempotencyKey: d1.idempotencyKey,
            scheduledAt: latestSendTime(nowMs + 24 * 60 * 60 * 1000).toISOString(),
            retryOn429: true,
          });
          if (d1Res.ok && d1Res.id) {
            updatePatch.followup_24h_email_id = d1Res.id;
            scheduledFollowups += 1;
          } else {
            console.warn('[meta-leads] Day 1 follow-up scheduling failed:', d1Res.error, d1Res.detail || '');
          }
        }
        if (!existingFollowup72h) {
          const d3 = buildLeadFollowupEmail({
            day: 3,
            firstName,
            lastName,
            email,
            phone,
            leadgenId: evt.leadgenId,
            inviteCode: targetCode,
            clubName: defaultClubName,
            hostName: defaultHostName,
            signupUrlOverride,
            offerType: offerType || '',
          });
          const d3Res = await sendTransactionalEmail({
            to: email,
            subject: d3.subject,
            html: d3.html,
            text: d3.text,
            idempotencyKey: d3.idempotencyKey,
            scheduledAt: latestSendTime(nowMs + 71 * 60 * 60 * 1000).toISOString(),
            retryOn429: true,
          });
          if (d3Res.ok && d3Res.id) {
            updatePatch.followup_72h_email_id = d3Res.id;
            scheduledFollowups += 1;
          } else {
            console.warn('[meta-leads] Day 3 follow-up scheduling failed:', d3Res.error, d3Res.detail || '');
          }
        }
      }
    }

    if (supabase && Object.keys(updatePatch).length > 0) {
      const { data: patchedRows, error: patchErr } = await supabase
        .from('meta_lead_ads_intake')
        .update(updatePatch)
        .eq('leadgen_id', evt.leadgenId)
        .select('leadgen_id');
      if (patchErr || !patchedRows?.length) {
        console.warn('[meta-leads] meta_lead_ads_intake update failed:', patchErr?.message || 'no_rows');
      }
    }
  }

  return res.status(200).json({ ok: true, received: events.length, processed, emailed, scheduledFollowups });
}
