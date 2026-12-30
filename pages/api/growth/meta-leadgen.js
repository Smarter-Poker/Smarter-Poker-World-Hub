/**
 * GET / POST /api/growth/meta-leadgen
 * ============================================================================
 * Dedicated Meta Lead Ads Instant Form Router for the Poker Growth Lead Engine.
 *
 * - GET: `hub.challenge` verification against `META_GROWTH_VERIFY_TOKEN` /
 *   `META_LEADS_VERIFY_TOKEN` / `META_VERIFY_TOKEN`.
 * - POST: Verifies `x-hub-signature-256` HMAC-SHA256 against `META_APP_SECRET` /
 *   `META_LEADS_APP_SECRET` / `FACEBOOK_APP_SECRET`, OR internal relay auth via
 *   constant-time `CRON_SECRET` (`authorizedAlert`).
 * - Routes Instant Form leads (`vertical`, `email`, `phone`, `full_name`,
 *   `organization_name`, `city`, `state`) straight into `growth_captured_leads`
 *   with DNC suppression checks, B2B domain scoring, instant organizer kit
 *   receipt delivery, and real-time whale owner alerts.
 */
import { getServiceSupabase } from '../../../src/lib/apiSupabase.js';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit.js';
import { reportApiError } from '../../../src/lib/apiErrorHandler.js';
import { authorizedAlert } from '../../../src/lib/operationalAlerts.mjs';
import {
  extractLeadgenEvents,
  fetchLeadDetailsFromGraph,
  verifyMetaHubSignature256,
  verifyMetaWebhookChallenge,
} from '../../../src/lib/meta/leadAdsWebhook.mjs';
import {
  classifyB2BDomainAndScore,
  extractGrowthInstantFormFields,
  generateTableCode,
  isSyntheticGrowthRecord,
  toDbGrowthRoleType,
  toDbGrowthVertical,
  validateAndNormalizeContact,
} from '../../../src/lib/growth/pokerLeadEngine.mjs';
import {
  issueProgressiveCaptureToken,
} from '../../../src/lib/growth/pokerLeadTokens.server.mjs';
import { sendGrowthCaptureReceipt } from '../../../src/lib/growth/growthReceiptDelivery.server.mjs';
import { sendInstantOwnerWhaleAlert } from '../../../src/lib/growth/growthEventLifecycle.server.mjs';

export const config = {
  api: {
    bodyParser: false,
  },
};

const MAX_LEADGEN_BODY_BYTES = 256 * 1024;

export { extractGrowthInstantFormFields };

async function readWebhookBody(req) {
  if (Buffer.isBuffer(req.body)) {
    if (req.body.length > MAX_LEADGEN_BODY_BYTES) {
      const err = new Error('Payload too large');
      err.code = 'PAYLOAD_TOO_LARGE';
      throw err;
    }
    const rawText = req.body.toString('utf8');
    return { rawBuffer: req.body, rawText, parsed: rawText ? JSON.parse(rawText) : {} };
  }
  if (typeof req.body === 'string') {
    const buf = Buffer.from(req.body, 'utf8');
    if (buf.length > MAX_LEADGEN_BODY_BYTES) {
      const err = new Error('Payload too large');
      err.code = 'PAYLOAD_TOO_LARGE';
      throw err;
    }
    return { rawBuffer: buf, rawText: req.body, parsed: req.body ? JSON.parse(req.body) : {} };
  }
  if (req.body && typeof req.body === 'object') {
    const rawText = JSON.stringify(req.body);
    const buf = Buffer.from(rawText, 'utf8');
    return { rawBuffer: buf, rawText, parsed: req.body };
  }

  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk));
    total += buf.length;
    if (total > MAX_LEADGEN_BODY_BYTES) {
      const err = new Error('Payload too large');
      err.code = 'PAYLOAD_TOO_LARGE';
      throw err;
    }
    chunks.push(buf);
  }
  const rawBuffer = Buffer.concat(chunks, total);
  const rawText = rawBuffer.toString('utf8');
  return { rawBuffer, rawText, parsed: rawText ? JSON.parse(rawText) : {} };
}

function verifyGrowthMetaPostAuth(req, rawBuffer) {
  const cronSecret = String(process.env.CRON_SECRET || '').trim();
  if (cronSecret && authorizedAlert(req, cronSecret)) {
    return { ok: true, mode: 'internal_relay' };
  }

  const candidateSecrets = [
    process.env.META_APP_SECRET,
    process.env.META_LEADS_APP_SECRET,
    process.env.FACEBOOK_APP_SECRET,
  ]
    .map((s) => String(s || '').trim())
    .filter(Boolean);

  if (candidateSecrets.length === 0 && !cronSecret) {
    return { ok: false, status: 503, error: 'Meta Leadgen Webhook Secret Not Configured.' };
  }

  const sigHeader = String(req.headers?.['x-hub-signature-256'] || '').trim();
  for (const secret of candidateSecrets) {
    const check = verifyMetaHubSignature256(rawBuffer, sigHeader, secret);
    if (check.ok) {
      return { ok: true, mode: 'meta_hmac_sha256' };
    }
  }

  return { ok: false, status: 401, error: 'Invalid Meta Leadgen Signature.' };
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Allow', 'GET, POST');

  if (req.method === 'GET') {
    if (!applyRateLimit(req, res, LIMITS.read)) return;
    const verifyToken =
      process.env.META_GROWTH_VERIFY_TOKEN ||
      process.env.META_LEADS_VERIFY_TOKEN ||
      process.env.META_VERIFY_TOKEN ||
      process.env.META_SOCIAL_DM_VERIFY_TOKEN ||
      '';
    const check = verifyMetaWebhookChallenge(req.query || {}, verifyToken);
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

  let bodyBundle;
  try {
    bodyBundle = await readWebhookBody(req);
  } catch (err) {
    if (err?.code === 'PAYLOAD_TOO_LARGE') {
      return res.status(413).json({ error: 'Webhook Payload Too Large.' });
    }
    return res.status(400).json({ error: 'Invalid JSON Webhook Payload.' });
  }

  const authCheck = verifyGrowthMetaPostAuth(req, bodyBundle.rawBuffer);
  if (!authCheck.ok) {
    return res.status(authCheck.status).json({ error: authCheck.error });
  }

  try {
    const adm = getServiceSupabase();
    if (!adm) {
      return res.status(503).json({ error: 'Database Service Unavailable.' });
    }

    const payload = bodyBundle.parsed && typeof bodyBundle.parsed === 'object' ? bodyBundle.parsed : {};
    const metaEvents = extractLeadgenEvents(payload);
    const directCandidates = [];

    if (metaEvents.length > 0) {
      const graphToken = String(
        process.env.META_LEADS_ACCESS_TOKEN || process.env.META_PAGE_ACCESS_TOKEN || ''
      ).trim();

      for (const ev of metaEvents.slice(0, 25)) {
        let fieldData = ev.fieldData;
        let adName = ev.adName || '';
        let adId = ev.adId || null;
        let formId = ev.formId || null;
        if ((!Array.isArray(fieldData) || fieldData.length === 0) && graphToken) {
          const hydrated = await fetchLeadDetailsFromGraph(ev.leadgenId, graphToken);
          if (hydrated) {
            if (Array.isArray(hydrated.field_data)) fieldData = hydrated.field_data;
            if (hydrated.ad_name) adName = String(hydrated.ad_name).slice(0, 160);
            if (hydrated.ad_id) adId = String(hydrated.ad_id).slice(0, 64);
            if (hydrated.form_id) formId = String(hydrated.form_id).slice(0, 64);
          }
        }
        directCandidates.push({
          leadgenId: ev.leadgenId,
          formId,
          adId,
          adName,
          fieldData: Array.isArray(fieldData) ? fieldData : [],
          directObj: { adName },
        });
      }
    } else if (Array.isArray(payload.leads)) {
      for (const item of payload.leads.slice(0, 25)) {
        if (!item || typeof item !== 'object') continue;
        directCandidates.push({
          leadgenId: item.leadgen_id || item.leadgenId || null,
          formId: item.form_id || item.formId || null,
          adId: item.ad_id || item.adId || null,
          adName: item.ad_name || item.adName || null,
          fieldData: Array.isArray(item.field_data) ? item.field_data : [],
          directObj: item,
        });
      }
    } else if (payload.email || payload.phone || Array.isArray(payload.field_data)) {
      directCandidates.push({
        leadgenId: payload.leadgen_id || payload.leadgenId || null,
        formId: payload.form_id || payload.formId || null,
        adId: payload.ad_id || payload.adId || null,
        adName: payload.ad_name || payload.adName || null,
        fieldData: Array.isArray(payload.field_data) ? payload.field_data : [],
        directObj: payload,
      });
    }

    const captured = [];
    const skipped = [];
    const nowIso = new Date().toISOString();

    for (const item of directCandidates) {
      const parsed = extractGrowthInstantFormFields(item.fieldData, item.directObj);
      const contact = validateAndNormalizeContact({
        email: parsed.email,
        phone: parsed.phone,
      });
      if (!contact.ok) {
        skipped.push({
          leadgenId: item.leadgenId || null,
          reason: contact.error || 'missing_valid_contact',
        });
        continue;
      }

      const supChecks = [contact.email, contact.phoneE164].filter(Boolean);
      if (supChecks.length > 0) {
        const { data: supRows, error: supErr } = await adm
          .from('growth_suppressions')
          .select('id')
          // in-list: bounded max 2 normalized email/phone values per Meta Instant Form lead
          .in('normalized_value', supChecks.slice(0, 2))
          .limit(1);
        if (!supErr && Array.isArray(supRows) && supRows.length > 0) {
          skipped.push({ leadgenId: item.leadgenId || null, reason: 'suppressed_dnc' });
          continue;
        }
      }

      const logicalVertical = parsed.vertical;
      const dbVertical = toDbGrowthVertical(logicalVertical);
      const dbRoleType = toDbGrowthRoleType('host', logicalVertical);

      const { data: existingRows } = await adm
        .from('growth_captured_leads')
        .select('id, table_code, step_completed, receipt_sent_at, tool_config')
        .eq('vertical', dbVertical)
        .eq('contact_key', contact.contactKey)
        .limit(1);
      const existingLead = Array.isArray(existingRows) ? existingRows[0] || null : null;

      const existingTc =
        existingLead?.tool_config &&
        typeof existingLead.tool_config === 'object' &&
        !Array.isArray(existingLead.tool_config)
          ? existingLead.tool_config
          : {};

      const b2bScore = classifyB2BDomainAndScore({
        email: contact.email,
        vertical: logicalVertical,
        roleType: dbRoleType,
        organizationName: parsed.organizationName,
        expectedPlayers: parsed.expectedPlayers,
        stepCompleted: Math.max(1, Number(existingLead?.step_completed || 1)),
      });

      const tableCode = existingLead?.table_code || generateTableCode(logicalVertical);
      const { token: captureToken, tokenHash } = issueProgressiveCaptureToken(
        contact.contactKey,
        dbVertical
      );
      const cleanLeadgenId =
        item.leadgenId && /^[0-9]{5,32}$/.test(String(item.leadgenId).trim())
          ? String(item.leadgenId).trim()
          : null;

      const nextToolConfig = {
        ...existingTc,
        ...(logicalVertical === 'creators' ? { verticalSubtype: 'creators' } : {}),
        ...(cleanLeadgenId ? { metaLeadgenId: cleanLeadgenId } : {}),
        ...(item.formId ? { metaFormId: String(item.formId).slice(0, 64) } : {}),
        ...(item.adId ? { metaAdId: String(item.adId).slice(0, 64) } : {}),
        ...(item.adName ? { metaAdName: String(item.adName).slice(0, 160) } : {}),
        emailDomain: b2bScore.emailDomain || existingTc.emailDomain || null,
        b2bDomainTier: b2bScore.b2bDomainTier || existingTc.b2bDomainTier || 'freemail',
        whaleScore: Math.max(Number(existingTc.whaleScore || 0), b2bScore.whaleScore),
      };

      const upsertRow = {
        ...(existingLead?.step_completed === 2 ? {} : { capture_token_hash: tokenHash }),
        table_code: tableCode,
        vertical: dbVertical,
        role_type: dbRoleType,
        language: 'en',
        email: contact.email,
        phone_e164: contact.phoneE164,
        contact_key: contact.contactKey,
        ...(parsed.contactName ? { display_name: parsed.contactName } : {}),
        ...(parsed.organizationName ? { organization_name: parsed.organizationName } : {}),
        ...(parsed.city ? { city: parsed.city } : {}),
        ...(parsed.state ? { state: parsed.state } : {}),
        ...(parsed.expectedPlayers ? { expected_players: parsed.expectedPlayers } : {}),
        whale_score: Math.max(0, Math.min(100, Math.round(Number(nextToolConfig.whaleScore) || 68))),
        triage_status: 'new',
        step_completed: Math.max(1, Number(existingLead?.step_completed || 1)),
        sms_opt_in: Boolean(contact.phoneE164),
        utm_source: 'meta_lead_ad',
        utm_medium: 'instant_form',
        utm_campaign: item.adName ? String(item.adName).slice(0, 120) : 'growth_instant_form',
        landing_path: '/api/growth/meta-leadgen',
        tool_config: nextToolConfig,
        updated_at: nowIso,
      };

      const { data: savedRows, error: saveErr } = await adm
        .from('growth_captured_leads')
        .upsert(upsertRow, { onConflict: 'vertical,contact_key' })
        .select('id, table_code, vertical, step_completed')
        .limit(1);

      const saved = !saveErr && Array.isArray(savedRows) ? savedRows[0] || null : null;
      if (!saved) {
        skipped.push({
          leadgenId: cleanLeadgenId,
          reason: saveErr?.message || 'upsert_failed',
        });
        continue;
      }

      const isSynth = isSyntheticGrowthRecord({
        email: contact.email,
        display_name: parsed.contactName,
        organization_name: parsed.organizationName,
      });

      const receipt = await sendGrowthCaptureReceipt(adm, {
        req,
        leadId: saved.id,
        step: 1,
        vertical: logicalVertical,
        email: contact.email,
        phoneE164: contact.phoneE164,
        smsOptIn: Boolean(contact.phoneE164),
        contactKey: contact.contactKey,
        tableCode: saved.table_code,
        displayName: parsed.contactName,
        existingLead,
      }).catch(() => ({ ok: false }));

      if (!isSynth && b2bScore.isWhaleAlertEligible) {
        await sendInstantOwnerWhaleAlert(
          adm,
          {
            ...upsertRow,
            id: saved.id,
            table_code: saved.table_code,
          },
          { reason: 'new_whale_capture' }
        ).catch(() => null);
      }

      captured.push({
        leadId: saved.id,
        tableCode: saved.table_code,
        vertical: logicalVertical,
        leadgenId: cleanLeadgenId,
        receiptDelivered: Boolean(receipt?.ok),
      });
    }

    return res.status(200).json({
      ok: true,
      received: directCandidates.length,
      capturedCount: captured.length,
      skippedCount: skipped.length,
      captured,
      skipped,
    });
  } catch (err) {
    try {
      reportApiError(err, req);
    } catch {
      /* noop */
    }
    if (!res.headersSent) {
      return res.status(500).json({ error: 'Internal Server Error' });
    }
  }
}
