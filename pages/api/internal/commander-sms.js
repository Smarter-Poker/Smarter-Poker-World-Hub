/**
 * POST /api/internal/commander-sms - the SMS relay for Club Commander.
 *
 * Why a relay: Commander (its own Vercel project) does not hold Twilio SMS
 * credentials. World Hub already holds the platform's Twilio account and
 * sms_suppressed_numbers / newsletter_subscribers opt-out checks, so Commander
 * signs each request with a short-lived relay ticket bound to RELAY_PURPOSE_SMS
 * and a SHA-256 digest of the JSON payload (src/lib/relayTicket.js).
 *
 * Body: { payload: '<json string>' } where the JSON is
 *   { to: '<E.164 phone>', body: '<1..480 chars>', statusCallback?: '<exact webhook url>' }
 * Answers { ok: true, messageId, sid, status } or { ok: false, error, ... }.
 */
import { verifyRelayTicket, RELAY_PURPOSE_SMS } from '../../../src/lib/relayTicket.js';
import secretKeyModule from '../../../src/lib/supabaseSecretKey.js';

const { resolveSupabaseSecretKey } = secretKeyModule;

export const config = { maxDuration: 30, api: { bodyParser: { sizeLimit: '32kb' } } };

export const ALLOWED_STATUS_CALLBACK_URL = 'https://smarter.poker/api/webhooks/twilio-status';

const E164_RE = /^\+[1-9]\d{6,14}$/;
const CONTROL_CHARS_RE = /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g;
const MAX_SMS_BODY_LENGTH = 480;
const TWILIO_TIMEOUT_MS = 25_000;
const SUPPRESSED_TWILIO_CODES = new Set([21211, 21610, 21614]);
const ACCOUNT_UNAVAILABLE_TWILIO_CODES = new Set([20003, 20005]);

const trim = (v) => (typeof v === 'string' ? v.trim() : '');

function isValidHttpsStatusCallbackUrl(raw) {
    const candidate = trim(raw);
    if (!candidate) return false;
    try {
        const parsed = new URL(candidate);
        return (
            parsed.protocol === 'https:'
            && Boolean(parsed.hostname)
            && parsed.pathname === '/api/webhooks/twilio-status'
            && !parsed.search
            && !parsed.hash
            && !parsed.username
            && !parsed.password
            && candidate === `${parsed.origin}${parsed.pathname}`
        );
    } catch {
        return false;
    }
}

/**
 * Resolves World Hub's canonical Twilio StatusCallback URL from runtime env.
 * Matches `smsStatusCallbackUrl()` (TWILIO_STATUS_CALLBACK_URL -> base +
 * '/api/webhooks/twilio-status'), validated as HTTPS ending with
 * `/api/webhooks/twilio-status`, defaulting to ALLOWED_STATUS_CALLBACK_URL.
 */
export function resolveAllowedStatusCallbackUrl(runtimeEnv = process.env) {
    const explicit = trim(runtimeEnv?.TWILIO_STATUS_CALLBACK_URL);
    if (explicit && isValidHttpsStatusCallbackUrl(explicit)) {
        return explicit;
    }
    const rawBase = trim(runtimeEnv?.DIGEST_PUBLIC_BASE_URL)
        || trim(runtimeEnv?.NEXT_PUBLIC_SITE_URL)
        || 'https://smarter.poker';
    const derived = `${rawBase.replace(/\/+$/, '')}/api/webhooks/twilio-status`;
    if (isValidHttpsStatusCallbackUrl(derived)) {
        return derived;
    }
    return ALLOWED_STATUS_CALLBACK_URL;
}

/**
 * Resolves Supabase URL and server secret key using World Hub's canonical
 * precedence: valid `SUPABASE_SECRET_KEY` (`sb_secret_...`) first, then
 * non-publishable `SUPABASE_SERVICE_ROLE_KEY`. Never returns a publishable key.
 */
export function resolveCommanderSmsSupabaseConfig(runtimeEnv = process.env) {
    const url = trim(runtimeEnv?.NEXT_PUBLIC_SUPABASE_URL) || trim(runtimeEnv?.SUPABASE_URL);
    const resolved = resolveSupabaseSecretKey(runtimeEnv || {});
    const key = resolved.key && !resolved.key.startsWith('sb_publishable_') ? resolved.key : '';
    return { url, key, source: key ? resolved.source : 'none' };
}

/**
 * Parses and validates the signed JSON SMS relay payload.
 * Returns `{ message: { to, body, statusCallback } }` or `{ error }`.
 */
export function parseSmsRelayPayload(payload, { allowedStatusCallbackUrl = ALLOWED_STATUS_CALLBACK_URL } = {}) {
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

    const canonicalCallback = isValidHttpsStatusCallbackUrl(allowedStatusCallbackUrl)
        ? trim(allowedStatusCallbackUrl)
        : ALLOWED_STATUS_CALLBACK_URL;

    let statusCallback = canonicalCallback;
    if (msg.statusCallback !== undefined && msg.statusCallback !== null) {
        if (typeof msg.statusCallback !== 'string' || msg.statusCallback !== canonicalCallback) {
            return { error: 'Invalid Status Callback URL' };
        }
        statusCallback = msg.statusCallback;
    }

    return { message: { to, body, statusCallback } };
}

async function defaultGetSupabase(runtimeEnv) {
    const { url, key } = resolveCommanderSmsSupabaseConfig(runtimeEnv);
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
        const secret = trim(runtimeEnv.SUPABASE_JWT_SECRET);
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

        const allowedStatusCallbackUrl = resolveAllowedStatusCallbackUrl(runtimeEnv);
        const parsed = parseSmsRelayPayload(payload, { allowedStatusCallbackUrl });
        if (parsed.error) {
            return res.status(400).json({ ok: false, error: parsed.error });
        }

        // Fail-closed suppression + TCPA STOP opt-out check: opted-out or
        // carrier-refused numbers must never be texted, and missing service
        // credentials or ambiguous RPC responses must fail closed.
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
            if (error || typeof data !== 'boolean') {
                console.warn(
                    '[commander-sms] suppression check failed:',
                    error?.code || error?.name || (typeof data !== 'boolean' ? 'non_boolean_response' : 'rpc_error'),
                );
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

        const { isProtectedOwnerPhone } = await import('../../../src/lib/sms/ownerPhoneProtection.mjs');
        const isOwnerDestination = isProtectedOwnerPhone({
            phone: parsed.message.to,
            env: runtimeEnv,
        });

        // TCPA inbound STOP opt-out check in newsletter_subscribers (sms:<E.164>, is_active = false).
        if (!isOwnerDestination) {
            try {
                const { data: optOutRows, error: optOutErr } = await sb
                    .from('newsletter_subscribers')
                    .select('id')
                    .eq('email', `sms:${parsed.message.to}`)
                    .eq('is_active', false)
                    .limit(1);
                if (optOutErr || !Array.isArray(optOutRows)) {
                    console.warn(
                        '[commander-sms] opt-out check failed:',
                        optOutErr?.code || optOutErr?.name || 'invalid_opt_out_response',
                    );
                    return res.status(503).json({
                        ok: false,
                        reason: 'opt_out_check_unavailable',
                        error: 'SMS Opt-Out Check Unavailable',
                    });
                }
                if (optOutRows.length > 0) {
                    return res.status(422).json({
                        ok: false,
                        suppressed: true,
                        optedOut: true,
                        reason: 'sms_opted_out',
                        error: 'Recipient Opted Out Of SMS',
                    });
                }
            } catch (err) {
                console.warn('[commander-sms] opt-out check threw:', err?.code || err?.name || 'Error');
                return res.status(503).json({
                    ok: false,
                    reason: 'opt_out_check_unavailable',
                    error: 'SMS Opt-Out Check Unavailable',
                });
            }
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
                const messageSid = typeof data?.sid === 'string' ? data.sid.trim() : '';
                if (!messageSid) {
                    console.warn('[commander-sms] twilio 2xx missing sid:', { status: r.status });
                    return res.status(502).json({
                        ok: false,
                        reason: 'twilio_invalid_response',
                        error: 'SMS Provider Returned Invalid Response',
                    });
                }
                return res.status(200).json({
                    ok: true,
                    messageId: messageSid,
                    sid: messageSid,
                    status: data?.status || 'queued',
                });
            }

            // Log only HTTP status and Twilio numeric error code; never raw phone numbers or body text.
            const twilioCode = Number(data?.code);
            console.warn('[commander-sms] twilio refused:', { status: r.status, code: data?.code ?? null });

            if (SUPPRESSED_TWILIO_CODES.has(twilioCode)) {
                if (twilioCode === 21610 && !isOwnerDestination) {
                    // Best-effort record synchronous Twilio STOP/block refusal so future sends block locally.
                    try {
                        const { error: persistErr } = await sb
                            .from('newsletter_subscribers')
                            .upsert(
                                {
                                    email: `sms:${parsed.message.to}`,
                                    is_active: false,
                                    source: 'twilio_21610_refusal',
                                    unsubscribed_at: new Date().toISOString(),
                                },
                                { onConflict: 'email' },
                            );
                        if (persistErr) {
                            console.warn('[commander-sms] 21610 opt-out persist warning:', persistErr?.code || persistErr?.name || 'Error');
                        }
                    } catch (persistErr) {
                        console.warn('[commander-sms] 21610 opt-out persist threw:', persistErr?.code || persistErr?.name || 'Error');
                    }
                }
                return res.status(422).json({
                    ok: false,
                    suppressed: true,
                    reason: 'sms_suppressed',
                    code: twilioCode,
                    error: 'Recipient Phone Number Is Suppressed',
                });
            }

            if (ACCOUNT_UNAVAILABLE_TWILIO_CODES.has(twilioCode)) {
                return res.status(503).json({
                    ok: false,
                    reason: 'twilio_account_unavailable',
                    code: twilioCode,
                    error: 'SMS Provider Account Unavailable',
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
