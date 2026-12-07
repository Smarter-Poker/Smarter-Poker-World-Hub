/**
 * PRELUDE VERIFY v2 — OTP DELIVERY & VERIFICATION CLIENT
 *
 * Added 2026-12-07 after the production Twilio account was suspended
 * (status 4 / error 20003). Prelude Verify v2 carries both US (+1)
 * and international SMS + Voice OTP codes through pre-approved carrier routes
 * using plain HTTPS fetch with Bearer token auth (PRELUDE_API_KEY).
 *
 * Server-only module — never import from client bundles.
 */

export const PRELUDE_API_BASE = 'https://api.prelude.dev';
export const PRELUDE_VERIFY_MARKER = '__PRELUDE_VERIFY__';

/** Map Smarter.Poker OTP channel ('sms' | 'call' | 'whatsapp') to Prelude v2 preferred_channel. */
export function mapChannelToPrelude(channel) {
    if (channel === 'call') return 'voice';
    if (channel === 'whatsapp') return 'whatsapp';
    return 'sms';
}

function makePreludeError(message, { code, status, reason = null } = {}) {
    const err = new Error(message);
    err.provider = 'prelude';
    err.code = code || 'prelude_error';
    if (status != null) err.status = status;
    if (reason != null) err.reason = reason;
    return err;
}

function normalizeHttpErrorCode(status, bodyCode) {
    const raw = typeof bodyCode === 'string' ? bodyCode.trim().toLowerCase() : '';
    if (raw) {
        if (raw.includes('phone') || raw.includes('target') || raw === 'invalid_phone_number') return 'invalid_phone_number';
        if (raw.includes('rate') || raw.includes('limit') || raw === 'too_many_requests') return 'too_many_requests';
        if (raw.includes('balance') || raw.includes('credit') || raw.includes('payment')) return 'insufficient_balance';
        if (raw.includes('channel')) return 'channel_unavailable';
        if (raw.includes('block')) return 'blocked';
    }
    if (status === 401 || status === 403) return 'unauthorized';
    if (status === 402) return 'insufficient_balance';
    if (status === 429) return 'too_many_requests';
    if (status === 400 || status === 422) return 'invalid_phone_number';
    return raw || `http_${status}`;
}

/**
 * Start (or retry) a Prelude v2 OTP verification.
 * POST https://api.prelude.dev/v2/verification
 */
export async function sendPreludeVerification({
    apiKey,
    phone,
    channel = 'sms',
    codeSize = 4,
    ip = null,
    userAgent = null,
    fetchImpl = fetch,
} = {}) {
    const key = String(apiKey || '').trim();
    if (!key) {
        throw makePreludeError('Prelude API key is not configured', { code: 'unauthorized', status: 503 });
    }

    const preferredChannel = mapChannelToPrelude(channel);
    const signals = {};
    if (typeof ip === 'string' && ip.trim()) signals.ip = ip.trim();
    if (typeof userAgent === 'string' && userAgent.trim()) signals.user_agent = userAgent.trim().slice(0, 512);

    const payload = {
        target: {
            type: 'phone_number',
            value: phone,
        },
        options: {
            code_size: codeSize,
            preferred_channel: preferredChannel,
        },
        ...(Object.keys(signals).length > 0 ? { signals } : {}),
    };

    const res = await fetchImpl(`${PRELUDE_API_BASE}/v2/verification`, {
        method: 'POST',
        headers: {
            Authorization: `Bearer ${key}`,
            'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(10000),
    });

    const body = await res.json().catch(() => ({}));

    if (!res.ok) {
        const mappedCode = normalizeHttpErrorCode(res.status, body?.code || body?.type);
        const msg = body?.message || body?.error || `Prelude verification failed with HTTP ${res.status}`;
        throw makePreludeError(msg, { code: mappedCode, status: res.status });
    }

    if (body?.status === 'blocked') {
        throw makePreludeError(
            `Prelude blocked verification${body?.reason ? ` (${body.reason})` : ''}`,
            { code: 'blocked', status: 400, reason: body?.reason || null }
        );
    }

    return {
        id: body?.id || null,
        status: body?.status || 'success',
        channel: body?.channels?.[0] || preferredChannel,
    };
}

/**
 * Check a user-supplied OTP code against Prelude v2.
 * POST https://api.prelude.dev/v2/verification/check
 */
export async function checkPreludeVerification({
    apiKey,
    phone,
    code,
    fetchImpl = fetch,
} = {}) {
    const key = String(apiKey || '').trim();
    if (!key) {
        throw makePreludeError('Prelude API key is not configured', { code: 'unauthorized', status: 503 });
    }

    const res = await fetchImpl(`${PRELUDE_API_BASE}/v2/verification/check`, {
        method: 'POST',
        headers: {
            Authorization: `Bearer ${key}`,
            'Content-Type': 'application/json',
        },
        body: JSON.stringify({
            target: {
                type: 'phone_number',
                value: phone,
            },
            code: String(code || '').trim(),
        }),
        signal: AbortSignal.timeout(10000),
    });

    const body = await res.json().catch(() => ({}));

    if (!res.ok) {
        const mappedCode = normalizeHttpErrorCode(res.status, body?.code || body?.type);
        const msg = body?.message || body?.error || `Prelude check failed with HTTP ${res.status}`;
        throw makePreludeError(msg, { code: mappedCode, status: res.status });
    }

    const status = body?.status || 'failure';
    return {
        id: body?.id || null,
        status,
        approved: status === 'success',
        expired: status === 'expired_or_not_found',
    };
}
