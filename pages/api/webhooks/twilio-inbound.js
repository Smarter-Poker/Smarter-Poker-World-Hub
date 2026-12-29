/**
 * POST /api/webhooks/twilio-inbound — Proactive inbound SMS opt-out handler
 * ═══════════════════════════════════════════════════════════════════════════
 * Replaces Twilio's default demo.twilio.com inbound webhook on +1 8886085976.
 * When a player replies STOP / UNSUBSCRIBE / CANCEL / END / QUIT, this route
 * records an immediate 21610 receipt in public.sms_delivery_receipts so
 * trg_sms_receipt_suppresses_refused_number adds their number to
 * smarter_private.sms_suppressed_numbers BEFORE any campaign attempts another
 * send (preventing even the first 21610 failure from hitting Twilio).
 *
 * Auth: Twilio's X-Twilio-Signature (HMAC-SHA1 with TWILIO_AUTH_TOKEN over
 * smsInboundWebhookUrl() + sorted form fields). Unsigned requests get 403.
 * Always answers 200 with empty TwiML <Response/> so Twilio never sends a
 * demo auto-reply or retries.
 */
import crypto from 'crypto';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { smsInboundWebhookUrl } from '../../../src/lib/dailyDigest/delivery.mjs';
import { signatureValid } from '../../../src/lib/sms/twilioSignature.mjs';
import { isSmsOptOutMessage, normalizeSendablePhone } from '../../../src/lib/sms/smsSafety.mjs';

const EMPTY_TWIML = '<?xml version="1.0" encoding="UTF-8"?><Response/>';

export default async function handler(req, res) {
    res.setHeader('Cache-Control', 'no-store');
    if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

    const token = (process.env.TWILIO_AUTH_TOKEN || '').trim();
    const params = typeof req.body === 'object' && req.body ? req.body : {};
    if (!signatureValid(token, smsInboundWebhookUrl(), params, req.headers['x-twilio-signature'])) {
        return res.status(403).json({ error: 'Invalid signature' });
    }

    const from = normalizeSendablePhone(params.From);
    const body = String(params.Body || '');
    const optOutType = String(params.OptOutType || '');

    if (from && isSmsOptOutMessage(body, optOutType)) {
        try {
            const sb = createClient();
            const rawSid = String(params.MessageSid || params.SmsSid || '').trim();
            const sid = (rawSid ? `inbound-stop-${rawSid}` : `inbound-stop-${crypto.randomBytes(8).toString('hex')}`).slice(0, 64);
            const { error } = await sb.from('sms_delivery_receipts').upsert({
                sid,
                to_number: from.slice(0, 32),
                status: 'failed',
                error_code: 21610,
                error_message: 'Inbound STOP opt-out received',
                updated_at: new Date().toISOString(),
            }, { onConflict: 'sid' });
            if (error) console.error('[twilio-inbound] opt-out suppression write failed', error.message);
        } catch (err) {
            console.error('[twilio-inbound]', String(err?.message || err));
        }
    }

    res.setHeader('Content-Type', 'text/xml; charset=utf-8');
    return res.status(200).send(EMPTY_TWIML);
}
