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
import { serializeSocialLeadMeta } from '../../../src/lib/growth/pokerLeadEngine.mjs';
import {
  verifyGrowthUnsubscribeToken,
  verifyOwnerLeadTriageToken,
} from '../../../src/lib/growth/pokerLeadTokens.server.mjs';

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
}) {
  const accent = ok ? '#34d399' : '#f87171';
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
    <a href="${escapeHtml(ctaHref)}" style="display:inline-block;padding:10px 18px;background:#132642;border:1px solid #38bdf8;color:#f2f7ff;text-decoration:none;font-size:14px;font-weight:700;">${escapeHtml(ctaLabel)}</a>
  </div>
</body>
</html>`;
}

function extractUnsubscribeToken(req) {
  const queryToken = req?.query?.t;
  if (typeof queryToken === 'string' && queryToken.trim()) return queryToken.trim();
  if (Array.isArray(queryToken) && typeof queryToken[0] === 'string' && queryToken[0].trim()) {
    return queryToken[0].trim();
  }
  const body = req?.body;
  if (body && typeof body === 'object' && typeof body.t === 'string' && body.t.trim()) {
    return body.t.trim();
  }
  if (typeof body === 'string' && body.trim()) {
    try {
      const parsed = new URLSearchParams(body);
      const fromForm = parsed.get('t');
      if (fromForm && fromForm.trim()) return fromForm.trim();
    } catch {
      /* ignore malformed form string */
    }
  }
  return '';
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Allow', 'GET, POST');

  if (req.method !== 'GET' && req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }
  if (!applyRateLimit(req, res, LIMITS.write)) return;

  try {
    const rawToken = extractUnsubscribeToken(req);
    const isOwnerTriage =
      req.query?.mode === 'owner_triage' ||
      (req.body && typeof req.body === 'object' && req.body.mode === 'owner_triage');
    const wantsJson =
      String(req.headers?.accept || '').toLowerCase().includes('application/json') ||
      (req.method === 'POST' && !String(req.headers?.accept || '').toLowerCase().includes('text/html'));

    if (isOwnerTriage) {
      const triage = verifyOwnerLeadTriageToken(rawToken);
      if (!triage) {
        if (wantsJson) {
          return res.status(400).json({ ok: false, error: 'Invalid Or Expired Owner Triage Token.' });
        }
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        return res.status(400).send(
          renderHtmlPage({
            title: 'Invalid Triage Link | Smarter.Poker',
            heading: 'Triage Link Invalid Or Expired',
            message: 'This 14-day signed triage link has expired or could not be verified. Open the Growth Leads CRM directly to update this lead.',
            ok: false,
            ctaHref: 'https://smarter.poker/admin/growth-leads',
            ctaLabel: 'Open Growth Leads CRM',
          })
        );
      }

      const adm = getServiceSupabase();
      if (!adm) {
        return res.status(503).json({ ok: false, error: 'Database Service Unavailable.' });
      }

      const nowIso = new Date().toISOString();
      const snoozeUntilIso = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
      const mappedTriageStatus =
        triage.action === 'snooze_7d' ? 'snoozed' : triage.action;

      if (triage.leadTable === 'captured') {
        const { data: capRow, error: capReadErr } = await adm
          .from('growth_captured_leads')
          .select('id, email, phone_e164, tool_config')
          .eq('id', triage.leadId)
          .maybeSingle();

        if (capReadErr || !capRow) {
          return res.status(404).json({ ok: false, error: 'Captured Lead Not Found.' });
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

        const dbTriageCol = ['new', 'contacted', 'vip_starred', 'snooze_7d', 'suppressed'].includes(triage.action)
          ? triage.action
          : 'contacted';
        const { data: updCap, error: updCapErr } = await adm
          .from('growth_captured_leads')
          .update({ tool_config: nextTc, triage_status: dbTriageCol, updated_at: nowIso })
          .eq('id', capRow.id)
          .select('id')
          .maybeSingle();

        if (updCapErr || !updCap) {
          return res.status(500).json({ ok: false, error: 'Failed To Save Lead Triage Status.' });
        }

        if (triage.action === 'suppressed') {
          const supPayloads = [];
          if (typeof capRow.email === 'string' && capRow.email.trim()) {
            supPayloads.push({
              suppression_type: 'email',
              normalized_value: capRow.email.trim().toLowerCase(),
              reason: 'owner_mobile_triage_suppress',
            });
          }
          if (typeof capRow.phone_e164 === 'string' && capRow.phone_e164.trim()) {
            supPayloads.push({
              suppression_type: 'phone',
              normalized_value: capRow.phone_e164.trim(),
              reason: 'owner_mobile_triage_suppress',
            });
          }
          if (supPayloads.length > 0) {
            const { data: supRows, error: supErr } = await adm
              .from('growth_suppressions')
              .upsert(supPayloads, { onConflict: 'suppression_type,normalized_value' })
              .select('id');
            if (supErr) void supRows;
          }
        }
      } else {
        const { data: socRow, error: socReadErr } = await adm
          .from('growth_social_leads')
          .select('id, normalized_handle, status, admin_notes')
          .eq('id', triage.leadId)
          .maybeSingle();

        if (socReadErr || !socRow) {
          return res.status(404).json({ ok: false, error: 'Social Lead Not Found.' });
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
        } else if (triage.action === 'snooze_7d') {
          socPatch.next_anniversary_remind_at = snoozeUntilIso.slice(0, 10);
        }

        const { data: updSoc, error: updSocErr } = await adm
          .from('growth_social_leads')
          .update(socPatch)
          .eq('id', socRow.id)
          .select('id')
          .maybeSingle();

        if (updSocErr || !updSoc) {
          return res.status(500).json({ ok: false, error: 'Failed To Save Social Triage Status.' });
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
          message: 'Your 1-tap mobile triage action has been recorded in the Smarter.Poker Growth Leads CRM.',
          ok: true,
          ctaHref: 'https://smarter.poker/admin/growth-leads',
          ctaLabel: 'Open Growth Leads CRM',
        })
      );
    }

    const contactKey = verifyGrowthUnsubscribeToken(rawToken);

    if (!contactKey) {
      if (req.method === 'GET') {
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        return res.status(400).send(
          renderHtmlPage({
            title: 'Invalid Unsubscribe Link | Smarter.Poker',
            heading: 'Unsubscribe Link Invalid Or Expired',
            message: 'This unsubscribe link could not be verified. Reply STOP to any SMS or contact support@smarter.poker to update your contact preferences.',
            ok: false,
          })
        );
      }
      return res.status(400).json({ ok: false, error: 'Invalid Or Expired Unsubscribe Token.' });
    }

    const colonIdx = contactKey.indexOf(':');
    const rawType = colonIdx > 0 ? contactKey.slice(0, colonIdx) : '';
    const rawVal = colonIdx > 0 ? contactKey.slice(colonIdx + 1).trim() : '';
    if (!['email', 'phone', 'handle'].includes(rawType) || !rawVal) {
      return res.status(400).json({ ok: false, error: 'Malformed Contact Token.' });
    }

    const normalizedValue = rawType === 'phone' ? rawVal : rawVal.toLowerCase();

    const adm = getServiceSupabase();
    if (!adm) {
      return res.status(503).json({ ok: false, error: 'Database Service Unavailable.' });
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
      return res.status(500).json({ ok: false, error: 'Could Not Save Unsubscribe Preference.' });
    }

    if (req.method === 'GET') {
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      return res.status(200).send(
        renderHtmlPage({
          title: 'Unsubscribed | Smarter.Poker',
          heading: 'You Have Been Unsubscribed',
          message: 'Your contact has been added to our Do-Not-Contact suppression list and will no longer receive Smarter.Poker game tool alerts.',
          ok: true,
        })
      );
    }

    return res.status(200).json({
      ok: true,
      suppressionType: supRow.suppression_type,
    });
  } catch (err) {
    try { reportApiError(err, req); } catch { /* noop */ }
    if (!res.headersSent) {
      return res.status(500).json({ ok: false, error: 'Internal Server Error' });
    }
  }
}
