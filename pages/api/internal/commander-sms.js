/**
 * POST /api/internal/commander-sms - the SMS relay for Club Commander.
 *
 * Why a relay: Commander (its own Vercel project) does not hold Twilio SMS
 * credentials. World Hub already holds the platform's Twilio account and
 * sms_suppressed_numbers checks, so Commander signs each request with a
 * short-lived relay ticket bound to RELAY_PURPOSE_SMS and a SHA-256 digest
 * of the JSON payload (src/lib/relayTicket.js).
 *
 * Body: { payload: '<json string>' } where the JSON is
 *   { to: '<E.164 phone>', body: '<1..480 chars>', statusCallback?: '<exact webhook url>' }
 * Answers { ok: true, messageId, status } or { ok: false, error, ... }.
 */
import { verifyRelayTicket, RELAY_PURPOSE_SMS } from '../../../src/lib/relayTicket.js';

export const config = { maxDuration: 30, api: { bodyParser: { sizeLimit: '32kb' } } };

export const ALLOWED_STATUS_CALLBACK_URL = 'https://smarter.poker/api/webhooks/twilio-status';

const E164_RE = /^\+[1-9]\d{6,14}$/;
const CONTROL_CHARS_RE = /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g;
const MAX_SMS_BODY_LENGTH = 480;
const TWILIO_TIMEOUT_MS = 25_000;

const trim = (v) => (typeof v === 'string' ? v.trim() : '');

/**
 * Parses and validates the signed JSON SMS relay payload.
 * Returns `{ message: { to, body, statusCallback } }` or `{ error }`.
 */
export function parseSmsRelayPayload(payload) {
    if (typeof payload !== 'string') return { error: 'Bad Payload' };
    let msg;
    try {
        msg = JSON.parse(payload);
    } catch {
        return { error: 'Bad Payload' };
    }
    if (!msg || typeof msg !== 'object' || Array.isArray(msg)) {
        return { error: 'Bad Payload' };
    }

    const to = typeof msg.to === 'string' ? msg.to.trim() : '';
    if (!E164_RE.test(to)) {
        return { error: 'Invalid Recipient Phone Number' };
    }

    if (typeof msg.body !== 'string') {
        return { error: 'Message Body Required' };
    }
    const body = msg.body.replace(CONTROL_CHARS_RE, '').trim();
    if (!body) {
        return { error: 'Message Body Required' };
    }
    if (body.length > MAX_SMS_BODY_LENGTH) {
        return { error: 'Message Body Too Long' };
    }

    let statusCallback = ALLOWED_STATUS_CALLBACK_URL;
    if (msg.statusCallback !== undefined && msg.statusCallback !== null) {
        if (msg.statusCallback !== ALLOWED_STATUS_CALLBACK_URL) {
            return { error: 'Invalid Status Callback URL' };
        }
        statusCallback = msg.statusCallback;
    }

    return { message: { to, body, statusCallback } };
}

async function defaultGetSupabase(runtimeEnv) {
    const url = trim(runtimeEnv.NEXT_PUBLIC_SUPABASE_URL) || trim(runtimeEnv.SUPABASE_URL);
    const legacyKey = trim(runtimeEnv.SUPABASE_SERVICE_ROLE_KEY);
    const appSecretKey = trim(runtimeEnv.SUPABASE_SECRET_KEY);
    const key = (legacyKey && !legacyKey.startsWith('sb_publishable_'))
        ? legacyKey
        : ((appSecretKey && !appSecretKey.startsWith('sb_publishable_')) ? appSecretKey : '');
    if (!url || !key) return null;
    const { createClient } = await import('../../../src/lib/supabaseServerClient.js');
    return createClient(url, key);
}

/**
 * Builds the `POST /api/internal/commander-sms` handler with injectable
 * dependencies for deterministic unit testing.
 */
export function createCommanderSmsHandler({ fetchImpl, getSupabaseFn, env } = {}) {
    return async function commanderSmsHandler(req, res) {
        res.setHeader('Cache-Control', 'no-store');
        if (req.method !== 'POST') {
            res.setHeader('Allow', 'POST');
            return res.status(405).json({ ok: false, error: 'Method Not Allowed' });
        }

        const runtimeEnv = env || process.env;
        const secret = runtimeEnv.SUPABASE_JWT_SECRET;
        if (!secret) {
            return res.status(503).json({ ok: false, error: 'Relay Secret Is Not Configured' });
        }

        const payload = typeof req.body?.payload === 'string' ? req.body.payload : '';
        const rawTicket = req.headers?.['x-relay-ticket'];
        const presentedTicket = Array.isArray(rawTicket) ? '' : rawTicket;
        const ticket = verifyRelayTicket(presentedTicket, secret, RELAY_PURPOSE_SMS, payload);
        if (!payload || !ticket.ok) {
            return res.status(401).json({ ok: false, error: 'Unauthorized' });
        }

        const parsed = parseSmsRelayPayload(payload);
        if (parsed.error) {
            return res.status(400).json({ ok: false, error: parsed.error });
        }

        // Fail-closed suppression check: opted-out / carrier-refused numbers must
        // never be texted, and missing service-role credentials must fail closed
        // instead of silently bypassing suppression enforcement.
        let sb = null;
        try {
            sb = typeof getSupabaseFn === 'function'
                ? await getSupabaseFn(runtimeEnv)
                : await defaultGetSupabase(runtimeEnv);
        } catch (err) {
            console.warn('[commander-sms] suppression client init failed:', err?.code || err?.name || 'Error');
            return res.status(503).json({
                ok: false,
                reason: 'suppression_check_unavailable',
                error: 'SMS Suppression Check Unavailable',
            });
        }

        if (!sb) {
            return res.status(503).json({
                ok: false,
                reason: 'suppression_check_unavailable',
                error: 'SMS Suppression Check Unavailable',
            });
        }

        try {
            const { data, error } = await sb.rpc('fn_sms_number_is_suppressed', { p_phone: parsed.message.to });
            if (error) {
                console.warn('[commander-sms] suppression check failed:', error?.code || error?.name || 'rpc_error');
                return res.status(503).json({
                    ok: false,
                    reason: 'suppression_check_unavailable',
                    error: 'SMS Suppression Check Unavailable',
                });
            }
            if (data === true) {
                return res.status(422).json({
                    ok: false,
                    suppressed: true,
                    reason: 'sms_suppressed',
                    error: 'Recipient Phone Number Is Suppressed',
                });
            }
        } catch (err) {
            console.warn('[commander-sms] suppression check threw:', err?.code || err?.name || 'Error');
            return res.status(503).json({
                ok: false,
                reason: 'suppression_check_unavailable',
                error: 'SMS Suppression Check Unavailable',
            });
        }

        const sid = trim(runtimeEnv.TWILIO_ACCOUNT_SID);
        const authToken = trim(runtimeEnv.TWILIO_AUTH_TOKEN);
        const messagingServiceSid = trim(runtimeEnv.TWILIO_MESSAGING_SERVICE_SID);
        const fromNumber = trim(runtimeEnv.TWILIO_PHONE_NUMBER);
        if (!sid || !authToken || (!messagingServiceSid && !fromNumber)) {
            return res.status(503).json({
                ok: false,
                reason: 'twilio_unconfigured',
                error: 'SMS Provider Is Not Configured',
            });
        }

        const doFetch = fetchImpl || globalThis.fetch;
        if (typeof doFetch !== 'function') {
            return res.status(503).json({
                ok: false,
                reason: 'twilio_unconfigured',
                error: 'SMS Provider Is Not Configured',
            });
        }

        const form = new URLSearchParams({
            To: parsed.message.to,
            Body: parsed.message.body,
            StatusCallback: parsed.message.statusCallback,
        });
        if (messagingServiceSid) {
            form.set('MessagingServiceSid', messagingServiceSid);
        } else {
            form.set('From', fromNumber);
        }

        const basic = Buffer.from(`${sid}:${authToken}`).toString('base64');
        const url = `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`;

        try {
            const init = {
                method: 'POST',
                headers: {
                    Authorization: `Basic ${basic}`,
                    'Content-Type': 'application/x-www-form-urlencoded',
                },
                body: form.toString(),
            };
            if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
                init.signal = AbortSignal.timeout(TWILIO_TIMEOUT_MS);
            }

            const r = await doFetch(url, init);
            const data = (await r.json().catch(() => ({}))) || {};
            if (r.ok) {
                return res.status(200).json({
                    ok: true,
                    messageId: data?.sid || null,
                    status: data?.status || 'queued',
                });
            }

            // Log only HTTP status and Twilio numeric error code; never raw phone numbers or body text.
            console.warn('[commander-sms] twilio refused:', { status: r.status, code: data?.code ?? null });
            if (Number(data?.code) === 21610) {
                return res.status(422).json({
                    ok: false,
                    suppressed: true,
                    reason: 'sms_suppressed',
                    error: 'Recipient Phone Number Is Suppressed',
                });
            }
            return res.status(502).json({ ok: false, error: 'SMS Provider Refused The Message' });
        } catch (err) {
            console.warn('[commander-sms] twilio request failed:', { name: err?.name || 'Error' });
            return res.status(502).json({ ok: false, error: 'SMS Provider Refused The Message' });
        }
    };
}

const defaultHandler = createCommanderSmsHandler();
export default function handler(req, res) {
    return defaultHandler(req, res);
}
