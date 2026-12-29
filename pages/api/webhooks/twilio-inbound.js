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
import { isSmsOptOutMessage } from '../../../src/lib/sms/smsSafety.mjs';

const OPT_OUT_WORDS = new Set(['STOP', 'STOPALL', 'UNSUBSCRIBE', 'CANCEL', 'END', 'QUIT']);
const OPT_IN_WORDS = new Set(['START', 'UNSTOP', 'YES']);
const CARRIER_INFO_WORDS = new Set(['HELP', 'INFO']);
const OWNER_USER_ID = '47965354-0e56-43ef-931c-ddaab82af765';
const DEFAULT_OWNER_SMS_PHONE = '+17088863172';
const REPLY_DEDUPE_WINDOW_MS = 15 * 60 * 1000;
const recentForwardedReplies = new Map();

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

    const phone = sendablePhone(params.From);
    const keyword = String(params.Body || '').trim().toUpperCase().split(/\s+/)[0] || '';
    const isOptOut = isSmsOptOutMessage(params.Body, params.OptOutType);
    const nowIso = new Date().toISOString();

    if (phone && (isOptOut || OPT_OUT_WORDS.has(keyword) || OPT_IN_WORDS.has(keyword))) {
        const optingOut = isOptOut || OPT_OUT_WORDS.has(keyword);
        const smsKey = `sms:${phone}`;
        try {
            const sb = createClient();
            const { data: existingRows } = await sb
                .from('newsletter_subscribers')
                .select('id')
                .ilike('email', exactEmailPattern(smsKey))
                .limit(20);

            const rows = Array.isArray(existingRows) ? existingRows : [];
            if (rows.length > 0) {
                await sb
                    .from('newsletter_subscribers')
                    .update({
                        is_active: !optingOut,
                        unsubscribed_at: optingOut ? nowIso : null,
                        source: optingOut ? 'sms_opt_out' : 'sms_opt_in',
                    })
                    // in-list: bounded sms:<phone> subscriber rows
                    .in('id', rows.map((r) => r.id).slice(0, 20));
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
                await sb
                    .from('newsletter_subscribers')
                    .insert(insertPayload);
            }

            // Proactively record a 21610 receipt in sms_delivery_receipts on STOP so
            // trg_sms_receipt_suppresses_refused_number adds the handset to
            // smarter_private.sms_suppressed_numbers before any campaign dials Twilio again.
            if (optingOut) {
                const rawSid = String(params.MessageSid || params.SmsSid || '').trim();
                const stopSid = (rawSid ? `inbound-stop-${rawSid}` : `inbound-stop-${crypto.randomBytes(8).toString('hex')}`).slice(0, 64);
                await sb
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
                    );
            }

            // Mirror handset SMS opt-out (STOP) or re-subscription (START) strictly onto
            // `sms_enabled` without disabling `marketing_enabled` (so SMS STOP never kills
            // a player's Weekly Wire email subscription, and SMS START restores SMS delivery).
            const digits10 = phone.startsWith('+1') ? phone.slice(2) : null;
            const candidates = digits10 ? [phone, digits10, `1${digits10}`] : [phone];
            // in-list: bounded to at most 3 phone representations for one handset
            const { data: matchedProfiles } = await sb
                .from('profiles')
                .select('id')
                .in('phone', candidates.slice(0, 3))
                .limit(20);
            for (const p of matchedProfiles || []) {
                if (!p?.id) continue;
                await sb
                    .from('notification_preferences')
                    .upsert(
                        {
                            user_id: p.id,
                            sms_enabled: !optingOut,
                            updated_at: nowIso,
                        },
                        { onConflict: 'user_id' }
                    );
            }
        } catch (err) {
            console.error('[twilio-inbound]', String(err?.message || err));
        }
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
                const [{ hashPhoneForLeadMatch }, { sendSms }] = await Promise.all([
                    import('../../../src/lib/meta/leadPhoneMatch.mjs'),
                    import('../../../src/lib/dailyDigest/delivery.mjs'),
                ]);
                const digits10 = phone.startsWith('+1') ? phone.slice(2) : null;
                const candidates = digits10 ? [phone, digits10, `1${digits10}`] : [phone];
                const phoneSha = hashPhoneForLeadMatch(phone);
                const bucket15m = Math.floor(Date.now() / REPLY_DEDUPE_WINDOW_MS);
                const rawSid = String(params.MessageSid || params.SmsSid || '').trim();
                const dedupeKey = rawSid
                    ? `sms_inbound_reply:sid:${rawSid}`
                    : `sms_inbound_reply:${(phoneSha || phone).slice(0, 12)}:${bucket15m}`;
                const phoneLast4 = phone.slice(-4);

                // In-process dedupe for immediate Twilio webhook retries
                const nowMs = Date.now();
                for (const [k, exp] of recentForwardedReplies.entries()) {
                    if (exp <= nowMs) recentForwardedReplies.delete(k);
                }
                const alreadyForwardedInMem = recentForwardedReplies.has(dedupeKey);

                if (!alreadyForwardedInMem) {
                    recentForwardedReplies.set(dedupeKey, nowMs + REPLY_DEDUPE_WINDOW_MS);

                    const [profRes, leadRes] = await Promise.all([
                        sb
                            .from('profiles')
                            .select('id, username, display_name, full_name')
                            // in-list: bounded to at most 3 phone representations for one handset
                            .in('phone', candidates.slice(0, 3))
                            .limit(5)
                            .then((r) => r)
                            .catch(() => ({ data: [] })),
                        phoneSha
                            ? sb
                                .from('meta_lead_ads_intake')
                                .select('leadgen_id, matched_user_id, offer_type')
                                .eq('phone_sha256', phoneSha)
                                .order('created_at', { ascending: false })
                                .limit(1)
                                .then((r) => ({ data: Array.isArray(r?.data) ? (r.data[0] || null) : null }))
                                .catch(() => ({ data: null }))
                            : Promise.resolve({ data: null }),
                    ]);

                    let prof = Array.isArray(profRes?.data) ? profRes.data[0] : null;
                    const lead = leadRes?.data || null;
                    if (!prof && lead?.matched_user_id) {
                        const { data: matchedProf } = await sb
                            .from('profiles')
                            .select('id, username, display_name, full_name')
                            .eq('id', lead.matched_user_id)
                            .maybeSingle()
                            .then((r) => r)
                            .catch(() => ({ data: null }));
                        if (matchedProf?.id) prof = matchedProf;
                    }

                    // 1) Deliver directly into the owner's Smarter.Poker Messenger DM thread
                    let dmAlreadyRecorded = false;
                    if (prof?.id && prof.id !== OWNER_USER_ID) {
                        try {
                            const { data: convRes } = await sb.rpc('fn_get_or_create_conversation', {
                                p_user_id: prof.id,
                                p_other_user_id: OWNER_USER_ID,
                                p_context_entity_id: null,
                                p_context_entity_type: null,
                            });
                            const convId = convRes?.conversation_id || (typeof convRes === 'string' ? convRes : null);
                            if (convId) {
                                const { data: existingDm } = await sb
                                    .from('social_messages')
                                    .select('id')
                                    .eq('conversation_id', convId)
                                    .eq('media_metadata->>dedupe_key', dedupeKey)
                                    .limit(1)
                                    .then((r) => r)
                                    .catch(() => ({ data: [] }));
                                dmAlreadyRecorded = Array.isArray(existingDm) && existingDm.length > 0;
                                if (!dmAlreadyRecorded) {
                                    await sb.from('social_messages').insert({
                                        conversation_id: convId,
                                        sender_id: prof.id,
                                        content: cleanReply,
                                        media_metadata: {
                                            source: 'twilio_inbound_sms_dm',
                                            dedupe_key: dedupeKey,
                                            from_phone_last4: phoneLast4,
                                            ...(lead?.leadgen_id ? { leadgen_id: lead.leadgen_id } : {}),
                                        },
                                    });
                                }
                            }
                        } catch (dmErr) {
                            console.warn('[twilio-inbound] direct messenger delivery failed:', String(dmErr?.message || dmErr));
                        }
                    }

                    // 2) Forward directly via SMS to the owner's phone (loop-guarded)
                    const ownerPhone = sendablePhone(
                        process.env.OWNER_FORWARD_SMS_PHONE || process.env.ALERT_SMS_TO || DEFAULT_OWNER_SMS_PHONE
                    );
                    if (!dmAlreadyRecorded && ownerPhone && ownerPhone !== phone && typeof sendSms === 'function') {
                        const displayName = (prof?.full_name || prof?.display_name || '').trim();
                        const uname = (prof?.username || '').trim();
                        const senderLabel = displayName && uname && displayName.toLowerCase() !== uname.toLowerCase()
                            ? `${displayName} (@${uname})`
                            : (uname ? `@${uname}` : (displayName || `Player ${phone}`));
                        const smsText = `SMS from ${senderLabel} (${phone}): ${cleanReply}`;
                        await sendSms(smsText, { to: ownerPhone, sb, suppressionCheck: async () => false });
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
