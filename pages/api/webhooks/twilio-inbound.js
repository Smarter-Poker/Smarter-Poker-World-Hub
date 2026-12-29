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
const REPLY_DEDUPE_WINDOW_MS = 15 * 60 * 1000;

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
        // asking how to claim their 25 chips or 35 ticket): route directly to
        // the owner's in-app alert inbox (15-min deduped per handset) so no
        // warm prospect is ever silently dropped in a void.
        const cleanReply = String(params.Body || '').trim().replace(/\s+/g, ' ').slice(0, 240);
        if (cleanReply) {
            try {
                const sb = createClient();
                const [{ notify }, { hashPhoneForLeadMatch }] = await Promise.all([
                    import('../../../src/lib/notify.js'),
                    import('../../../src/lib/meta/leadPhoneMatch.mjs'),
                ]);
                const digits10 = phone.startsWith('+1') ? phone.slice(2) : null;
                const candidates = digits10 ? [phone, digits10, `1${digits10}`] : [phone];
                const phoneSha = hashPhoneForLeadMatch(phone);
                const bucket15m = Math.floor(Date.now() / REPLY_DEDUPE_WINDOW_MS);
                const dedupeKey = `sms_inbound_reply:${(phoneSha || phone).slice(0, 12)}:${bucket15m}`;
                const phoneLast4 = phone.slice(-4);

                const [profRes, leadRes, dupRes] = await Promise.all([
                    sb
                        .from('profiles')
                        .select('id, username, display_name')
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
                    sb
                        .from('notifications')
                        .select('id')
                        .eq('user_id', OWNER_USER_ID)
                        .eq('type', 'lead_sms_reply')
                        .eq('data->>dedupe_key', dedupeKey)
                        .limit(1)
                        .then((r) => r)
                        .catch(() => ({ data: [] })),
                ]);

                const alreadyAlerted = Array.isArray(dupRes?.data) && dupRes.data.length > 0;
                if (!alreadyAlerted && typeof notify === 'function') {
                    const prof = Array.isArray(profRes?.data) ? profRes.data[0] : null;
                    const lead = leadRes?.data || null;
                    const profileLabel = prof?.display_name || prof?.username || '';
                    const senderLabel = profileLabel || (lead?.leadgen_id ? `Meta Lead ...${phoneLast4}` : `SMS ...${phoneLast4}`);
                    await notify(sb, {
                        userId: OWNER_USER_ID,
                        type: 'lead_sms_reply',
                        title: `Inbound SMS Reply From ${senderLabel}`,
                        body: `"...${phoneLast4}": ${cleanReply}`,
                        url: '/admin/leads',
                        tag: dedupeKey,
                        data: {
                            dedupe_key: dedupeKey,
                            phone_last4: phoneLast4,
                            ...(lead?.leadgen_id ? { leadgen_id: lead.leadgen_id } : {}),
                            ...(prof?.id ? { profile_id: prof.id, username: prof.username || null } : {}),
                            source: 'twilio_inbound_reply_rescue',
                        },
                    });
                }
            } catch (err) {
                console.warn('[twilio-inbound] human reply rescue failed:', String(err?.message || err));
            }
        }
    }

    res.setHeader('Content-Type', 'text/xml; charset=utf-8');
    return res.status(200).send('<?xml version="1.0" encoding="UTF-8"?><Response></Response>');
}
