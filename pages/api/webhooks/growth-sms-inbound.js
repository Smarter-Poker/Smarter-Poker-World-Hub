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
  assignAndBalanceMultiTableSeats,
  generateSixCharLiveClockCode,
  generateTableCode,
  inferVerticalFromTableCode,
  normalizePhoneE164,
  parseOfflineToOnlineSmsKeyword,
  toDbGrowthRoleType,
  toDbGrowthVertical,
} from '../../../src/lib/growth/pokerLeadEngine.mjs';
export { parseOfflineToOnlineSmsKeyword };
import {
  generateRandomHex,
  issueProgressiveCaptureToken,
} from '../../../src/lib/growth/pokerLeadTokens.server.mjs';

const OPT_OUT_WORDS = new Set(['STOP', 'STOPALL', 'UNSUBSCRIBE', 'CANCEL', 'END', 'QUIT', 'OPTOUT']);
const OPT_IN_WORDS = new Set(['START', 'UNSTOP', 'YES']);
const TABLE_CODE_FIND_RE = /\b([A-Z]{2,4}-[A-Z0-9]{4,16})\b|(?:^(?:JOIN|IN|OUT)\s+([A-Z0-9]{6})\b)/;
const RESERVED_SIX_CHAR_WORDS = new Set([
  'CANCEL',
  'UNSTOP',
  'OPTOUT',
  'LEAGUE',
  'PLEASE',
  'THANKS',
]);
const SITE_ORIGIN = 'https://smarter.poker';
const OWNER_USER_ID = '47965354-0e56-43ef-931c-ddaab82af765';
const DEFAULT_OWNER_SMS_PHONE = '+17088863172';
const OWNER_PHONE_ENV_KEYS = [
  'OWNER_ALERT_PHONE',
  'OWNER_ALERT_SMS_TO',
  'OWNER_ALERT_PHONE_E164',
  'OWNER_FORWARD_SMS_PHONE',
  'ALERT_SMS_TO',
];

function isProtectedOwnerHandset(phone, matchedProfiles, env = process.env) {
  if (
    Array.isArray(matchedProfiles) &&
    matchedProfiles.some((p) => p && String(p.id || '').trim() === OWNER_USER_ID)
  ) {
    return true;
  }
  const norm = normalizePhoneE164(phone);
  if (!norm) return false;
  if (norm === DEFAULT_OWNER_SMS_PHONE) return true;
  const src = env && typeof env === 'object' ? env : {};
  return OWNER_PHONE_ENV_KEYS.some((k) => normalizePhoneE164(src[k]) === norm);
}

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

export async function mirrorCarrierSmsOptStateBestEffort(adm, { fromPhone, optingOut, params, nowIso }) {
  try {
    const digits10 = fromPhone.startsWith('+1') ? fromPhone.slice(2) : null;
    const candidates = digits10 ? [fromPhone, digits10, `1${digits10}`] : [fromPhone];
    const { data: matchedProfiles, error: profErr } = await adm
      .from('profiles')
      .select('id')
      // in-list: bounded max 3 phone formats for a single handset
      .in('phone', candidates.slice(0, 3))
      .limit(20);
    const profiles = !profErr && Array.isArray(matchedProfiles) ? matchedProfiles : [];
    const isOwnerHandset = isProtectedOwnerHandset(fromPhone, profiles, process.env);

    if (!optingOut || !isOwnerHandset) {
      const smsKey = `sms:${fromPhone}`.toLowerCase();
      const { data: subRows, error: subReadErr } = await adm
        .from('newsletter_subscribers')
        .select('id')
        .eq('email', smsKey)
        .limit(20);

      const existingSubs = !subReadErr && Array.isArray(subRows) ? subRows : [];
      if (existingSubs.length > 0) {
        const { data: updSub, error: updSubErr } = await adm
          .from('newsletter_subscribers')
          .update({
            is_active: !optingOut,
            unsubscribed_at: optingOut ? nowIso : null,
            source: optingOut ? 'sms_opt_out' : 'sms_opt_in',
          })
          // in-list: bounded max 20 sms:<phone> subscriber rows
          .in(
            'id',
            existingSubs.map((r) => r.id).slice(0, 20)
          )
          .select('id');
        if (updSubErr) void updSub;
      } else {
        const insertPayload = {
          email: smsKey,
          is_active: !optingOut,
          unsubscribed_at: optingOut ? nowIso : null,
          source: optingOut ? 'sms_opt_out' : 'sms_opt_in',
          ...(!optingOut ? { subscribed_at: nowIso } : {}),
        };
        const { data: insSub, error: insSubErr } = await adm
          .from('newsletter_subscribers')
          .insert(insertPayload)
          .select('id');
        if (insSubErr) void insSub;
      }
    }

    if (optingOut && !isOwnerHandset) {
      const rawSid = String(params?.MessageSid || params?.SmsSid || '').trim();
      const stopSid = (
        rawSid
          ? `inbound-stop-${rawSid}`
          : `inbound-stop-${generateRandomHex(8)}`
      ).slice(0, 64);
      const { data: recRow, error: recErr } = await adm
        .from('sms_delivery_receipts')
        .upsert(
          {
            sid: stopSid,
            to_number: fromPhone.slice(0, 32),
            status: 'failed',
            error_code: 21610,
            error_message: 'Inbound STOP opt-out received',
            updated_at: nowIso,
          },
          { onConflict: 'sid' }
        )
        .select('sid');
      if (recErr) void recRow;
    }

    for (const p of profiles) {
      if (!p?.id || (optingOut && p.id === OWNER_USER_ID)) continue;
      const { data: npRow, error: npErr } = await adm
        .from('notification_preferences')
        .upsert(
          {
            user_id: p.id,
            sms_enabled: !optingOut,
            updated_at: nowIso,
          },
          { onConflict: 'user_id' }
        )
        .select('user_id');
      if (npErr) void npRow;
    }
  } catch {
    /* non-fatal cross-table SMS opt mirror */
  }
}

async function computeSmsBalancedSeat(adm, { parentTableCode, excludeLeadId = null, playerKey, maxSeats = 9, persistTargetLeadId = null }) {
  const maxPerTable = maxSeats >= 2 && maxSeats <= 10 ? maxSeats : 9;
  const { data: peers, error: peersErr } = await adm
    .from('growth_captured_leads')
    .select('id, contact_key, display_name, assigned_table_number, assigned_seat_number')
    .eq('parent_table_code', parentTableCode)
    .eq('seat_status', 'confirmed')
    .order('created_at', { ascending: true })
    .limit(500);

  if (peersErr) {
    return { assignedTableNumber: 1, assignedSeatNumber: 1 };
  }

  const otherPeers = (Array.isArray(peers) ? peers : []).filter(
    (p) => p?.id && p.id !== excludeLeadId
  );
  let running = [];
  const rowByKey = new Map();
  for (const peer of otherPeers) {
    const pKey = String(peer.contact_key || peer.id).trim().toLowerCase();
    rowByKey.set(pKey, peer);
    if (peer.assigned_table_number && peer.assigned_seat_number) {
      running.push({
        playerKey: pKey,
        displayName: peer.display_name || 'Player',
        tableNumber: peer.assigned_table_number,
        seatNumber: peer.assigned_seat_number,
      });
    } else {
      running = assignAndBalanceMultiTableSeats({
        existingAssignments: running,
        newPlayer: { playerKey: pKey, displayName: peer.display_name || 'Player' },
        maxPerTable,
      }).assignments;
    }
  }

  const normKey = String(playerKey).trim().toLowerCase();
  const drawn = assignAndBalanceMultiTableSeats({
    existingAssignments: running,
    newPlayer: { playerKey: normKey, displayName: 'SMS Player' },
    maxPerTable,
  });

  const assignedTableNumber = drawn.newlySeated?.tableNumber ?? 1;
  const assignedSeatNumber = drawn.newlySeated?.seatNumber ?? 1;
  const nowIso = new Date().toISOString();

  for (const finalSeat of drawn.assignments) {
    if (finalSeat.playerKey === normKey) continue;
    const peer = rowByKey.get(finalSeat.playerKey);
    if (
      peer &&
      (peer.assigned_table_number !== finalSeat.tableNumber ||
        peer.assigned_seat_number !== finalSeat.seatNumber)
    ) {
      const { data: peerUpd, error: peerErr } = await adm
        .from('growth_captured_leads')
        .update({
          assigned_table_number: finalSeat.tableNumber,
          assigned_seat_number: finalSeat.seatNumber,
          updated_at: nowIso,
        })
        .eq('id', peer.id)
        .select('id');
      if (peerErr) void peerUpd;
    }
  }

  if (persistTargetLeadId) {
    const { data: selfUpd, error: selfErr } = await adm
      .from('growth_captured_leads')
      .update({
        assigned_table_number: assignedTableNumber,
        assigned_seat_number: assignedSeatNumber,
        updated_at: nowIso,
      })
      .eq('id', persistTargetLeadId)
      .select('id');
    if (selfErr) void selfUpd;
  }

  return { assignedTableNumber, assignedSeatNumber };
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Allow', 'POST');

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  const authToken = String(process.env.TWILIO_AUTH_TOKEN || '').trim();
  if (!authToken) {
    return res.status(503).json({ error: 'Twilio Inbound Webhook Is Not Configured.' });
  }

  const params = req.body && typeof req.body === 'object' ? req.body : {};
  const sigHeader = req.headers?.['x-twilio-signature'] || '';
  if (!signatureValid(authToken, growthSmsCallbackUrl(req), params, sigHeader)) {
    return res.status(401).json({ error: 'Invalid Twilio Signature.' });
  }

  // Cryptographic X-Twilio-Signature is verified above: never apply shared-IP rate
  // limiting to signed Twilio webhooks so live table check-in bursts and carrier
  // STOP opt-outs are never 429-dropped.
  void applyRateLimit;
  void LIMITS;

  try {
    const adm = getServiceSupabase();
    if (!adm) {
      return res.status(503).json({ error: 'Database Service Unavailable.' });
    }

    const rawReplaySid = String(params?.MessageSid || params?.SmsSid || '').trim();
    if (rawReplaySid) {
      try {
        const { claimWebhookEventId } = await import(
          '../../../src/lib/security/webhookReplay.mjs'
        );
        if (typeof claimWebhookEventId === 'function') {
          const claim = await claimWebhookEventId(adm, {
            provider: 'twilio',
            eventId: rawReplaySid,
            ttlSeconds: 900,
          });
          if (claim?.duplicate) {
            return sendTwiml(res, '');
          }
        }
      } catch {
        /* best-effort replay deduplication in isolated VM tests */
      }
    }

    const fromPhone = normalizePhoneE164(params.From);
    const rawBody = String(params.Body || '').trim();
    if (!fromPhone || !rawBody) {
      return sendTwiml(res, '');
    }

    const nowIso = new Date().toISOString();
    const upperBody = rawBody.toUpperCase();
    const firstWord = (upperBody.split(/\s+/)[0] || '').replace(/[^A-Z]/g, '');

    // 1. Carrier / Handset STOP & START Compliance
    if (OPT_OUT_WORDS.has(firstWord) || String(params.OptOutType || '').trim().toUpperCase() === 'STOP') {
      const ownerPhones = [
        normalizePhoneE164(process.env.OWNER_ALERT_PHONE || ''),
        normalizePhoneE164(process.env.OWNER_ALERT_SMS_TO || ''),
        normalizePhoneE164(process.env.OWNER_ALERT_PHONE_E164 || ''),
        normalizePhoneE164(process.env.OWNER_FORWARD_SMS_PHONE || ''),
        normalizePhoneE164(process.env.ALERT_SMS_TO || ''),
        DEFAULT_OWNER_SMS_PHONE,
      ].filter(Boolean);
      const digits10 = fromPhone.startsWith('+1') ? fromPhone.slice(2) : null;
      const ownerLookupCandidates = digits10 ? [fromPhone, digits10, `1${digits10}`] : [fromPhone];
      let isOwnerProfile = false;
      try {
        const { data: profCheck } = await adm
          .from('profiles')
          .select('id')
          // in-list: bounded max 3 phone formats for a single handset
          .in('phone', ownerLookupCandidates.slice(0, 3))
          .limit(5);
        isOwnerProfile =
          Array.isArray(profCheck) && profCheck.some((p) => p?.id === OWNER_USER_ID);
      } catch {
        isOwnerProfile = false;
      }

      if (!ownerPhones.includes(fromPhone) && !isOwnerProfile) {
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
        try {
          const { recordUnifiedGrowthSuppression } = await import(
            '../../../src/lib/growth/growthEventLifecycle.server.mjs'
          );
          if (typeof recordUnifiedGrowthSuppression === 'function') {
            await recordUnifiedGrowthSuppression(adm, {
              phoneE164: fromPhone,
              channel: 'growth_sms_stop',
              reason: 'sms_stop',
              nowIso,
            });
          }
        } catch {
          /* non-blocking unified cross-channel suppression */
        }
      }

      await mirrorCarrierSmsOptStateBestEffort(adm, {
        fromPhone,
        optingOut: true,
        params,
        nowIso,
      });

      return sendTwiml(
        res,
        'Smarter.Poker: You have opted out of table and waitlist SMS alerts. No further texts will be sent.'
      );
    }

    const codeMatch = upperBody.match(TABLE_CODE_FIND_RE);
    const candidateSixChar = codeMatch?.[2] && !RESERVED_SIX_CHAR_WORDS.has(codeMatch[2])
      ? codeMatch[2]
      : null;
    const tableCode = codeMatch ? (codeMatch[1] || candidateSixChar) : null;

    if (OPT_IN_WORDS.has(firstWord) && !tableCode) {
      const { data: clearedSup, error: clrErr } = await adm
        .from('growth_suppressions')
        .delete()
        .eq('suppression_type', 'phone')
        .eq('normalized_value', fromPhone)
        .select('id');
      if (clrErr) void clearedSup;

      await mirrorCarrierSmsOptStateBestEffort(adm, {
        fromPhone,
        optingOut: false,
        params,
        nowIso,
      });

      return sendTwiml(
        res,
        'Smarter.Poker: SMS table and waitlist alerts re-enabled. Text JOIN followed by a table code to check in, or STOP to opt out.'
      );
    }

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
          updated_at: nowIso,
        })
        // in-list: bounded max 10 rows for this phone + table_code
        .in('id', ids)
        .select('id');
      if (decErr || !Array.isArray(declinedRows) || declinedRows.length === 0) {
        return res.status(500).json({ error: 'Could Not Release Seat Reservation.' });
      }

      let promoted = false;
      if (wasConfirmed) {
        const [clockCapRes, hostCapRes, charityCapRes, waitRes] = await Promise.all([
          Promise.resolve(
            adm.from('growth_live_clocks').select('max_seats').eq('table_code', targetCode).maybeSingle()
          ).catch(() => ({ data: null })),
          Promise.resolve(
            adm.from('growth_captured_leads').select('max_seats').eq('table_code', targetCode).maybeSingle()
          ).catch(() => ({ data: null })),
          Promise.resolve(
            adm.from('growth_charity_events').select('expected_players').eq('table_code', targetCode).maybeSingle()
          ).catch(() => ({ data: null })),
          adm
            .from('growth_captured_leads')
            .select('id, contact_key, display_name')
            .eq('parent_table_code', targetCode)
            .eq('seat_status', 'waitlist')
            .order('created_at', { ascending: true })
            .limit(1)
            .maybeSingle(),
        ]);

        const resolvedMax = Math.max(
          2,
          Number(
            clockCapRes?.data?.max_seats ||
              hostCapRes?.data?.max_seats ||
              charityCapRes?.data?.expected_players ||
              9
          )
        );

        if (!waitRes.error && waitRes.data?.id) {
          const { data: promRow, error: promErr } = await adm
            .from('growth_captured_leads')
            .update({
              seat_status: 'confirmed',
              updated_at: nowIso,
            })
            .eq('id', waitRes.data.id)
            .eq('seat_status', 'waitlist')
            .select('id, contact_key, display_name')
            .maybeSingle();
          if (!promErr && promRow?.id) {
            promoted = true;
            const seatDraw = await computeSmsBalancedSeat(adm, {
              parentTableCode: targetCode,
              excludeLeadId: promRow.id,
              playerKey: promRow.contact_key || promRow.id,
              maxSeats: resolvedMax,
              persistTargetLeadId: promRow.id,
            });
            try {
              const lifecycleMod = await import(
                '../../../src/lib/growth/growthEventLifecycle.server.mjs'
              );
              if (typeof lifecycleMod?.broadcastTableWebPush === 'function') {
                await lifecycleMod.broadcastTableWebPush(adm, targetCode, {
                  title: `Seat Open At Table ${targetCode}`,
                  body: `${promRow.display_name || 'Waitlisted Player'} Promoted To Table ${seatDraw.assignedTableNumber || 1}, Seat ${seatDraw.assignedSeatNumber || 1}.`,
                  url: `/table-scan/${encodeURIComponent(targetCode)}`,
                  tag: `waitlist-promoted-${targetCode}`,
                  data: {
                    promotedLeadId: promRow.id,
                    assignedTableNumber: seatDraw.assignedTableNumber,
                    assignedSeatNumber: seatDraw.assignedSeatNumber,
                  },
                });
              }
            } catch {
              /* best-effort waitlist promotion web push */
            }
          }
        }

        if (!promoted && typeof adm.rpc === 'function') {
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
      const { data: clearedSup, error: clrErr } = await adm
        .from('growth_suppressions')
        .delete()
        .eq('suppression_type', 'phone')
        .eq('normalized_value', fromPhone)
        .select('id');
      if (clrErr) void clearedSup;

      await mirrorCarrierSmsOptStateBestEffort(adm, {
        fromPhone,
        optingOut: false,
        params,
        nowIso,
      });

      const [
        { data: hostRow, error: hostErr },
        clockCapRes,
        charityCapRes,
      ] = await Promise.all([
        adm
          .from('growth_captured_leads')
          .select('id, vertical, max_seats, tool_config')
          .eq('table_code', tableCode)
          .maybeSingle(),
        Promise.resolve(
          adm.from('growth_live_clocks').select('max_seats, vertical').eq('table_code', tableCode).maybeSingle()
        ).catch(() => ({ data: null })),
        Promise.resolve(
          adm.from('growth_charity_events').select('expected_players').eq('table_code', tableCode).maybeSingle()
        ).catch(() => ({ data: null })),
      ]);

      const hostLogicalVert =
        !hostErr && hostRow
          ? (hostRow.tool_config?.verticalSubtype === 'creators' ? 'creators' : hostRow.vertical)
          : clockCapRes?.data?.vertical || null;
      const logicalVertical =
        hostLogicalVert && ALLOWED_VERTICALS.includes(hostLogicalVert)
          ? hostLogicalVert
          : inferVerticalFromTableCode(tableCode, 'home_games');
      const dbVertical = toDbGrowthVertical(logicalVertical);
      const maxSeats = Math.max(
        2,
        Number(
          clockCapRes?.data?.max_seats ||
            (!hostErr && hostRow?.max_seats) ||
            charityCapRes?.data?.expected_players ||
            9
        )
      );
      const scopedContactKey = `table:${tableCode}:phone:${fromPhone}`;

      const { data: existingPlayer, error: exErr } = await adm
        .from('growth_captured_leads')
        .select('id, table_code, seat_status, parent_table_code, contact_key, tool_config')
        .eq('vertical', dbVertical)
        .eq('contact_key', scopedContactKey)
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

      let assignedTableNumber = null;
      let assignedSeatNumber = null;
      if (seatStatus === 'confirmed') {
        const seatDraw = await computeSmsBalancedSeat(adm, {
          parentTableCode: tableCode,
          excludeLeadId: existingPlayer?.id || null,
          playerKey: scopedContactKey,
          maxSeats,
          persistTargetLeadId: null,
        });
        assignedTableNumber = seatDraw.assignedTableNumber;
        assignedSeatNumber = seatDraw.assignedSeatNumber;
      }

      const existingTc =
        existingPlayer?.tool_config && typeof existingPlayer.tool_config === 'object' && !Array.isArray(existingPlayer.tool_config)
          ? existingPlayer.tool_config
          : {};
      const nextTc =
        logicalVertical === 'creators'
          ? { ...existingTc, verticalSubtype: 'creators' }
          : existingTc;

      const { tokenHash } = issueProgressiveCaptureToken(scopedContactKey, dbVertical);
      const { data: savedRow, error: saveErr } = await adm
        .from('growth_captured_leads')
        .upsert(
          {
            capture_token_hash: tokenHash,
            table_code: existingPlayer?.table_code || generateTableCode(logicalVertical),
            vertical: dbVertical,
            role_type: 'table_player',
            phone_e164: fromPhone,
            contact_key: scopedContactKey,
            sms_opt_in: true,
            parent_table_code: tableCode,
            seat_status: seatStatus,
            assigned_table_number: assignedTableNumber,
            assigned_seat_number: assignedSeatNumber,
            step_completed: 1,
            tool_config: nextTc,
            landing_path: `/table-scan/${tableCode}`,
            updated_at: nowIso,
          },
          { onConflict: 'vertical,contact_key' }
        )
        .select('id, table_code, seat_status, assigned_table_number, assigned_seat_number')
        .maybeSingle();

      if (saveErr || !savedRow) {
        return res.status(500).json({ error: 'Could Not Record SMS Check-In.' });
      }

      const wasAlreadyConfirmedHere =
        Boolean(existingPlayer) &&
        existingPlayer.parent_table_code === tableCode &&
        existingPlayer.seat_status === 'confirmed';

      if (!wasAlreadyConfirmedHere && seatStatus === 'confirmed' && typeof adm.rpc === 'function') {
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
      const seatBadge =
        seatStatus === 'confirmed' && assignedTableNumber && assignedSeatNumber
          ? `confirmed - Table ${assignedTableNumber}, Seat ${assignedSeatNumber}`
          : seatStatus;
      return sendTwiml(
        res,
        `Seat Checked In (${seatBadge})! Open Live Pocket Blind Clock: ${scanLink} (Reply STOP to opt out)`
      );
    }

    // 3b. Phase 19 Offline-to-Online SMS Keyword Capture (CLOCK, HOME, CHARITY, BAR, DEMO + optional Partner Code)
    const smsKeywordMatch = parseOfflineToOnlineSmsKeyword(rawBody);
    if (smsKeywordMatch) {
      const { keyword, partnerCode, vertical: kwLogicalVertical, provisionsClock } = smsKeywordMatch;
      const kwDbVertical = toDbGrowthVertical(kwLogicalVertical);
      const kwContactKey = `phone:${fromPhone}`;
      const roleByVertical = {
        home_games: 'host',
        charities: 'charity_organizer',
        bar_leagues: 'bar_league_host',
        poker_clubs: 'club_manager',
      };
      const kwRoleType = toDbGrowthRoleType(
        roleByVertical[kwLogicalVertical] || 'host',
        kwDbVertical
      );

      const { data: clearedSup, error: clrSupErr } = await adm
        .from('growth_suppressions')
        .delete()
        .eq('suppression_type', 'phone')
        .eq('normalized_value', fromPhone)
        .select('id');
      if (clrSupErr) void clearedSup;

      await mirrorCarrierSmsOptStateBestEffort(adm, {
        fromPhone,
        optingOut: false,
        params,
        nowIso,
      });

      const { data: existingKwLead } = await Promise.resolve(
        adm
          .from('growth_captured_leads')
          .select('id, table_code, tool_config')
          .eq('vertical', kwDbVertical)
          .eq('contact_key', kwContactKey)
          .maybeSingle()
      ).catch(() => ({ data: null }));

      const existingKwTc =
        existingKwLead?.tool_config &&
        typeof existingKwLead.tool_config === 'object' &&
        !Array.isArray(existingKwLead.tool_config)
          ? existingKwLead.tool_config
          : {};

      let provisionedClockCode = null;
      let provisionedClockAt = nowIso;

      if (provisionsClock) {
        const prevCode =
          typeof existingKwTc.smsProvisionedClockCode === 'string' &&
          /^[A-Z0-9]{6}$/.test(existingKwTc.smsProvisionedClockCode)
            ? existingKwTc.smsProvisionedClockCode
            : null;
        const prevAtMs = existingKwTc.smsProvisionedClockAt
          ? Date.parse(String(existingKwTc.smsProvisionedClockAt))
          : NaN;
        const nowMs = Date.parse(nowIso);
        const within15Minutes =
          Boolean(prevCode) &&
          Number.isFinite(prevAtMs) &&
          Number.isFinite(nowMs) &&
          nowMs - prevAtMs >= 0 &&
          nowMs - prevAtMs <= 15 * 60 * 1000;

        if (within15Minutes) {
          provisionedClockCode = prevCode;
          provisionedClockAt = existingKwTc.smsProvisionedClockAt;
        } else {
          for (let attempt = 0; attempt < 4; attempt += 1) {
            const candCode = generateSixCharLiveClockCode();
            const { data: collision } = await Promise.resolve(
              adm
                .from('growth_live_clocks')
                .select('table_code')
                .eq('table_code', candCode)
                .maybeSingle()
            ).catch(() => ({ data: null }));
            if (!collision?.table_code) {
              provisionedClockCode = candCode;
              break;
            }
          }
          if (!provisionedClockCode) {
            provisionedClockCode = generateSixCharLiveClockCode();
          }

          const titleByKeyword = {
            CLOCK: 'Live Smart TV Poker Blind Clock',
            HOME: 'Home Game Smart TV Poker Clock',
            CHARITY: 'Charity Poker Gala Smart TV Clock',
            BAR: 'Bar Poker League Smart TV Clock',
          };
          const { error: clockInsErr } = await adm
            .from('growth_live_clocks')
            .upsert(
              {
                table_code: provisionedClockCode,
                vertical: kwDbVertical,
                event_title: titleByKeyword[keyword] || 'Live Smart TV Poker Clock',
                max_seats: 9,
                updated_at: nowIso,
              },
              { onConflict: 'table_code' }
            )
            .select('table_code');
          if (clockInsErr) {
            return res.status(500).json({ error: 'Could Not Provision Live Poker Clock.' });
          }
        }
      }

      const nextKwTc = {
        ...existingKwTc,
        smsKeyword: keyword,
        partnerCode: partnerCode || null,
        optedInViaSmsKeywordAt: nowIso,
        ...(provisionedClockCode
          ? {
              smsProvisionedClockCode: provisionedClockCode,
              smsProvisionedClockAt: provisionedClockAt,
            }
          : {}),
      };

      const { tokenHash } = issueProgressiveCaptureToken(kwContactKey, kwDbVertical);
      const { data: savedKwLead, error: kwSaveErr } = await adm
        .from('growth_captured_leads')
        .upsert(
          {
            capture_token_hash: tokenHash,
            table_code:
              provisionedClockCode ||
              existingKwLead?.table_code ||
              generateTableCode(kwLogicalVertical),
            vertical: kwDbVertical,
            role_type: kwRoleType,
            phone_e164: fromPhone,
            contact_key: kwContactKey,
            sms_opt_in: true,
            utm_source: 'sms_keyword',
            utm_campaign: keyword.toLowerCase(),
            ...(partnerCode && /^(?:CREATOR|DEALER)-/i.test(partnerCode)
              ? { dealer_referral_code: partnerCode }
              : {}),
            step_completed: 1,
            tool_config: nextKwTc,
            landing_path: provisionedClockCode
              ? `/tv/${provisionedClockCode}`
              : '/commander/demo',
            updated_at: nowIso,
          },
          { onConflict: 'vertical,contact_key' }
        )
        .select('id, table_code')
        .maybeSingle();

      if (kwSaveErr || !savedKwLead) {
        return res.status(500).json({ error: 'Could Not Record SMS Keyword Lead.' });
      }

      if (provisionsClock && provisionedClockCode) {
        return sendTwiml(
          res,
          `Smarter.Poker Live Clock Ready! Smart TV Clock: ${SITE_ORIGIN}/tv/${provisionedClockCode} | Player Check-In: ${SITE_ORIGIN}/table-scan/${provisionedClockCode} Reply STOP to opt out.`
        );
      }

      return sendTwiml(
        res,
        `Smarter.Poker Club Commander: Explore our 24/7 Club JAQK live sample floor: ${SITE_ORIGIN}/commander/demo | Self-Serve Club Setup: ${SITE_ORIGIN}/start/poker-club Reply STOP to opt out.`
      );
    }

    // 4. B2B Organizer Stateful Multi-Turn AI Closer (when an invited/captured B2B organizer replies by SMS without a table code)
    try {
      const {
        classifyAndDraftMultiTurnCloserReply,
        notifyOwnerOnInboundGrowthReply,
        parseB2BOrganizerSmsKeyword,
      } = await import('../../../src/lib/growth/growthEventLifecycle.server.mjs');
      const kwHit =
        typeof parseB2BOrganizerSmsKeyword === 'function'
          ? parseB2BOrganizerSmsKeyword(rawBody)
          : null;
      if (kwHit?.replyMessage) {
        const isSyntheticTestPhone = /^\+1555000\d*$/.test(fromPhone);
        try {
          const b2bDbVertical = toDbGrowthVertical(kwHit.vertical);
          const b2bRawRole =
            kwHit.vertical === 'poker_clubs'
              ? 'club_manager'
              : kwHit.vertical === 'charities'
                ? 'charity_organizer'
                : 'bar_league_director';
          const b2bDbRoleType = toDbGrowthRoleType(b2bRawRole, b2bDbVertical);
          const b2bContactKey = `phone:${fromPhone}`;

          const { data: clrB2bSup, error: clrB2bErr } = await adm
            .from('growth_suppressions')
            .delete()
            .eq('suppression_type', 'phone')
            .eq('normalized_value', fromPhone)
            .select('id');
          if (clrB2bErr) void clrB2bSup;

          await mirrorCarrierSmsOptStateBestEffort(adm, {
            fromPhone,
            optingOut: false,
            params,
            nowIso,
          });

          const { data: existingB2bLead } = await Promise.resolve(
            adm
              .from('growth_captured_leads')
              .select('id, capture_token_hash, table_code, step_completed, triage_status, whale_score, tool_config')
              .eq('vertical', b2bDbVertical)
              .eq('contact_key', b2bContactKey)
              .maybeSingle()
          ).catch(() => ({ data: null }));

          const existingB2bTc =
            existingB2bLead?.tool_config &&
            typeof existingB2bLead.tool_config === 'object' &&
            !Array.isArray(existingB2bLead.tool_config)
              ? existingB2bLead.tool_config
              : {};
          const nextTriage =
            existingB2bLead?.triage_status === 'converted' ? 'converted' : 'vip_starred';
          const nextWhaleScore = Math.max(93, Number(existingB2bLead?.whale_score || 93));
          const nextB2bTc = {
            ...existingB2bTc,
            ...(kwHit.vertical === 'bar_leagues' ? { verticalSubtype: 'bar_leagues' } : {}),
            b2bSmsKeyword: kwHit.keyword,
            b2bSmsReceivedAt: nowIso,
            triageStatus: nextTriage,
            whaleScore: nextWhaleScore,
            ...(isSyntheticTestPhone ? { isSyntheticProbe: true } : {}),
          };
          const { tokenHash: b2bTokenHash } = issueProgressiveCaptureToken(
            b2bContactKey,
            b2bDbVertical
          );
          const b2bLandingPath = kwHit.landingUrl
            ? new URL(kwHit.landingUrl, SITE_ORIGIN).pathname
            : '/commander/demo';

          const { data: savedB2bLead } = await adm
            .from('growth_captured_leads')
            .upsert(
              {
                capture_token_hash: existingB2bLead?.capture_token_hash || b2bTokenHash,
                table_code:
                  existingB2bLead?.table_code || generateTableCode(kwHit.vertical),
                vertical: b2bDbVertical,
                role_type: b2bDbRoleType,
                phone_e164: fromPhone,
                contact_key: b2bContactKey,
                sms_opt_in: true,
                step_completed: Math.max(1, Number(existingB2bLead?.step_completed || 1)),
                utm_source: 'twilio_b2b_sms',
                utm_medium: 'sms',
                utm_campaign: `b2b_keyword_${String(kwHit.keyword || 'b2b').toLowerCase()}`,
                triage_status: nextTriage,
                whale_score: nextWhaleScore,
                landing_path: b2bLandingPath,
                tool_config: nextB2bTc,
                updated_at: nowIso,
              },
              { onConflict: 'vertical,contact_key' }
            )
            .select('id, table_code, vertical, role_type, phone_e164, whale_score, triage_status, tool_config')
            .maybeSingle();

          if (!isSyntheticTestPhone && savedB2bLead?.id) {
            const lifecycleMod = await import('../../../src/lib/growth/growthEventLifecycle.server.mjs');
            const alertFn =
              lifecycleMod.notifyOwnerOnHighValueLead || lifecycleMod.sendInstantOwnerWhaleAlert;
            if (typeof alertFn === 'function') {
              await alertFn(adm, savedB2bLead, { reason: 'twilio_b2b_sms_keyword' }).catch(() => null);
            }
          }
        } catch {
          /* best-effort B2B keyword lead capture */
        }
        return sendTwiml(res, kwHit.replyMessage);
      }

      const [qRes, capRes] = await Promise.all([
        Promise.resolve(
          adm
            .from('growth_auto_outreach_queue')
            .select('id, prospect_email, organization_name, vertical, city, state, tracking_token, metadata')
            .eq('prospect_phone', fromPhone)
            .limit(1)
        ).catch(() => ({ data: [] })),
        Promise.resolve(
          adm
            .from('growth_captured_leads')
            .select('id, table_code, vertical, role_type, email, display_name, organization_name, triage_status, tool_config')
            .eq('phone_e164', fromPhone)
            .is('parent_table_code', null)
            .limit(1)
        ).catch(() => ({ data: [] })),
      ]);
      const matchedQ = Array.isArray(qRes?.data) ? qRes.data[0] || null : null;
      const matchedCap = Array.isArray(capRes?.data) ? capRes.data[0] || null : null;

      if (
        (matchedQ?.id || (matchedCap?.id && matchedCap.vertical !== 'online_players')) &&
        typeof classifyAndDraftMultiTurnCloserReply === 'function'
      ) {
        const prevHistory = Array.isArray(matchedQ?.metadata?.conversation_history)
          ? matchedQ.metadata.conversation_history
          : Array.isArray(matchedCap?.tool_config?.conversationHistory)
            ? matchedCap.tool_config.conversationHistory
            : [];
        const closer = classifyAndDraftMultiTurnCloserReply({
          text: rawBody,
          channel: 'sms',
          organizationName:
            matchedQ?.organization_name ||
            matchedCap?.organization_name ||
            matchedCap?.display_name ||
            '',
          senderName: matchedCap?.display_name || '',
          existingHistory: prevHistory,
          metadata: matchedQ?.metadata || {},
          row: matchedQ,
          nowIso,
        });

        if (closer.intent === 'unsubscribe') {
          const isOwnerHandset = isProtectedOwnerHandset(fromPhone, [], process.env);
          if (!isOwnerHandset) {
            await Promise.resolve(
              adm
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
            ).catch(() => null);
            const { recordUnifiedGrowthSuppression } = await import(
              '../../../src/lib/growth/growthEventLifecycle.server.mjs'
            );
            if (typeof recordUnifiedGrowthSuppression === 'function') {
              await recordUnifiedGrowthSuppression(adm, {
                phoneE164: fromPhone,
                email: matchedQ?.prospect_email || matchedCap?.email || null,
                channel: 'growth_sms_reply_optout',
                reason: 'sms_stop',
                nowIso,
              }).catch(() => null);
            }
          }
          if (matchedQ?.id) {
            await Promise.resolve(
              adm
                .from('growth_auto_outreach_queue')
                .update({
                  outreach_status: 'unsubscribed',
                  reply_intent: 'unsubscribe',
                  next_touch_after: null,
                  updated_at: nowIso,
                })
                .eq('id', matchedQ.id)
                .select('id')
            ).catch(() => null);
          }
          if (matchedCap?.id && !isOwnerHandset) {
            const prevTc =
              matchedCap.tool_config &&
              typeof matchedCap.tool_config === 'object' &&
              !Array.isArray(matchedCap.tool_config)
                ? matchedCap.tool_config
                : {};
            const prevSmsReplies = Array.isArray(prevTc.inboundSmsReplies)
              ? prevTc.inboundSmsReplies.filter((r) => r && typeof r === 'object')
              : [];
            const nextSmsReplies = [
              ...prevSmsReplies,
              {
                from: fromPhone,
                text: rawBody.slice(0, 500),
                intent: 'unsubscribe',
                receivedAt: nowIso,
              },
            ].slice(-25);
            await Promise.resolve(
              adm
                .from('growth_captured_leads')
                .update({
                  triage_status: 'suppressed',
                  tool_config: {
                    ...prevTc,
                    triageStatus: 'suppressed',
                    lastReplyIntent: 'unsubscribe',
                    inboundSmsReplies: nextSmsReplies,
                  },
                  updated_at: nowIso,
                })
                .eq('id', matchedCap.id)
                .select('id')
            ).catch(() => null);
          }
          return sendTwiml(
            res,
            'Smarter.Poker: You have opted out of organizer and table alerts. No further messages will be sent.'
          );
        }

        if (matchedQ?.id) {
          const prevMeta =
            matchedQ.metadata &&
            typeof matchedQ.metadata === 'object' &&
            !Array.isArray(matchedQ.metadata)
              ? matchedQ.metadata
              : {};
          await Promise.resolve(
            adm
              .from('growth_auto_outreach_queue')
              .update({
                outreach_status: 'replied',
                replied_at: nowIso,
                reply_intent: closer.intent,
                smart_reply_draft: closer.replyDraft,
                next_touch_after: null,
                metadata: {
                  ...prevMeta,
                  conversation_history: closer.conversationHistory,
                  last_closer_intent: closer.intent,
                },
                updated_at: nowIso,
              })
              .eq('id', matchedQ.id)
              .select('id')
          ).catch(() => null);
        }
        if (matchedCap?.id) {
          const prevTc =
            matchedCap.tool_config &&
            typeof matchedCap.tool_config === 'object' &&
            !Array.isArray(matchedCap.tool_config)
              ? matchedCap.tool_config
              : {};
          const prevSmsReplies = Array.isArray(prevTc.inboundSmsReplies)
            ? prevTc.inboundSmsReplies.filter((r) => r && typeof r === 'object')
            : [];
          const nextSmsReplies = [
            ...prevSmsReplies,
            {
              from: fromPhone,
              text: rawBody.slice(0, 500),
              intent: closer.intent,
              ...(closer.replyDraft ? { smartReplyDraft: closer.replyDraft } : {}),
              receivedAt: nowIso,
            },
          ].slice(-25);
          const nextTriageStatus =
            matchedCap.triage_status === 'converted' ? 'converted' : 'vip_starred';
          await Promise.resolve(
            adm
              .from('growth_captured_leads')
              .update({
                triage_status: nextTriageStatus,
                tool_config: {
                  ...prevTc,
                  triageStatus: nextTriageStatus,
                  conversationHistory: closer.conversationHistory,
                  lastReplyIntent: closer.intent,
                  ...(closer.replyDraft ? { smartReplyDraft: closer.replyDraft } : {}),
                  inboundSmsReplies: nextSmsReplies,
                },
                updated_at: nowIso,
              })
              .eq('id', matchedCap.id)
              .select('id')
          ).catch(() => null);
        }
        if (
          closer.requiresImmediateOwnerAlert &&
          typeof notifyOwnerOnInboundGrowthReply === 'function'
        ) {
          await notifyOwnerOnInboundGrowthReply(
            adm,
            matchedCap || null,
            {
              from: fromPhone,
              subject: `SMS ${closer.intent}`,
              text: rawBody,
              snippet: rawBody,
              intent: closer.intent,
              smartReplyDraft: closer.replyDraft,
              organizationName:
                matchedQ?.organization_name || matchedCap?.organization_name || '',
              receivedAt: nowIso,
            },
            {
              queueRows: matchedQ ? [matchedQ] : [],
              nowIso,
              skipReferralEnqueue: true,
            }
          ).catch(() => null);
        }
        // The owner was sent this draft above. It goes out only once automatic answers are approved.
        const { AUTO_REPLIES_APPROVED } = await import('../../../src/lib/growth/outreachIdentity.mjs');
        if (closer.smsReplyDraft && AUTO_REPLIES_APPROVED === true) {
          return sendTwiml(res, closer.smsReplyDraft);
        }
        return sendTwiml(res, '');
      }
    } catch {
      /* fallback to standard table check-in instructions */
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
