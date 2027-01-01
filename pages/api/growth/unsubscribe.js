/**
 * GET & POST /api/growth/unsubscribe
 * ============================================================================
 * Signed 1-Click Unsubscribe Endpoint (RFC 8058 + Direct Browser Link)
 *
 * Verifies the HMAC-SHA256 unsubscribe token (`?t=` or `body.t`) via
 * `verifyGrowthUnsubscribeToken`, upserts `public.growth_suppressions`
 * (`reason: 'user_one_click_unsubscribe'`), and returns a clean `text/html`
 * confirmation page on `GET` (`200`) or `{ ok: true }` JSON on `POST`.
 */

import { getServiceSupabase } from '../../../src/lib/apiSupabase.js';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit.js';
import { reportApiError } from '../../../src/lib/apiErrorHandler.js';
import {
  normalizePhoneE164,
  serializeSocialLeadMeta,
} from '../../../src/lib/growth/pokerLeadEngine.mjs';
import {
  normalizeUnsubscribeContactKey,
  verifyGrowthUnsubscribeToken,
  verifyOwnerLeadTriageToken,
} from '../../../src/lib/growth/pokerLeadTokens.server.mjs';

const OWNER_USER_ID = '47965354-0e56-43ef-931c-ddaab82af765';
const NATIVE_CAPTURED_TRIAGE_STATUSES = new Set([
  'new',
  'contacted',
  'vip_starred',
  'snooze_7d',
  'snoozed',
  'converted',
  'suppressed',
]);

const AUTOMATED_SCANNER_DETONATION_UA_RE =
  /(?:Proofpoint|Mimecast|Barracuda|SafeLinks|Safe\s*Links|\bATP\b|URLDefense|Symantec|Trend\s*Micro|FireEye|Check\s*Point|IronPort|Sophos|FortiMail|\bCisco\b|Bitdefender)/i;

export function shouldQuarantineAutomatedScannerUnsubscribe({
  method,
  userAgent,
  outreachRow,
  hasExplicitHumanConfirm = false,
  nowMs = Date.now(),
} = {}) {
  const cleanMethod = String(method || '').trim().toUpperCase();
  if (cleanMethod !== 'POST') return false;
  if (hasExplicitHumanConfirm) return false;
  if (!outreachRow || typeof outreachRow !== 'object') return false;
  if (Number(outreachRow.human_click_count || 0) !== 0) return false;

  const ua = String(userAgent || '').trim();
  if (ua && AUTOMATED_SCANNER_DETONATION_UA_RE.test(ua)) {
    return true;
  }

  if (Number(outreachRow.scanner_prefetch_count || 0) > 0) {
    const sentCandidates = [
      outreachRow.touch3_sent_at,
      outreachRow.touch2_sent_at,
      outreachRow.touch1_sent_at,
    ]
      .filter(Boolean)
      .map((ts) => Date.parse(String(ts)))
      .filter((ms) => Number.isFinite(ms));
    for (const sentMs of sentCandidates) {
      const elapsedSinceSendMs = nowMs - sentMs;
      if (elapsedSinceSendMs >= 0 && elapsedSinceSendMs < 45_000) {
        return true;
      }
    }
  }

  return false;
}

function escapeHtml(raw) {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderHtmlPage({
  title,
  heading,
  message,
  ok,
  ctaHref = 'https://smarter.poker',
  ctaLabel = 'Return To Smarter.Poker',
  confirmFormHtml = '',
}) {
  const accent = ok ? '#5cc8fb' : '#f87171';
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="robots" content="noindex, nofollow" />
  <title>${escapeHtml(title)}</title>
</head>
<body style="margin:0;background:#060d1a;color:#f2f7ff;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,Helvetica,Arial,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;padding:24px;">
  <div style="max-width:480px;width:100%;background:#0b1629;border:1px solid #2b4663;padding:32px 28px;">
    <div style="font-size:12px;font-weight:800;letter-spacing:2px;color:#38bdf8;text-transform:uppercase;">SMARTER.POKER PREFERENCES</div>
    <h1 style="font-size:22px;margin:12px 0 10px;color:${accent};">${escapeHtml(heading)}</h1>
    <p style="font-size:15px;line-height:1.55;color:#cbd5e1;margin:0 0 20px;">${escapeHtml(message)}</p>
    ${confirmFormHtml}
    <a href="${escapeHtml(ctaHref)}" style="display:inline-block;padding:10px 18px;background:#132642;border:1px solid #38bdf8;color:#f2f7ff;text-decoration:none;font-size:14px;font-weight:700;">${escapeHtml(ctaLabel)}</a>
  </div>
</body>
</html>`;
}

function respondError(
  req,
  res,
  {
    status = 400,
    error = 'Request Failed.',
    title = 'Preferences Error | Smarter.Poker',
    heading = 'Unable To Process Request',
    message = 'Please try again in a moment or return to Smarter.Poker.',
    ctaHref = 'https://smarter.poker',
    ctaLabel = 'Return To Smarter.Poker',
    wantsJson = false,
  }
) {
  if (req.method === 'GET' && !wantsJson) {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    return res.status(status).send(
      renderHtmlPage({
        title,
        heading,
        message,
        ok: false,
        ctaHref,
        ctaLabel,
      })
    );
  }
  return res.status(status).json({ ok: false, error });
}

function extractFormField(req, fieldName) {
  const queryVal = req?.query?.[fieldName];
  if (typeof queryVal === 'string' && queryVal.trim()) return queryVal.trim();
  if (Array.isArray(queryVal) && typeof queryVal[0] === 'string' && queryVal[0].trim()) {
    return queryVal[0].trim();
  }
  const body = req?.body;
  if (body && typeof body === 'object' && typeof body[fieldName] === 'string' && body[fieldName].trim()) {
    return body[fieldName].trim();
  }
  if (typeof body === 'string' && body.trim()) {
    try {
      const parsed = new URLSearchParams(body);
      const fromForm = parsed.get(fieldName);
      if (fromForm && fromForm.trim()) return fromForm.trim();
    } catch {
      /* ignore malformed form string */
    }
  }
  return '';
}

async function loadProtectedOwnerContacts(adm) {
  const emails = new Set();
  const phones = new Set();
  const envEmail = String(process.env.OWNER_ALERT_EMAIL || '').trim().toLowerCase();
  if (envEmail) emails.add(envEmail);
  const envPhone = normalizePhoneE164(process.env.OWNER_ALERT_PHONE || '');
  if (envPhone) phones.add(envPhone);

  if (adm && typeof adm.from === 'function') {
    try {
      const { data: prof, error: profErr } = await adm
        .from('profiles')
        .select('email, phone')
        .eq('id', OWNER_USER_ID)
        .maybeSingle();
      if (!profErr && prof) {
        if (typeof prof.email === 'string' && prof.email.trim()) {
          emails.add(prof.email.trim().toLowerCase());
        }
        const normP = normalizePhoneE164(prof.phone || '');
        if (normP) phones.add(normP);
      }
    } catch {
      /* fail-soft owner profile lookup */
    }
  }

  if (typeof adm?.auth?.admin?.getUserById === 'function') {
    try {
      const authRes = await adm.auth.admin.getUserById(OWNER_USER_ID);
      const authUser = authRes?.data?.user || authRes?.user || null;
      if (typeof authUser?.email === 'string' && authUser.email.trim()) {
        emails.add(authUser.email.trim().toLowerCase());
      }
      const normP = normalizePhoneE164(authUser?.phone || '');
      if (normP) phones.add(normP);
    } catch {
      /* fail-soft auth admin lookup */
    }
  }

  return { emails, phones };
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Allow', 'GET, HEAD, POST');

  if (req.method === 'HEAD') {
    return typeof res.end === 'function' ? res.status(200).end() : res.status(200).send('');
  }

  if (req.method !== 'GET' && req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }
  if (!applyRateLimit(req, res, LIMITS.write)) return;

  const acceptHeader = String(req.headers?.accept || '').toLowerCase();
  const wantsJson =
    acceptHeader.includes('application/json') ||
    (req.method === 'POST' && !acceptHeader.includes('text/html'));

  try {
    const rawToken = extractFormField(req, 't') || extractFormField(req, 'token');
    const isOwnerTriage = extractFormField(req, 'mode') === 'owner_triage';

    if (isOwnerTriage) {
      const triage = verifyOwnerLeadTriageToken(rawToken);
      if (!triage) {
        return respondError(req, res, {
          status: 400,
          error: 'Invalid Or Expired Owner Triage Token.',
          title: 'Invalid Triage Link | Smarter.Poker',
          heading: 'Triage Link Invalid Or Expired',
          message:
            'This 14-day signed triage link has expired or could not be verified. Open the Growth Leads CRM directly to update this lead.',
          ctaHref: 'https://smarter.poker/admin/growth-leads',
          ctaLabel: 'Open Growth Leads CRM',
          wantsJson,
        });
      }

      const triageCrmHref = `https://smarter.poker/admin/growth-leads?tab=${
        triage.leadTable === 'captured' ? 'captured' : 'outreach'
      }&lead=${encodeURIComponent(triage.leadId)}`;

      if (
        req.method === 'GET' &&
        !wantsJson &&
        triage.action === 'suppressed' &&
        req.query?.confirm !== '1'
      ) {
        const confirmFormHtml = `<form method="POST" action="/api/growth/unsubscribe" style="margin:0 0 16px;">
  <input type="hidden" name="mode" value="owner_triage" />
  <input type="hidden" name="t" value="${escapeHtml(rawToken)}" />
  <button type="submit" style="display:inline-block;padding:11px 20px;background:#dc2626;border:1px solid #f87171;color:#f8fafc;font-size:14px;font-weight:800;cursor:pointer;">Confirm Suppress Lead</button>
</form>`;
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        return res.status(200).send(
          renderHtmlPage({
            title: 'Confirm Lead Suppression | Smarter.Poker',
            heading: 'Confirm Lead Suppression',
            message:
              'Tap Confirm Suppress Lead below to place this lead on the Do-Not-Contact suppression list and remove it from future alerts.',
            ok: true,
            ctaHref: triageCrmHref,
            ctaLabel: 'Open Lead In Growth CRM',
            confirmFormHtml,
          })
        );
      }

      const adm = getServiceSupabase();
      if (!adm) {
        return respondError(req, res, {
          status: 503,
          error: 'Database Service Unavailable.',
          title: 'Service Unavailable | Smarter.Poker',
          heading: 'Database Temporarily Unavailable',
          message:
            'We could not connect to the database right now. Open the Growth Leads CRM in a moment to complete triage.',
          ctaHref: triageCrmHref,
          ctaLabel: 'Open Growth Leads CRM',
          wantsJson,
        });
      }

      const ownerContacts = await loadProtectedOwnerContacts(adm);
      const nowIso = new Date().toISOString();
      const snoozeUntilIso = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
      const mappedTriageStatus =
        triage.action === 'snooze_7d' ? 'snoozed' : triage.action;

      if (triage.leadTable === 'captured') {
        const { data: capRow, error: capReadErr } = await adm
          .from('growth_captured_leads')
          .select('id, email, phone_e164, converted_user_id, tool_config')
          .eq('id', triage.leadId)
          .maybeSingle();

        if (capReadErr || !capRow) {
          return respondError(req, res, {
            status: 404,
            error: 'Captured Lead Not Found.',
            title: 'Lead Not Found | Smarter.Poker',
            heading: 'Captured Lead Not Found',
            message: 'This lead record could not be located in the Growth Leads CRM.',
            ctaHref: 'https://smarter.poker/admin/growth-leads?tab=captured',
            ctaLabel: 'Open Growth Leads CRM',
            wantsJson,
          });
        }

        const existingTc =
          capRow.tool_config && typeof capRow.tool_config === 'object' && !Array.isArray(capRow.tool_config)
            ? capRow.tool_config
            : {};
        const nextTc = {
          ...existingTc,
          triageStatus: mappedTriageStatus,
          triageSnoozedUntil: triage.action === 'snooze_7d' ? snoozeUntilIso : null,
        };

        const dbTriageCol = NATIVE_CAPTURED_TRIAGE_STATUSES.has(mappedTriageStatus)
          ? mappedTriageStatus
          : 'contacted';
        const { data: updCap, error: updCapErr } = await adm
          .from('growth_captured_leads')
          .update({ tool_config: nextTc, triage_status: dbTriageCol, updated_at: nowIso })
          .eq('id', capRow.id)
          .select('id')
          .maybeSingle();

        if (updCapErr || !updCap) {
          return respondError(req, res, {
            status: 500,
            error: 'Failed To Save Lead Triage Status.',
            title: 'Triage Save Failed | Smarter.Poker',
            heading: 'Could Not Save Lead Triage',
            message: 'An error occurred while updating this lead. Please try again in the CRM.',
            ctaHref: triageCrmHref,
            ctaLabel: 'Open Growth Leads CRM',
            wantsJson,
          });
        }

        if (
          triage.action === 'suppressed' &&
          String(capRow.converted_user_id || '') !== OWNER_USER_ID
        ) {
          const supPayloads = [];
          if (typeof capRow.email === 'string' && capRow.email.trim()) {
            const normEmail = capRow.email.trim().toLowerCase();
            if (!ownerContacts.emails.has(normEmail)) {
              supPayloads.push({
                suppression_type: 'email',
                normalized_value: normEmail,
                reason: 'owner_mobile_triage_suppress',
              });
            }
          }
          if (typeof capRow.phone_e164 === 'string' && capRow.phone_e164.trim()) {
            const normPhone = normalizePhoneE164(capRow.phone_e164) || capRow.phone_e164.trim();
            if (!ownerContacts.phones.has(normPhone)) {
              supPayloads.push({
                suppression_type: 'phone',
                normalized_value: normPhone,
                reason: 'owner_mobile_triage_suppress',
              });
            }
          }
          if (supPayloads.length > 0) {
            const { data: supRows, error: supErr } = await adm
              .from('growth_suppressions')
              .upsert(supPayloads, { onConflict: 'suppression_type,normalized_value' })
              .select('id');
            if (supErr) void supRows;
          }
          try {
            const { recordUnifiedGrowthSuppression } = await import(
              '../../../src/lib/growth/growthEventLifecycle.server.mjs'
            );
            if (typeof recordUnifiedGrowthSuppression === 'function') {
              await recordUnifiedGrowthSuppression(adm, {
                email: capRow.email || null,
                phoneE164: capRow.phone_e164 || null,
                channel: 'owner_mobile_triage',
                reason: 'owner_mobile_triage_suppress',
                nowIso,
              });
            }
          } catch {
            /* non-blocking unified cross-channel suppression in isolated VM mocks */
          }
        }
      } else {
        const { data: socRow, error: socReadErr } = await adm
          .from('growth_social_leads')
          .select('id, normalized_handle, status, admin_notes')
          .eq('id', triage.leadId)
          .maybeSingle();

        if (socReadErr || !socRow) {
          return respondError(req, res, {
            status: 404,
            error: 'Social Lead Not Found.',
            title: 'Lead Not Found | Smarter.Poker',
            heading: 'Social Lead Not Found',
            message: 'This outreach thread could not be located in the Growth Leads CRM.',
            ctaHref: 'https://smarter.poker/admin/growth-leads?tab=outreach',
            ctaLabel: 'Open Growth Leads CRM',
            wantsJson,
          });
        }

        const nextNotes = serializeSocialLeadMeta(socRow.admin_notes, {
          triageStatus: mappedTriageStatus,
          triageSnoozedUntil: triage.action === 'snooze_7d' ? snoozeUntilIso : null,
        });
        const socPatch = {
          admin_notes: nextNotes,
          updated_at: nowIso,
        };
        if (triage.action === 'contacted') {
          socPatch.status = 'messaged';
          socPatch.messaged_at = nowIso;
        } else if (triage.action === 'suppressed') {
          socPatch.status = 'suppressed';
        }

        const { data: updSoc, error: updSocErr } = await adm
          .from('growth_social_leads')
          .update(socPatch)
          .eq('id', socRow.id)
          .select('id')
          .maybeSingle();

        if (updSocErr || !updSoc) {
          return respondError(req, res, {
            status: 500,
            error: 'Failed To Save Social Triage Status.',
            title: 'Triage Save Failed | Smarter.Poker',
            heading: 'Could Not Save Social Triage',
            message: 'An error occurred while updating this social lead. Please try again in the CRM.',
            ctaHref: triageCrmHref,
            ctaLabel: 'Open Growth Leads CRM',
            wantsJson,
          });
        }

        if (triage.action === 'suppressed' && socRow.normalized_handle) {
          const { data: supRow, error: supErr } = await adm
            .from('growth_suppressions')
            .upsert(
              {
                suppression_type: 'handle',
                normalized_value: socRow.normalized_handle,
                reason: 'owner_mobile_triage_suppress',
              },
              { onConflict: 'suppression_type,normalized_value' }
            )
            .select('id')
            .maybeSingle();
          if (supErr) void supRow;
        }
      }

      if (wantsJson) {
        return res.status(200).json({
          ok: true,
          mode: 'owner_triage',
          leadTable: triage.leadTable,
          leadId: triage.leadId,
          action: triage.action,
          triageStatus: mappedTriageStatus,
          crmUrl: triageCrmHref,
        });
      }

      const headingMap = {
        contacted: 'Lead Marked As Contacted',
        vip_starred: 'Lead Starred As VIP Whale',
        snooze_7d: 'Lead Snoozed For 7 Days',
        suppressed: 'Lead Suppressed From Future Alerts',
      };
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      return res.status(200).send(
        renderHtmlPage({
          title: 'Lead Triaged | Smarter.Poker',
          heading: headingMap[triage.action] || 'Lead Triage Saved',
          message:
            'Your 1-tap mobile triage action has been recorded in the Smarter.Poker Growth Leads CRM.',
          ok: true,
          ctaHref: triageCrmHref,
          ctaLabel: 'Open Lead In Growth Leads CRM',
        })
      );
    }

    const rawContactKey = verifyGrowthUnsubscribeToken(rawToken);
    if (!rawContactKey) {
      return respondError(req, res, {
        status: 400,
        error: 'Invalid Or Expired Unsubscribe Token.',
        title: 'Invalid Unsubscribe Link | Smarter.Poker',
        heading: 'Unsubscribe Link Invalid Or Expired',
        message:
          'This unsubscribe link could not be verified. Reply STOP to any SMS or manage your notification settings on Smarter.Poker.',
        wantsJson,
      });
    }

    const contactKey = normalizeUnsubscribeContactKey(rawContactKey) || rawContactKey;
    const colonIdx = contactKey.indexOf(':');
    const rawType = colonIdx > 0 ? contactKey.slice(0, colonIdx) : '';
    const rawVal = colonIdx > 0 ? contactKey.slice(colonIdx + 1).trim() : '';
    if (!['email', 'phone', 'handle'].includes(rawType) || !rawVal) {
      return respondError(req, res, {
        status: 400,
        error: 'Malformed Contact Token.',
        title: 'Invalid Contact Token | Smarter.Poker',
        heading: 'Malformed Unsubscribe Link',
        message: 'This unsubscribe token does not match a valid email, phone, or handle.',
        wantsJson,
      });
    }

    const normalizedValue =
      rawType === 'phone' ? (normalizePhoneE164(rawVal) || rawVal) : rawVal.toLowerCase();

    // Scanner-proof GET guard (#1a): corporate mail gateways (Mimecast/SafeLinks/Proofpoint)
    // automatically GET-prefetch footer unsubscribe links within seconds of delivery.
    // Require an explicit form POST (or RFC 8058 List-Unsubscribe-Post) or `?confirm=1`
    // before mutating growth_suppressions or growth_auto_outreach_queue.
    const rawConfirmVal =
      extractFormField(req, 'confirm') ||
      extractFormField(req, 'confirmed') ||
      (req?.body &&
      typeof req.body === 'object' &&
      (req.body.confirm === 1 ||
        req.body.confirm === true ||
        req.body.confirmed === 1 ||
        req.body.confirmed === true)
        ? '1'
        : '');
    const hasExplicitHumanConfirm = ['1', 'true', 'yes'].includes(
      String(rawConfirmVal || '').trim().toLowerCase()
    );

    if (req.method === 'GET' && !wantsJson && !hasExplicitHumanConfirm) {
      const confirmFormHtml = `<form method="POST" action="/api/growth/unsubscribe" style="margin:0 0 16px;">
  <input type="hidden" name="t" value="${escapeHtml(rawToken)}" />
  <input type="hidden" name="confirm" value="1" />
  <button type="submit" style="display:inline-block;padding:11px 20px;background:#dc2626;border:1px solid #f87171;color:#f8fafc;font-size:14px;font-weight:800;cursor:pointer;">Confirm One-Click Unsubscribe</button>
</form>`;
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      return res.status(200).send(
        renderHtmlPage({
          title: 'Confirm Unsubscribe | Smarter.Poker',
          heading: 'Confirm Email Preferences',
          message:
            'Click Confirm One-Click Unsubscribe below to add your contact to our Do-Not-Contact suppression list and stop future organizer outreach.',
          ok: true,
          confirmFormHtml,
        })
      );
    }

    const adm = getServiceSupabase();
    if (!adm) {
      return respondError(req, res, {
        status: 503,
        error: 'Database Service Unavailable.',
        title: 'Service Unavailable | Smarter.Poker',
        heading: 'Service Temporarily Unavailable',
        message: 'We could not save your contact preference right now. Please try again shortly.',
        wantsJson,
      });
    }

    // Mail-Gateway Sandbox Detonation Unsubscribe Shield (Phase 17):
    // Quarantine automated security-gateway POST detonations without mutating growth_suppressions
    // while honoring explicit human confirmations and normal RFC 8058 One-Click unsubscribes.
    if (req.method === 'POST' && rawType === 'email' && normalizedValue && !hasExplicitHumanConfirm) {
      let outreachRow = null;
      try {
        const { data: qRows } = await adm
          .from('growth_auto_outreach_queue')
          .select(
            'id, outreach_status, human_click_count, scanner_prefetch_count, touch1_sent_at, touch2_sent_at, touch3_sent_at'
          )
          .eq('dedupe_key', `email:${normalizedValue}`)
          .limit(1);
        outreachRow = Array.isArray(qRows) ? qRows[0] || null : null;
      } catch {
        outreachRow = null;
      }
      const userAgent = String(
        req.headers?.['user-agent'] || req.headers?.['User-Agent'] || ''
      ).trim();
      if (
        shouldQuarantineAutomatedScannerUnsubscribe({
          method: req.method,
          userAgent,
          outreachRow,
          hasExplicitHumanConfirm,
          nowMs: Date.now(),
        })
      ) {
        await Promise.resolve(
          adm
            .from('growth_auto_outreach_queue')
            .update({
              scanner_prefetch_count:
                Math.max(0, Number(outreachRow.scanner_prefetch_count || 0)) + 1,
              updated_at: new Date().toISOString(),
            })
            .eq('id', outreachRow.id)
            .select('id')
        ).catch(() => null);
        return res.status(200).json({
          ok: true,
          quarantinedScannerDetonation: true,
        });
      }
    }

    const ownerContacts = await loadProtectedOwnerContacts(adm);
    const isProtectedOwnerContact =
      (rawType === 'email' && ownerContacts.emails.has(normalizedValue)) ||
      (rawType === 'phone' && ownerContacts.phones.has(normalizedValue));

    if (isProtectedOwnerContact) {
      if (!wantsJson) {
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        return res.status(200).send(
          renderHtmlPage({
            title: 'Owner Alert Channel Protected | Smarter.Poker',
            heading: 'Owner Alert Channel Protected',
            message:
              'Internal owner notification contacts are protected from accidental self-suppression. Manage individual leads in the Growth Leads CRM.',
            ok: true,
            ctaHref: 'https://smarter.poker/admin/growth-leads',
            ctaLabel: 'Open Growth Leads CRM',
          })
        );
      }
      return res.status(200).json({
        ok: true,
        ownerProtected: true,
        suppressionType: rawType,
      });
    }

    const { data: supRow, error: supErr } = await adm
      .from('growth_suppressions')
      .upsert(
        {
          suppression_type: rawType,
          normalized_value: normalizedValue,
          reason: 'user_one_click_unsubscribe',
        },
        { onConflict: 'suppression_type,normalized_value' }
      )
      .select('id, suppression_type')
      .maybeSingle();

    if (supErr || !supRow) {
      return respondError(req, res, {
        status: 500,
        error: 'Could Not Save Unsubscribe Preference.',
        title: 'Preference Update Failed | Smarter.Poker',
        heading: 'Could Not Save Unsubscribe Preference',
        message: 'An error occurred while saving your opt-out preference. Please try again shortly.',
        wantsJson,
      });
    }

    const unsubNowIso = new Date().toISOString();
    try {
      const { recordUnifiedGrowthSuppression } = await import(
        '../../../src/lib/growth/growthEventLifecycle.server.mjs'
      );
      if (typeof recordUnifiedGrowthSuppression === 'function') {
        await recordUnifiedGrowthSuppression(adm, {
          email: rawType === 'email' ? normalizedValue : null,
          phoneE164: rawType === 'phone' ? normalizedValue : null,
          handle: rawType === 'handle' ? normalizedValue : null,
          channel: 'one_click_unsubscribe',
          reason: 'user_one_click_unsubscribe',
          nowIso: unsubNowIso,
        });
      }
    } catch {
      /* non-blocking unified cross-channel suppression in isolated VM mocks */
    }
    if (rawType === 'email' && normalizedValue) {
      await Promise.resolve(
        adm
          .from('growth_auto_outreach_queue')
          .update({
            outreach_status: 'unsubscribed',
            next_touch_after: null,
            updated_at: unsubNowIso,
          })
          .eq('dedupe_key', `email:${normalizedValue}`)
          .select('id')
      ).catch(() => null);
    }

    if (!wantsJson) {
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      return res.status(200).send(
        renderHtmlPage({
          title: 'Unsubscribed | Smarter.Poker',
          heading: 'You Have Been Unsubscribed',
          message:
            'Your contact has been added to our Do-Not-Contact suppression list and will no longer receive Smarter.Poker game tool alerts.',
          ok: true,
        })
      );
    }

    return res.status(200).json({
      ok: true,
      suppressionType: supRow.suppression_type,
    });
  } catch (err) {
    try {
      reportApiError(err, req);
    } catch {
      /* noop */
    }
    if (!res.headersSent) {
      return respondError(req, res, {
        status: 500,
        error: 'Internal Server Error',
        title: 'Server Error | Smarter.Poker',
        heading: 'Temporary Server Error',
        message: 'An unexpected error occurred while processing your request. Please try again shortly.',
        wantsJson,
      });
    }
  }
}
