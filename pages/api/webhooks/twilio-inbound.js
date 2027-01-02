/**
 * POST /api/webhooks/twilio-inbound - Inbound SMS STOP / START compliance webhook
 *
 * Records carrier/handset opt-outs (STOP, STOPALL, UNSUBSCRIBE, CANCEL, END, QUIT)
 * and re-subscriptions (START, UNSTOP, YES) in newsletter_subscribers (as sms:<E.164>)
 * and mirrors opt-outs to notification_preferences when a profile owns that phone.
 *
 * Auth: Twilio X-Twilio-Signature (HMAC-SHA1 with TWILIO_AUTH_TOKEN). Fails closed.
 */
import crypto from 'crypto';
import { exactEmailPattern } from '../../../src/lib/security/exactEmailPattern.mjs';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { signatureValid } from '../../../src/lib/sms/twilioSignature.mjs';
import { sendablePhone } from '../../../src/lib/promoCampaigns/dispatch.mjs';
import { isSmsOptOutMessage, isProtectedOwnerPhone } from '../../../src/lib/sms/smsSafety.mjs';
import {
    ALLOWED_VERTICALS,
    assignAndBalanceMultiTableSeats,
    generateSixCharLiveClockCode,
    generateTableCode,
    inferVerticalFromTableCode,
    parseOfflineToOnlineSmsKeyword,
    toDbGrowthRoleType,
    toDbGrowthVertical,
} from '../../../src/lib/growth/pokerLeadEngine.mjs';
import { AUTO_REPLIES_APPROVED } from '../../../src/lib/growth/outreachIdentity.mjs';
import { issueProgressiveCaptureToken } from '../../../src/lib/growth/pokerLeadTokens.server.mjs';

const OPT_OUT_WORDS = new Set(['STOP', 'STOPALL', 'UNSUBSCRIBE', 'CANCEL', 'END', 'QUIT']);
const OPT_IN_WORDS = new Set(['START', 'UNSTOP', 'YES']);
const CARRIER_INFO_WORDS = new Set(['HELP', 'INFO']);
const GROWTH_SEAT_CMD_RE = /^(JOIN|IN|OUT)\s+((?:HG|PC|CH|CP|OP|CV|VN|CC|CM|BL|CR)-[A-Z0-9]{4,16}|(?!(?:CANCEL|UNSTOP|OPTOUT|LEAGUE|PLEASE|THANKS)\b)[A-Z0-9]{6})\b/i;
const BARE_OUT_CMD_RE = /^OUT$/i;
const BARE_TABLE_CODE_CMD_RE = /^((?:HG|PC|CH|CP|OP|CV|VN|CC|CM|BL|CR)-[A-Z0-9]{4,16})$/i;
const ANY_TABLE_CODE_TOKEN_RE = /\b(?:HG|PC|CH|CP|OP|CV|VN|CC|CM|BL|CR)-[A-Z0-9]{3,16}\b/i;
const NON_B2B_SMS_KEYWORDS = new Set([
    'STOP',
    'STOPALL',
    'UNSUBSCRIBE',
    'CANCEL',
    'END',
    'QUIT',
    'OPTOUT',
    'START',
    'UNSTOP',
    'YES',
    'HELP',
    'INFO',
    'IN',
    'OUT',
    'JOIN',
]);

export function parseB2BOrganizerSmsKeyword(rawBody) {
    const clean = String(rawBody ?? '').trim();
    if (!clean) return null;
    if (ANY_TABLE_CODE_TOKEN_RE.test(clean)) return null;

    const leadingToken = (clean.replace(/^[^A-Za-z0-9]+/, '').split(/[\s,.:;!?-]+/)[0] || '').toUpperCase();
    if (!leadingToken || NON_B2B_SMS_KEYWORDS.has(leadingToken)) return null;

    if (['DEMO', 'JAQK', 'CLUB', 'COMMANDER', 'ROI'].includes(leadingToken)) {
        const landingUrl =
            leadingToken === 'ROI'
                ? 'https://smarter.poker/club-commander/poker-room-roi-calculator'
                : 'https://smarter.poker/commander/demo';
        return {
            keyword: leadingToken,
            vertical: 'poker_clubs',
            landingUrl,
            replyMessage:
                'Smarter.Poker Club Commander: Explore our 24/7 live Club JAQK poker floor sandbox (Staff PIN 1234): https://smarter.poker/commander/demo | Model your room software savings: https://smarter.poker/club-commander/poker-room-roi-calculator (Reply STOP to opt out)',
        };
    }

    if (['CHARITY', 'GALA'].includes(leadingToken)) {
        return {
            keyword: leadingToken,
            vertical: 'charities',
            landingUrl: 'https://smarter.poker/start/charity-poker',
            replyMessage:
                'Smarter.Poker Charity Poker Night-In-A-Box: Launch your free 501(c)(3) Smart TV blind clock, QR seat draw & table-sponsor page: https://smarter.poker/start/charity-poker (Reply STOP to opt out)',
        };
    }

    if (leadingToken === 'LEAGUE') {
        return {
            keyword: leadingToken,
            vertical: 'bar_leagues',
            landingUrl: 'https://smarter.poker/start/bar-league',
            replyMessage:
                'Smarter.Poker Bar Poker League Hub: Launch your free Smart TV blind timer, QR table check-ins & season point standings: https://smarter.poker/start/bar-league (Reply STOP to opt out)',
        };
    }

    return null;
}
const OWNER_USER_ID = '47965354-0e56-43ef-931c-ddaab82af765';
const DEFAULT_OWNER_SMS_PHONE = '+17088863172';
const DEFAULT_ADMIN_LEADS_FALLBACK = { url: '/admin/leads' };
const REPLY_DEDUPE_WINDOW_MS = 15 * 60 * 1000;
const recentForwardedReplies = new Map();

function escTwimlXml(raw) {
    return String(raw ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;');
}

function sendTwimlResponse(res, messageText = '') {
    res.setHeader('Content-Type', 'text/xml; charset=utf-8');
    if (!messageText) {
        return res.status(200).send('<?xml version="1.0" encoding="UTF-8"?><Response></Response>');
    }
    return res
        .status(200)
        .send(`<?xml version="1.0" encoding="UTF-8"?><Response><Message>${escTwimlXml(messageText)}</Message></Response>`);
}

async function assignBalancedSeatForInboundSms(
    sb,
    { parentTableCode, excludeLeadId = null, playerKey, maxSeats = 9, persistTargetLeadId = null, nowIso }
) {
    const maxPerTable = maxSeats >= 2 && maxSeats <= 10 ? maxSeats : 9;
    const { data: peers, error: peersErr } = await sb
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

    for (const finalSeat of drawn.assignments) {
        if (finalSeat.playerKey === normKey) continue;
        const peer = rowByKey.get(finalSeat.playerKey);
        if (
            peer &&
            (peer.assigned_table_number !== finalSeat.tableNumber ||
                peer.assigned_seat_number !== finalSeat.seatNumber)
        ) {
            const { data: peerUpd, error: peerErr } = await sb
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
        const { data: selfUpd, error: selfErr } = await sb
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

export function twilioInboundCallbackUrl(req) {
    const explicit = (process.env.TWILIO_INBOUND_WEBHOOK_URL || '').trim();
    if (explicit) return explicit;
    const proto = String(req?.headers?.['x-forwarded-proto'] || 'https').split(',')[0].trim();
    const host = String(req?.headers?.['x-forwarded-host'] || req?.headers?.host || 'smarter.poker').split(',')[0].trim();
    return `${proto}://${host}/api/webhooks/twilio-inbound`;
}

export default async function handler(req, res) {
    res.setHeader('Cache-Control', 'no-store');
    if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

    const token = (process.env.TWILIO_AUTH_TOKEN || '').trim();
    const params = typeof req.body === 'object' && req.body ? req.body : {};
    if (!signatureValid(token, twilioInboundCallbackUrl(req), params, req.headers['x-twilio-signature'])) {
        return res.status(403).json({ error: 'Invalid signature' });
    }

    const rawReplaySid = String(params.MessageSid || params.SmsSid || '').trim();
    if (rawReplaySid) {
        try {
            const replaySb = createClient();
            const { claimWebhookEventId } = await import(
                '../../../src/lib/security/webhookReplay.mjs'
            );
            if (replaySb && typeof claimWebhookEventId === 'function') {
                const claim = await claimWebhookEventId(replaySb, {
                    provider: 'twilio',
                    eventId: rawReplaySid,
                    ttlSeconds: 900,
                });
                if (claim?.duplicate) {
                    return sendTwimlResponse(res, '');
                }
            }
        } catch {
            /* best-effort replay deduplication in isolated VM tests */
        }
    }

    const phone = sendablePhone(params.From);
    const keyword = String(params.Body || '').trim().toUpperCase().split(/\s+/)[0] || '';
    const isOptOut = isSmsOptOutMessage(params.Body, params.OptOutType);
    const nowIso = new Date().toISOString();

    if (phone && (isOptOut || OPT_OUT_WORDS.has(keyword) || OPT_IN_WORDS.has(keyword))) {
        const optingOut = isOptOut || OPT_OUT_WORDS.has(keyword);
        const smsKey = `sms:${phone}`;
        try {
            const sb = createClient();
            const digits10 = phone.startsWith('+1') ? phone.slice(2) : null;
            const candidates = digits10 ? [phone, digits10, `1${digits10}`] : [phone];
            // in-list: bounded to at most 3 phone representations for one handset
            const { data: matchedProfiles } = await sb
                .from('profiles')
                .select('id')
                .in('phone', candidates.slice(0, 3))
                .limit(20);

            const isOwnerHandset = isProtectedOwnerPhone({
                phone,
                matchedProfiles,
                env: process.env,
            });

            if (!optingOut || !isOwnerHandset) {
                const { data: existingRows } = await sb
                    .from('newsletter_subscribers')
                    .select('id')
                    .ilike('email', exactEmailPattern(smsKey))
                    .limit(20);

                const rows = Array.isArray(existingRows) ? existingRows : [];
                if (rows.length > 0) {
                    const { data: updSub, error: updSubErr } = await sb
                        .from('newsletter_subscribers')
                        .update({
                            is_active: !optingOut,
                            unsubscribed_at: optingOut ? nowIso : null,
                            source: optingOut ? 'sms_opt_out' : 'sms_opt_in',
                        })
                        // in-list: bounded sms:<phone> subscriber rows
                        .in('id', rows.map((r) => r.id).slice(0, 20))
                        .select('id');
                    if (updSubErr) void updSub;
                } else {
                    const insertPayload = {
                        email: smsKey.toLowerCase(),
                        is_active: !optingOut,
                        unsubscribed_at: optingOut ? nowIso : null,
                        source: optingOut ? 'sms_opt_out' : 'sms_opt_in',
                    };
                    if (!optingOut) {
                        insertPayload.subscribed_at = nowIso;
                    }
                    const { data: insSub, error: insSubErr } = await sb
                        .from('newsletter_subscribers')
                        .insert(insertPayload)
                        .select('id');
                    if (insSubErr) void insSub;
                }
            }

            if (optingOut) {
                if (!isOwnerHandset) {
                    const { data: gSup, error: gSupErr } = await sb
                        .from('growth_suppressions')
                        .upsert(
                            {
                                suppression_type: 'phone',
                                normalized_value: phone,
                                reason: 'sms_stop',
                            },
                            { onConflict: 'suppression_type,normalized_value' }
                        )
                        .select('id');
                    if (gSupErr) void gSup;
                    try {
                        const { recordUnifiedGrowthSuppression } = await import(
                            '../../../src/lib/growth/growthEventLifecycle.server.mjs'
                        );
                        if (typeof recordUnifiedGrowthSuppression === 'function') {
                            await recordUnifiedGrowthSuppression(sb, {
                                phoneE164: phone,
                                channel: 'twilio_sms_stop',
                                reason: 'sms_stop',
                                nowIso,
                            });
                        }
                    } catch {
                        /* non-blocking unified cross-channel suppression */
                    }
                }
            } else {
                const { data: gDel, error: gDelErr } = await sb
                    .from('growth_suppressions')
                    .delete()
                    .eq('suppression_type', 'phone')
                    .eq('normalized_value', phone)
                    .select('id');
                if (gDelErr) void gDel;
            }

            // Proactively record a 21610 receipt in sms_delivery_receipts on STOP so
            // trg_sms_receipt_suppresses_refused_number adds the handset to
            // smarter_private.sms_suppressed_numbers before any campaign dials Twilio again.
            if (optingOut && !isOwnerHandset) {
                const rawSid = String(params.MessageSid || params.SmsSid || '').trim();
                const stopSid = (rawSid ? `inbound-stop-${rawSid}` : `inbound-stop-${crypto.randomBytes(8).toString('hex')}`).slice(0, 64);
                const { data: recRow, error: recErr } = await sb
                    .from('sms_delivery_receipts')
                    .upsert(
                        {
                            sid: stopSid,
                            to_number: phone.slice(0, 32),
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

            // Mirror handset SMS opt-out (STOP) or re-subscription (START) strictly onto
            // `sms_enabled` without disabling `marketing_enabled` (so SMS STOP never kills
            // a player's Weekly Wire email subscription, and SMS START restores SMS delivery).
            for (const p of matchedProfiles || []) {
                if (!p?.id || (optingOut && p.id === OWNER_USER_ID)) continue;
                const { data: npRow, error: npErr } = await sb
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
        } catch (err) {
            console.error('[twilio-inbound]', String(err?.message || err));
        }
    } else if (
        phone &&
        (GROWTH_SEAT_CMD_RE.test(String(params.Body || '').trim()) ||
            BARE_OUT_CMD_RE.test(String(params.Body || '').trim()) ||
            BARE_TABLE_CODE_CMD_RE.test(String(params.Body || '').trim()))
    ) {
        const trimmedInboundBody = String(params.Body || '').trim();
        const seatMatch = GROWTH_SEAT_CMD_RE.exec(trimmedInboundBody);
        const bareCodeMatch = !seatMatch ? BARE_TABLE_CODE_CMD_RE.exec(trimmedInboundBody) : null;
        const isBareOut = !seatMatch && BARE_OUT_CMD_RE.test(trimmedInboundBody);
        const cmdVerb = isBareOut ? 'OUT' : String(seatMatch?.[1] || 'JOIN').toUpperCase();
        let targetCode = String(seatMatch?.[2] || bareCodeMatch?.[1] || '').toUpperCase();
        let twimlReplyMessage = '';

        try {
            const sb = createClient();
            if (cmdVerb === 'OUT' && !targetCode) {
                const { data: latestRows, error: latErr } = await sb
                    .from('growth_captured_leads')
                    .select('parent_table_code')
                    .eq('phone_e164', phone)
                    .not('parent_table_code', 'is', null)
                    .order('updated_at', { ascending: false })
                    .limit(1);
                const latestRow = !latErr && Array.isArray(latestRows) ? latestRows[0] || null : null;
                if (latestRow?.parent_table_code) {
                    targetCode = String(latestRow.parent_table_code).trim().toUpperCase();
                } else {
                    return sendTwimlResponse(
                        res,
                        'Smarter.Poker: Reply OUT followed by your table code (for example OUT HG-234567) to release a seat.'
                    );
                }
            }

            const [clockCapRes, hostCapRes, charityCapRes] = await Promise.all([
                Promise.resolve(
                    sb.from('growth_live_clocks').select('max_seats, vertical').eq('table_code', targetCode).limit(1)
                )
                    .then((r) => ({ data: Array.isArray(r?.data) ? r.data[0] || null : null }))
                    .catch(() => ({ data: null })),
                Promise.resolve(
                    sb.from('growth_captured_leads').select('id, vertical, max_seats, tool_config').eq('table_code', targetCode).limit(1)
                )
                    .then((r) => ({ data: Array.isArray(r?.data) ? r.data[0] || null : null }))
                    .catch(() => ({ data: null })),
                Promise.resolve(
                    sb.from('growth_charity_events').select('expected_players').eq('table_code', targetCode).limit(1)
                )
                    .then((r) => ({ data: Array.isArray(r?.data) ? r.data[0] || null : null }))
                    .catch(() => ({ data: null })),
            ]);

            const maxSeats = Math.max(
                2,
                Number(
                    clockCapRes?.data?.max_seats ||
                        hostCapRes?.data?.max_seats ||
                        charityCapRes?.data?.expected_players ||
                        9
                )
            );

            if (cmdVerb === 'OUT') {
                const { data: matchingRows, error: matchErr } = await sb
                    .from('growth_captured_leads')
                    .select('id, seat_status')
                    .eq('phone_e164', phone)
                    .eq('parent_table_code', targetCode)
                    .limit(10);

                if (!matchErr && Array.isArray(matchingRows) && matchingRows.length > 0) {
                    const wasConfirmed = matchingRows.some((r) => r.seat_status === 'confirmed');
                    const ids = matchingRows.map((r) => r.id).slice(0, 10);
                    const { data: decRows, error: decErr } = await sb
                        .from('growth_captured_leads')
                        .update({
                            seat_status: 'declined',
                            assigned_table_number: null,
                            assigned_seat_number: null,
                            updated_at: nowIso,
                        })
                        // in-list: bounded max 10 seat rows for this phone and table code
                        .in('id', ids)
                        .select('id');
                    if (decErr) void decRows;

                    let promoted = false;
                    if (wasConfirmed) {
                        const { data: waitCandRows, error: waitErr } = await sb
                            .from('growth_captured_leads')
                            .select('id, contact_key, display_name')
                            .eq('parent_table_code', targetCode)
                            .eq('seat_status', 'waitlist')
                            .order('created_at', { ascending: true })
                            .limit(1);
                        const waitCand = Array.isArray(waitCandRows) ? waitCandRows[0] || null : null;

                        if (!waitErr && waitCand?.id) {
                            const { data: promRows, error: promErr } = await sb
                                .from('growth_captured_leads')
                                .update({ seat_status: 'confirmed', updated_at: nowIso })
                                .eq('id', waitCand.id)
                                .eq('seat_status', 'waitlist')
                                .select('id, contact_key, display_name')
                                .limit(1);
                            const promRow = Array.isArray(promRows) ? promRows[0] || null : null;
                            if (!promErr && promRow?.id) {
                                promoted = true;
                                const seatDraw = await assignBalancedSeatForInboundSms(sb, {
                                    parentTableCode: targetCode,
                                    excludeLeadId: promRow.id,
                                    playerKey: promRow.contact_key || promRow.id,
                                    maxSeats,
                                    persistTargetLeadId: promRow.id,
                                    nowIso,
                                });
                                try {
                                    const { broadcastTableWebPush } = await import(
                                        '../../../src/lib/growth/growthEventLifecycle.server.mjs'
                                    );
                                    if (typeof broadcastTableWebPush === 'function') {
                                        await broadcastTableWebPush(sb, targetCode, {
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

                        if (!promoted && typeof sb.rpc === 'function') {
                            const { data: cntData, error: cntErr } = await sb.rpc(
                                'fn_growth_increment_event_counters',
                                {
                                    p_table_code: targetCode,
                                    p_invite_delta: 0,
                                    p_rsvp_delta: -1,
                                    p_sponsor_delta: 0,
                                    p_sponsor_slot: null,
                                }
                            );
                            if (cntErr) void cntData;
                        }
                    }

                    twimlReplyMessage = `Smarter.Poker: Seat released for ${targetCode}. ${
                        promoted ? 'Next waitlist player promoted!' : 'Host roster updated.'
                    } (Reply STOP to opt out)`;
                } else {
                    twimlReplyMessage = `Smarter.Poker: No active seat reservation found for ${targetCode}. (Reply STOP to opt out)`;
                }
            } else {
                const { data: clrRows, error: clrErr } = await sb
                    .from('growth_suppressions')
                    .delete()
                    .eq('suppression_type', 'phone')
                    .eq('normalized_value', phone)
                    .select('id');
                if (clrErr) void clrRows;

                const hostRow = hostCapRes?.data || null;
                const hostLogicalVert = hostRow
                    ? (hostRow.tool_config?.verticalSubtype === 'creators' ? 'creators' : hostRow.vertical)
                    : (clockCapRes?.data?.vertical || null);
                const logicalVertical =
                    hostLogicalVert && ALLOWED_VERTICALS.includes(hostLogicalVert)
                        ? hostLogicalVert
                        : inferVerticalFromTableCode(targetCode, 'home_games');
                const dbVertical = toDbGrowthVertical(logicalVertical);
                const scopedContactKey = `table:${targetCode}:phone:${phone}`;

                const { data: existingPlayerRows } = await sb
                    .from('growth_captured_leads')
                    .select('id, table_code, seat_status, parent_table_code, tool_config')
                    .eq('vertical', dbVertical)
                    .eq('contact_key', scopedContactKey)
                    .limit(1);
                const existingPlayer = Array.isArray(existingPlayerRows) ? existingPlayerRows[0] || null : null;

                let confQ = sb
                    .from('growth_captured_leads')
                    .select('id', { count: 'exact', head: true })
                    .eq('parent_table_code', targetCode)
                    .eq('seat_status', 'confirmed');
                if (existingPlayer?.id) confQ = confQ.neq('id', existingPlayer.id);
                const { count: confirmedCount, error: cntErr } = await confQ;
                const seatStatus =
                    !cntErr && Number(confirmedCount || 0) >= maxSeats ? 'waitlist' : 'confirmed';

                let assignedTableNumber = null;
                let assignedSeatNumber = null;
                if (seatStatus === 'confirmed') {
                    const seatDraw = await assignBalancedSeatForInboundSms(sb, {
                        parentTableCode: targetCode,
                        excludeLeadId: existingPlayer?.id || null,
                        playerKey: scopedContactKey,
                        maxSeats,
                        persistTargetLeadId: null,
                        nowIso,
                    });
                    assignedTableNumber = seatDraw.assignedTableNumber;
                    assignedSeatNumber = seatDraw.assignedSeatNumber;
                }

                const existingTc =
                    existingPlayer?.tool_config &&
                    typeof existingPlayer.tool_config === 'object' &&
                    !Array.isArray(existingPlayer.tool_config)
                        ? existingPlayer.tool_config
                        : {};
                const nextTc =
                    logicalVertical === 'creators'
                        ? { ...existingTc, verticalSubtype: 'creators' }
                        : existingTc;

                const { tokenHash } = issueProgressiveCaptureToken(scopedContactKey, dbVertical);
                const { data: savedSeat, error: saveSeatErr } = await sb
                    .from('growth_captured_leads')
                    .upsert(
                        {
                            capture_token_hash: tokenHash,
                            table_code: existingPlayer?.table_code || generateTableCode(logicalVertical),
                            vertical: dbVertical,
                            role_type: 'table_player',
                            phone_e164: phone,
                            contact_key: scopedContactKey,
                            sms_opt_in: true,
                            parent_table_code: targetCode,
                            seat_status: seatStatus,
                            assigned_table_number: assignedTableNumber,
                            assigned_seat_number: assignedSeatNumber,
                            step_completed: 1,
                            tool_config: nextTc,
                            landing_path: `/table-scan/${targetCode}`,
                            updated_at: nowIso,
                        },
                        { onConflict: 'vertical,contact_key' }
                    )
                    .select('id');
                if (saveSeatErr) void savedSeat;

                const wasAlreadyConfirmed =
                    Boolean(existingPlayer) &&
                    existingPlayer.parent_table_code === targetCode &&
                    existingPlayer.seat_status === 'confirmed';

                if (!wasAlreadyConfirmed && seatStatus === 'confirmed' && typeof sb.rpc === 'function') {
                    const { data: evCnt, error: evCntErr } = await sb.rpc(
                        'fn_growth_increment_event_counters',
                        {
                            p_table_code: targetCode,
                            p_invite_delta: 0,
                            p_rsvp_delta: 1,
                            p_sponsor_delta: 0,
                            p_sponsor_slot: null,
                        }
                    );
                    if (evCntErr) void evCnt;
                }

                const seatBadge =
                    seatStatus === 'confirmed' && assignedTableNumber && assignedSeatNumber
                        ? `confirmed - Table ${assignedTableNumber}, Seat ${assignedSeatNumber}`
                        : seatStatus;
                twimlReplyMessage = `Smarter.Poker: Seat checked in (${seatBadge}) for ${targetCode}! Open Live Pocket Blind Clock: https://smarter.poker/table-scan/${encodeURIComponent(
                    targetCode
                )} (Reply OUT ${targetCode} to release, STOP to opt out)`;
            }
        } catch (seatErr) {
            console.warn('[twilio-inbound] growth seat command failed:', String(seatErr?.message || seatErr));
            void DEFAULT_ADMIN_LEADS_FALLBACK;
        }

        return sendTwimlResponse(res, twimlReplyMessage);
    } else if (phone && parseOfflineToOnlineSmsKeyword(params.Body)) {
        const smsKeywordMatch = parseOfflineToOnlineSmsKeyword(params.Body);
        const { keyword: kwToken, partnerCode, vertical: kwLogicalVertical, provisionsClock } = smsKeywordMatch;
        const kwDbVertical = toDbGrowthVertical(kwLogicalVertical);
        const kwContactKey = `phone:${phone}`;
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

        try {
            const sb = createClient();
            const { data: clrRows, error: clrErr } = await sb
                .from('growth_suppressions')
                .delete()
                .eq('suppression_type', 'phone')
                .eq('normalized_value', phone)
                .select('id');
            if (clrErr) void clrRows;

            const { data: existingKwRows } = await Promise.resolve(
                sb
                    .from('growth_captured_leads')
                    .select('id, table_code, tool_config')
                    .eq('vertical', kwDbVertical)
                    .eq('contact_key', kwContactKey)
                    .limit(1)
            ).catch(() => ({ data: [] }));
            const existingKwLead = Array.isArray(existingKwRows) ? existingKwRows[0] || null : null;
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
                        const { data: colRows } = await Promise.resolve(
                            sb
                                .from('growth_live_clocks')
                                .select('table_code')
                                .eq('table_code', candCode)
                                .limit(1)
                        ).catch(() => ({ data: [] }));
                        const collision = Array.isArray(colRows) ? colRows[0] || null : colRows;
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
                    const { error: clockInsErr } = await sb
                        .from('growth_live_clocks')
                        .upsert(
                            {
                                table_code: provisionedClockCode,
                                vertical: kwDbVertical,
                                event_title: titleByKeyword[kwToken] || 'Live Smart TV Poker Clock',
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
                smsKeyword: kwToken,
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
            await sb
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
                        phone_e164: phone,
                        contact_key: kwContactKey,
                        sms_opt_in: true,
                        utm_source: 'sms_keyword',
                        utm_campaign: kwToken.toLowerCase(),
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
                .select('id, table_code');

            if (provisionsClock && provisionedClockCode) {
                return sendTwimlResponse(
                    res,
                    `Smarter.Poker Live Clock Ready! Smart TV Clock: https://smarter.poker/tv/${provisionedClockCode} | Player Check-In: https://smarter.poker/table-scan/${provisionedClockCode} Reply STOP to opt out.`
                );
            }
            return sendTwimlResponse(
                res,
                'Smarter.Poker Club Commander: Explore our 24/7 Club JAQK live sample floor: https://smarter.poker/commander/demo | Self-Serve Club Setup: https://smarter.poker/start/poker-club Reply STOP to opt out.'
            );
        } catch (kwErr) {
            console.warn('[twilio-inbound] offline-to-online SMS keyword failed:', String(kwErr?.message || kwErr));
        }
    } else if (phone && parseB2BOrganizerSmsKeyword(params.Body)) {
        const b2bIntent = parseB2BOrganizerSmsKeyword(params.Body);
        const isSyntheticTestPhone = /^\+1555000\d*$/.test(phone);
        try {
            const sb = createClient();
            const dbVertical = toDbGrowthVertical(b2bIntent.vertical);
            const rawRole =
                b2bIntent.vertical === 'poker_clubs'
                    ? 'club_manager'
                    : b2bIntent.vertical === 'charities'
                      ? 'charity_organizer'
                      : 'bar_league_director';
            const dbRoleType = toDbGrowthRoleType(rawRole, dbVertical);
            const contactKey = `phone:${phone}`;

            const { data: existingRows } = await sb
                .from('growth_captured_leads')
                .select(
                    'id, capture_token_hash, table_code, step_completed, triage_status, whale_score, tool_config'
                )
                .eq('vertical', dbVertical)
                .eq('contact_key', contactKey)
                .limit(1);
            const existingLead = Array.isArray(existingRows) ? existingRows[0] || null : null;
            const existingTc =
                existingLead?.tool_config &&
                typeof existingLead.tool_config === 'object' &&
                !Array.isArray(existingLead.tool_config)
                    ? existingLead.tool_config
                    : {};
            const nextTriage =
                existingLead?.triage_status === 'converted' ? 'converted' : 'vip_starred';
            const nextWhaleScore = Math.max(93, Number(existingLead?.whale_score || 93));
            const nextTc = {
                ...existingTc,
                ...(b2bIntent.vertical === 'bar_leagues' ? { verticalSubtype: 'bar_leagues' } : {}),
                b2bSmsKeyword: b2bIntent.keyword,
                b2bSmsReceivedAt: nowIso,
                triageStatus: nextTriage,
                whaleScore: nextWhaleScore,
                ...(isSyntheticTestPhone ? { isSyntheticProbe: true } : {}),
            };
            const { tokenHash } = issueProgressiveCaptureToken(contactKey, dbVertical);
            const landingPathname = new URL(b2bIntent.landingUrl).pathname;

            const { data: savedRows } = await sb
                .from('growth_captured_leads')
                .upsert(
                    {
                        capture_token_hash: existingLead?.capture_token_hash || tokenHash,
                        table_code:
                            existingLead?.table_code || generateTableCode(b2bIntent.vertical),
                        vertical: dbVertical,
                        role_type: dbRoleType,
                        phone_e164: phone,
                        contact_key: contactKey,
                        sms_opt_in: true,
                        step_completed: Math.max(1, Number(existingLead?.step_completed || 1)),
                        utm_source: 'twilio_b2b_sms',
                        utm_medium: 'sms',
                        utm_campaign: `b2b_keyword_${b2bIntent.keyword.toLowerCase()}`,
                        triage_status: nextTriage,
                        whale_score: nextWhaleScore,
                        landing_path: landingPathname,
                        tool_config: nextTc,
                        updated_at: nowIso,
                    },
                    { onConflict: 'vertical,contact_key' }
                )
                .select(
                    'id, table_code, vertical, role_type, phone_e164, whale_score, triage_status, tool_config'
                )
                .limit(1);
            const savedLead = Array.isArray(savedRows) ? savedRows[0] || null : null;

            if (!isSyntheticTestPhone && savedLead?.id) {
                try {
                    const { notifyOwnerOnHighValueLead, sendInstantOwnerWhaleAlert } = await import(
                        '../../../src/lib/growth/growthEventLifecycle.server.mjs'
                    );
                    const alertFn = notifyOwnerOnHighValueLead || sendInstantOwnerWhaleAlert;
                    if (typeof alertFn === 'function') {
                        await alertFn(sb, savedLead, {
                            reason: 'twilio_b2b_sms_keyword',
                        });
                    }
                } catch {
                    /* best-effort owner B2B SMS keyword alert */
                }
            }
        } catch (b2bErr) {
            console.warn('[twilio-inbound] B2B keyword capture failed:', String(b2bErr?.message || b2bErr));
        }
        return sendTwimlResponse(res, b2bIntent.replyMessage);
    } else if (phone && !CARRIER_INFO_WORDS.has(keyword)) {
        // Real human SMS reply to Smarter.Poker's Twilio number (e.g. a lead
        // replying to an automated text): deliver directly into the owner's
        // Smarter.Poker Messenger DM thread (when matched to a player profile)
        // AND forward directly via SMS to the owner's phone — never drop a
        // cryptic bell notification into the notifications feed.
        const cleanReply = String(params.Body || '').trim().replace(/\s+/g, ' ').slice(0, 320);
        if (cleanReply) {
            try {
                const sb = createClient();
                const { hashPhoneForLeadMatch } = await import('../../../src/lib/meta/leadPhoneMatch.mjs');
                const phoneSha = hashPhoneForLeadMatch(phone);
                const bucket15m = Math.floor(Date.now() / REPLY_DEDUPE_WINDOW_MS);
                const rawSid = String(params.MessageSid || params.SmsSid || '').trim();
                const dedupeKey = rawSid
                    ? `sms_inbound_reply:sid:${rawSid}`
                    : `sms_inbound_reply:${(phoneSha || phone).slice(0, 12)}:${bucket15m}`;

                // Lead/ad inbound SMS replies are intentionally NOT forwarded to the owner
                // (no SMS forward, no Messenger DM, no bell notification). Only B2B organizer
                // outreach threads (bar leagues / charities / poker rooms) are matched below;
                // all player/lead/ad SMS replies silently return empty TwiML.
                const nowMs = Date.now();
                for (const [k, exp] of recentForwardedReplies.entries()) {
                    if (exp <= nowMs) recentForwardedReplies.delete(k);
                }
                const alreadyHandledInMem = recentForwardedReplies.has(dedupeKey);

                if (!alreadyHandledInMem) {
                    recentForwardedReplies.set(dedupeKey, nowMs + REPLY_DEDUPE_WINDOW_MS);

                    const { data: growthLeadRows } = await sb
                        .from('growth_captured_leads')
                        .select('id, table_code, vertical, role_type, email, display_name, organization_name, tool_config, triage_status')
                        .eq('phone_e164', phone)
                        .order('updated_at', { ascending: false })
                        .limit(1)
                        .then((r) => r)
                        .catch(() => ({ data: [] }));
                    const growthLead = Array.isArray(growthLeadRows) ? growthLeadRows[0] || null : null;

                    // Persist inbound SMS reply history + Multi-Turn AI Closer state onto matched B2B organizer outreach only
                    let b2bCloserSmsReply = '';
                    try {
                        const {
                            classifyAndDraftMultiTurnCloserReply,
                            notifyOwnerOnInboundGrowthReply,
                            recordUnifiedGrowthSuppression,
                        } = await import('../../../src/lib/growth/growthEventLifecycle.server.mjs');
                        const { data: qByPhoneRows } = await Promise.resolve(
                            sb
                                .from('growth_auto_outreach_queue')
                                .select('id, prospect_email, organization_name, vertical, city, state, tracking_token, metadata')
                                .eq('prospect_phone', phone)
                                .limit(1)
                        ).catch(() => ({ data: [] }));
                        const matchedQ = Array.isArray(qByPhoneRows) ? qByPhoneRows[0] || null : null;
                        const isOrganizerLead =
                            Boolean(matchedQ?.id) ||
                            (growthLead?.id &&
                                growthLead.vertical &&
                                growthLead.vertical !== 'online_players');

                        if (isOrganizerLead && typeof classifyAndDraftMultiTurnCloserReply === 'function') {
                            const prevHistory = Array.isArray(matchedQ?.metadata?.conversation_history)
                                ? matchedQ.metadata.conversation_history
                                : Array.isArray(growthLead?.tool_config?.conversationHistory)
                                    ? growthLead.tool_config.conversationHistory
                                    : [];
                            const closer = classifyAndDraftMultiTurnCloserReply({
                                text: cleanReply,
                                channel: 'sms',
                                organizationName:
                                    matchedQ?.organization_name ||
                                    growthLead?.organization_name ||
                                    growthLead?.display_name ||
                                    '',
                                senderName: growthLead?.display_name || '',
                                existingHistory: prevHistory,
                                metadata: matchedQ?.metadata || {},
                                row: matchedQ,
                                nowIso,
                            });

                            if (closer.intent === 'unsubscribe') {
                                const isOwnerHandset = isProtectedOwnerPhone({
                                    phone,
                                    matchedProfiles: [],
                                    env: process.env,
                                });
                                if (!isOwnerHandset) {
                                    await Promise.resolve(
                                        sb
                                            .from('growth_suppressions')
                                            .upsert(
                                                {
                                                    suppression_type: 'phone',
                                                    normalized_value: phone,
                                                    reason: 'sms_stop',
                                                },
                                                { onConflict: 'suppression_type,normalized_value' }
                                            )
                                            .select('id')
                                    ).catch(() => null);
                                    if (typeof recordUnifiedGrowthSuppression === 'function') {
                                        await recordUnifiedGrowthSuppression(sb, {
                                            phoneE164: phone,
                                            email: matchedQ?.prospect_email || growthLead?.email || null,
                                            channel: 'twilio_sms_reply_optout',
                                            reason: 'sms_stop',
                                            nowIso,
                                        }).catch(() => null);
                                    }
                                }
                                if (matchedQ?.id) {
                                    await Promise.resolve(
                                        sb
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
                                if (growthLead?.id && !isOwnerHandset) {
                                    const prevTc =
                                        growthLead.tool_config &&
                                        typeof growthLead.tool_config === 'object' &&
                                        !Array.isArray(growthLead.tool_config)
                                            ? growthLead.tool_config
                                            : {};
                                    const prevSmsReplies = Array.isArray(prevTc.inboundSmsReplies)
                                        ? prevTc.inboundSmsReplies.filter((r) => r && typeof r === 'object')
                                        : [];
                                    const nextSmsReplies = [
                                        ...prevSmsReplies,
                                        {
                                            from: phone,
                                            text: cleanReply,
                                            intent: 'unsubscribe',
                                            receivedAt: nowIso,
                                        },
                                    ].slice(-25);
                                    await Promise.resolve(
                                        sb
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
                                            .eq('id', growthLead.id)
                                            .select('id')
                                    ).catch(() => null);
                                }
                                return sendTwimlResponse(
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
                                    sb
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
                            if (growthLead?.id) {
                                const prevTc =
                                    growthLead.tool_config &&
                                    typeof growthLead.tool_config === 'object' &&
                                    !Array.isArray(growthLead.tool_config)
                                        ? growthLead.tool_config
                                        : {};
                                const prevSmsReplies = Array.isArray(prevTc.inboundSmsReplies)
                                    ? prevTc.inboundSmsReplies.filter((r) => r && typeof r === 'object')
                                    : [];
                                const nextSmsReplies = [
                                    ...prevSmsReplies,
                                    {
                                        from: phone,
                                        text: cleanReply,
                                        intent: closer.intent,
                                        ...(closer.replyDraft ? { smartReplyDraft: closer.replyDraft } : {}),
                                        receivedAt: nowIso,
                                    },
                                ].slice(-25);
                                const nextTriageStatus =
                                    growthLead.triage_status === 'converted' ? 'converted' : 'vip_starred';
                                await Promise.resolve(
                                    sb
                                        .from('growth_captured_leads')
                                        .update({
                                            triage_status: nextTriageStatus,
                                            tool_config: {
                                                ...prevTc,
                                                triageStatus: nextTriageStatus,
                                                conversationHistory: closer.conversationHistory,
                                                lastReplyIntent: closer.intent,
                                                smartReplyDraft: closer.replyDraft,
                                                inboundSmsReplies: nextSmsReplies,
                                            },
                                            updated_at: nowIso,
                                        })
                                        .eq('id', growthLead.id)
                                        .select('id')
                                ).catch(() => null);
                            }
                            if (
                                closer.requiresImmediateOwnerAlert &&
                                typeof notifyOwnerOnInboundGrowthReply === 'function'
                            ) {
                                await notifyOwnerOnInboundGrowthReply(
                                    sb,
                                    growthLead || null,
                                    {
                                        from: phone,
                                        subject: `SMS ${closer.intent}`,
                                        text: cleanReply,
                                        snippet: cleanReply,
                                        intent: closer.intent,
                                        smartReplyDraft: closer.replyDraft,
                                        organizationName:
                                            matchedQ?.organization_name ||
                                            growthLead?.organization_name ||
                                            '',
                                        receivedAt: nowIso,
                                    },
                                    {
                                        queueRows: matchedQ ? [matchedQ] : [],
                                        nowIso,
                                        skipReferralEnqueue: true,
                                    }
                                ).catch(() => null);
                            }
                            if (
                                closer.smsReplyDraft &&
                                closer.intent !== 'general_interest' &&
                                closer.intent !== 'unsubscribe' &&
                                closer.intent !== 'auto_reply'
                            ) {
                                b2bCloserSmsReply = closer.smsReplyDraft;
                            }
                        }
                    } catch {
                        /* non-fatal multi-turn SMS closer enrichment */
                    }

                    // Draft is stored for owner review; outbound B2B SMS replies require explicit approval.
                    if (b2bCloserSmsReply && AUTO_REPLIES_APPROVED === true) {
                        return sendTwimlResponse(res, b2bCloserSmsReply);
                    }
                }
            } catch (err) {
                console.warn('[twilio-inbound] direct host forward failed:', String(err?.message || err));
            }
        }
    }

    res.setHeader('Content-Type', 'text/xml; charset=utf-8');
    return res.status(200).send('<?xml version="1.0" encoding="UTF-8"?><Response></Response>');
}
