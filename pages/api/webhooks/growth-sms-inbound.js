/**
 * POST /api/webhooks/growth-sms-inbound
 * ============================================================================
 * Two-Way Scan-To-Text & Waitlist Auto-Promotion Twilio Inbound Webhook
 *
 * Security:
 *  - Fails closed (`503`) if `TWILIO_AUTH_TOKEN` is not configured.
 *  - Verifies `X-Twilio-Signature` HMAC-SHA1 in constant time via `signatureValid`
 *    (`401` on invalid signature).
 *
 * Commands (`From` E.164 + `Body`):
 *  - `STOP` / `UNSUBSCRIBE` / `CANCEL` / `QUIT`: upserts `growth_suppressions`
 *    (`phone`, `From`, `'sms_stop'`) and returns TwiML opt-out confirmation.
 *  - `OUT <TABLE_CODE>`: marks player `'declined'` and atomically promotes the
 *    oldest `'waitlist'` player for `<TABLE_CODE>` to `'confirmed'`.
 *  - `JOIN <TABLE_CODE>` / `IN <TABLE_CODE>` (or any message containing a
 *    `[A-Z]{2}-[A-Z0-9]{4,12}` table code): checks seat cap vs `max_seats`,
 *    upserts `growth_captured_leads`, increments event counters, and replies
 *    with TwiML pocket blind clock link.
 */

import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit.js';
import { getServiceSupabase } from '../../../src/lib/apiSupabase.js';
import { reportApiError } from '../../../src/lib/apiErrorHandler.js';
import { signatureValid } from '../../../src/lib/sms/twilioSignature.mjs';
import {
  ALLOWED_VERTICALS,
  generateTableCode,
  inferVerticalFromTableCode,
  normalizePhoneE164,
  toDbGrowthVertical,
} from '../../../src/lib/growth/pokerLeadEngine.mjs';
import { issueProgressiveCaptureToken } from '../../../src/lib/growth/pokerLeadTokens.server.mjs';

const OPT_OUT_WORDS = new Set(['STOP', 'STOPALL', 'UNSUBSCRIBE', 'CANCEL', 'END', 'QUIT']);
const TABLE_CODE_FIND_RE = /\b([A-Z]{2,4}-[A-Z0-9]{4,16})\b/;
const SITE_ORIGIN = 'https://smarter.poker';

function escXml(raw) {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function sendTwiml(res, messageText = '') {
  res.setHeader('Content-Type', 'text/xml; charset=utf-8');
  const msgNode = messageText ? `<Message>${escXml(messageText)}</Message>` : '';
  return res.status(200).send(`<?xml version="1.0" encoding="UTF-8"?><Response>${msgNode}</Response>`);
}

export function growthSmsCallbackUrl(req) {
  const explicit = String(process.env.TWILIO_GROWTH_INBOUND_WEBHOOK_URL || '').trim();
  if (explicit) return explicit;
  const proto = String(req?.headers?.['x-forwarded-proto'] || 'https').split(',')[0].trim();
  const host = String(req?.headers?.['x-forwarded-host'] || req?.headers?.host || 'smarter.poker').split(',')[0].trim();
  return `${proto}://${host}/api/webhooks/growth-sms-inbound`;
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Allow', 'POST');

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }
  if (!applyRateLimit(req, res, LIMITS.write)) return;

  const authToken = String(process.env.TWILIO_AUTH_TOKEN || '').trim();
  if (!authToken) {
    return res.status(503).json({ error: 'Twilio Inbound Webhook Is Not Configured.' });
  }

  const params = req.body && typeof req.body === 'object' ? req.body : {};
  const sigHeader = req.headers?.['x-twilio-signature'] || '';
  if (!signatureValid(authToken, growthSmsCallbackUrl(req), params, sigHeader)) {
    return res.status(401).json({ error: 'Invalid Twilio Signature.' });
  }

  try {
    const adm = getServiceSupabase();
    if (!adm) {
      return res.status(503).json({ error: 'Database Service Unavailable.' });
    }

    const fromPhone = normalizePhoneE164(params.From);
    const rawBody = String(params.Body || '').trim();
    if (!fromPhone || !rawBody) {
      return sendTwiml(res, '');
    }

    const upperBody = rawBody.toUpperCase();
    const firstWord = upperBody.split(/\s+/)[0] || '';

    // 1. Carrier / Handset STOP Compliance
    if (OPT_OUT_WORDS.has(firstWord)) {
      const { data: supRow, error: supErr } = await adm
        .from('growth_suppressions')
        .upsert(
          {
            suppression_type: 'phone',
            normalized_value: fromPhone,
            reason: 'sms_stop',
          },
          { onConflict: 'suppression_type,normalized_value' }
        )
        .select('id')
        .maybeSingle();
      if (supErr || !supRow) {
        return res.status(500).json({ error: 'Could Not Record SMS Opt-Out Suppression.' });
      }

      return sendTwiml(
        res,
        'Smarter.Poker: You have opted out of table and waitlist SMS alerts. No further texts will be sent.'
      );
    }

    const codeMatch = upperBody.match(TABLE_CODE_FIND_RE);
    const tableCode = codeMatch ? codeMatch[1] : null;

    // 2. OUT <TABLE_CODE>: Release Seat & Promote Oldest Waitlist Player
    if (firstWord === 'OUT') {
      let targetCode = tableCode;
      if (!targetCode) {
        const { data: latestRow, error: latErr } = await adm
          .from('growth_captured_leads')
          .select('parent_table_code')
          .eq('phone_e164', fromPhone)
          .not('parent_table_code', 'is', null)
          .order('updated_at', { ascending: false })
          .limit(1)
          .maybeSingle();
        if (!latErr && latestRow?.parent_table_code) {
          targetCode = latestRow.parent_table_code;
        }
      }

      if (!targetCode) {
        return sendTwiml(res, 'Smarter.Poker: Reply OUT followed by your table code (for example OUT HG-234567) to release a seat.');
      }

      const { data: matchingRows, error: matchErr } = await adm
        .from('growth_captured_leads')
        .select('id, seat_status')
        .eq('phone_e164', fromPhone)
        .eq('parent_table_code', targetCode)
        .limit(10);

      if (matchErr || !Array.isArray(matchingRows) || matchingRows.length === 0) {
        return sendTwiml(res, `Smarter.Poker: No active seat reservation found for ${targetCode}. (Reply STOP to opt out)`);
      }

      const wasConfirmed = matchingRows.some((r) => r.seat_status === 'confirmed');
      const ids = matchingRows.map((r) => r.id).slice(0, 10);

      const { data: declinedRows, error: decErr } = await adm
        .from('growth_captured_leads')
        .update({
          seat_status: 'declined',
          assigned_table_number: null,
          assigned_seat_number: null,
          updated_at: new Date().toISOString(),
        })
        // in-list: bounded max 10 rows for this phone + table_code
        .in('id', ids)
        .select('id');
      if (decErr || !Array.isArray(declinedRows) || declinedRows.length === 0) {
        return res.status(500).json({ error: 'Could Not Release Seat Reservation.' });
      }

      let promoted = false;
      if (wasConfirmed) {
        const { data: waitCand, error: waitErr } = await adm
          .from('growth_captured_leads')
          .select('id')
          .eq('parent_table_code', targetCode)
          .eq('seat_status', 'waitlist')
          .order('created_at', { ascending: true })
          .limit(1)
          .maybeSingle();

        if (!waitErr && waitCand?.id) {
          const { data: promRow, error: promErr } = await adm
            .from('growth_captured_leads')
            .update({
              seat_status: 'confirmed',
              updated_at: new Date().toISOString(),
            })
            .eq('id', waitCand.id)
            .eq('seat_status', 'waitlist')
            .select('id')
            .maybeSingle();
          promoted = !promErr && Boolean(promRow?.id);
        }

        if (!promoted) {
          const { data: cntRes, error: cntErr } = await adm.rpc('fn_growth_increment_event_counters', {
            p_table_code: targetCode,
            p_invite_delta: 0,
            p_rsvp_delta: -1,
            p_sponsor_delta: 0,
            p_sponsor_slot: null,
          });
          if (cntErr) void cntRes;
        }
      }

      return sendTwiml(
        res,
        `Seat released for ${targetCode}. ${promoted ? 'Next waitlist player promoted!' : 'Host roster updated.'} (Reply STOP to opt out)`
      );
    }

    // 3. JOIN <TABLE_CODE> / IN <TABLE_CODE> / Any Message With Valid Table Code
    if (tableCode) {
      // Clear any prior phone suppression because the user explicitly texted in to join
      const { data: clearedSup, error: clrErr } = await adm
        .from('growth_suppressions')
        .delete()
        .eq('suppression_type', 'phone')
        .eq('normalized_value', fromPhone)
        .select('id');
      if (clrErr) void clearedSup;

      const { data: hostRow, error: hostErr } = await adm
        .from('growth_captured_leads')
        .select('id, vertical, max_seats, tool_config')
        .eq('table_code', tableCode)
        .maybeSingle();

      const hostLogicalVert =
        !hostErr && hostRow
          ? (hostRow.tool_config?.verticalSubtype === 'creators' ? 'creators' : hostRow.vertical)
          : null;
      const logicalVertical =
        hostLogicalVert && ALLOWED_VERTICALS.includes(hostLogicalVert)
          ? hostLogicalVert
          : inferVerticalFromTableCode(tableCode, 'home_games');
      const dbVertical = toDbGrowthVertical(logicalVertical);
      const maxSeats = !hostErr && hostRow?.max_seats ? Number(hostRow.max_seats) : 9;
      const contactKey = `phone:${fromPhone}`;

      const { data: existingPlayer, error: exErr } = await adm
        .from('growth_captured_leads')
        .select('id, table_code, seat_status, parent_table_code, tool_config')
        .eq('vertical', dbVertical)
        .eq('contact_key', contactKey)
        .maybeSingle();
      if (exErr) {
        return res.status(500).json({ error: 'Could Not Check Existing Seat.' });
      }

      let confirmedQuery = adm
        .from('growth_captured_leads')
        .select('id', { count: 'exact', head: true })
        .eq('parent_table_code', tableCode)
        .eq('seat_status', 'confirmed');
      if (existingPlayer?.id) {
        confirmedQuery = confirmedQuery.neq('id', existingPlayer.id);
      }
      const { count: confirmedCount, error: cntErr } = await confirmedQuery;
      const seatStatus = !cntErr && Number(confirmedCount || 0) >= maxSeats ? 'waitlist' : 'confirmed';

      const existingTc =
        existingPlayer?.tool_config && typeof existingPlayer.tool_config === 'object' && !Array.isArray(existingPlayer.tool_config)
          ? existingPlayer.tool_config
          : {};
      const nextTc =
        logicalVertical === 'creators'
          ? { ...existingTc, verticalSubtype: 'creators' }
          : existingTc;

      const { tokenHash } = issueProgressiveCaptureToken(contactKey, dbVertical);
      const { data: savedRow, error: saveErr } = await adm
        .from('growth_captured_leads')
        .upsert(
          {
            capture_token_hash: tokenHash,
            table_code: existingPlayer?.table_code || generateTableCode(logicalVertical),
            vertical: dbVertical,
            role_type: 'table_player',
            phone_e164: fromPhone,
            contact_key: contactKey,
            sms_opt_in: true,
            parent_table_code: tableCode,
            seat_status: seatStatus,
            step_completed: 1,
            tool_config: nextTc,
            landing_path: `/table-scan/${tableCode}`,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'vertical,contact_key' }
        )
        .select('id, table_code, seat_status')
        .maybeSingle();

      if (saveErr || !savedRow) {
        return res.status(500).json({ error: 'Could Not Record SMS Check-In.' });
      }

      const wasAlreadyConfirmedHere =
        Boolean(existingPlayer) &&
        existingPlayer.parent_table_code === tableCode &&
        existingPlayer.seat_status === 'confirmed';

      if (!wasAlreadyConfirmedHere && seatStatus === 'confirmed') {
        const { data: evCnt, error: evCntErr } = await adm.rpc('fn_growth_increment_event_counters', {
          p_table_code: tableCode,
          p_invite_delta: 0,
          p_rsvp_delta: 1,
          p_sponsor_delta: 0,
          p_sponsor_slot: null,
        });
        if (evCntErr) void evCnt;
      }

      const scanLink = new URL(`/table-scan/${encodeURIComponent(tableCode)}`, SITE_ORIGIN).href;
      return sendTwiml(
        res,
        `Seat Checked In (${seatStatus})! Open Live Pocket Blind Clock: ${scanLink} (Reply STOP to opt out)`
      );
    }

    return sendTwiml(
      res,
      'Smarter.Poker: Text JOIN followed by your table code (for example JOIN HG-234567) to check in, OUT <code> to release your seat, or STOP to opt out.'
    );
  } catch (err) {
    try { reportApiError(err, req); } catch { /* noop */ }
    if (!res.headersSent) {
      return res.status(500).json({ error: 'Internal Server Error' });
    }
  }
}
