/**
 * Server-side VIP checkout refusal & interactive-prompt funnel telemetry.
 *
 * Records non-2xx subscription responses from /api/store/create-checkout-session
 * into public.marketplace_funnel_events ONLY on the live production runtime
 * (isProductionRuntime(env) === true), with zero PII in properties or session_id.
 *
 * Classifies interactive pre-confirmations ('prompt') separately from genuine
 * server refusals/errors ('refusal') so funnel drop-off between store_checkout_started
 * and store_checkout_session_created is 100% attributable by reason code.
 */
import { createHash, randomUUID } from 'node:crypto';
import { isProductionRuntime } from '../isProductionRuntime.mjs';
import { readVipNavigationEntry } from './vipNavigation.mjs';

export const VIP_SERVER_REFUSAL_EVENT = 'store_checkout_server_refused';

export const VIP_CHECKOUT_PROMPT_CODES = Object.freeze(
    new Set([
        'VIP_INTRO_CHANGE_PAYMENT',
        'BANKROLL_CHALLENGE_VIP_CONFIRMATION_REQUIRED',
        'SUBSCRIPTION_CHECKOUT_EXISTS',
        'VIP_INTRO_OFFER_AVAILABLE',
    ])
);

export function normalizeServerRefusalCode(code, status = 500) {
    const raw = typeof code === 'string' ? code.trim().toUpperCase() : '';
    const cleaned = raw.replace(/[^A-Z0-9_]/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '');
    if (cleaned) return cleaned.slice(0, 80);
    if (Number(status) === 429) return 'RATE_LIMITED';
    if (Number(status) === 401) return 'AUTH_REQUIRED';
    if (Number(status) === 403) return 'EMAIL_NOT_VERIFIED';
    return Number.isInteger(Number(status)) && Number(status) >= 400
        ? `HTTP_${Number(status)}`
        : 'UNKNOWN_REFUSAL';
}

export function classifyVipServerRefusalStage(code) {
    const normalized = normalizeServerRefusalCode(code);
    return VIP_CHECKOUT_PROMPT_CODES.has(normalized) ? 'prompt' : 'refusal';
}

function extractValidatedEntry(req) {
    const headerEntry = readVipNavigationEntry(req?.headers?.['x-vip-entry']);
    if (headerEntry) return headerEntry;

    for (const candidateUrl of [req?.body?.cancelUrl, req?.headers?.referer]) {
        if (typeof candidateUrl !== 'string' || !candidateUrl) continue;
        try {
            const parsed = new URL(candidateUrl, 'https://smarter.poker');
            const parsedEntry = readVipNavigationEntry(parsed.searchParams.get('entry'));
            if (parsedEntry) return parsedEntry;
        } catch {
            // Ignore malformed URLs; never record unvalidated strings.
        }
    }
    return null;
}

function privacySafeRefusalSessionId({ userId, req, fallbackId, now = new Date() }) {
    const day = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/Chicago',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).format(now);
    const reqKey =
        typeof req?.headers?.['x-checkout-request-id'] === 'string'
            ? req.headers['x-checkout-request-id'].trim().slice(0, 128)
            : '';
    const subject =
        (typeof userId === 'string' && userId.trim()) || reqKey || fallbackId;
    const hex = createHash('sha256')
        .update(`vip-server-refusal:v1:${day}:${subject}`)
        .digest('hex');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

/**
 * Persist a privacy-safe server refusal telemetry row on production only.
 * Completely fail-open: never throws.
 */
export async function recordServerVipCheckoutRefusal(
    supabaseOrGetter,
    {
        userId = null,
        req = null,
        status = 500,
        code = null,
        checkoutType = 'subscription',
        env = process.env,
        now = new Date(),
    } = {}
) {
    try {
        if (!isProductionRuntime(env)) {
            return { recorded: false, reason: 'non_production' };
        }
        const httpStatus = Number(status);
        if (!Number.isInteger(httpStatus) || httpStatus < 400) {
            return { recorded: false, reason: 'not_error_status' };
        }
        const supabase =
            typeof supabaseOrGetter === 'function' ? supabaseOrGetter() : supabaseOrGetter;
        if (!supabase || typeof supabase.from !== 'function') {
            return { recorded: false, reason: 'supabase_unavailable' };
        }

        const reason = normalizeServerRefusalCode(code, httpStatus);
        const stage = classifyVipServerRefusalStage(reason);
        const entry = extractValidatedEntry(req);
        const eventId = randomUUID();
        const sessionId = privacySafeRefusalSessionId({
            userId,
            req,
            fallbackId: eventId,
            now,
        });

        const normalizedType = checkoutType === 'vip_lifetime' ? 'vip_lifetime' : 'subscription';
        const receipt = {
            event_id: eventId,
            session_id: sessionId,
            event_name: VIP_SERVER_REFUSAL_EVENT,
            route: 'vip',
            properties: {
                type: normalizedType,
                reason,
                stage,
                status: httpStatus,
                ...(entry ? { entry } : {}),
            },
        };

        const { error } = await supabase
            .from('marketplace_funnel_events')
            .upsert(receipt, { onConflict: 'event_id', ignoreDuplicates: true });
        if (error) {
            return { recorded: false, reason: 'db_error' };
        }
        return { recorded: true, receipt };
    } catch {
        return { recorded: false, reason: 'exception' };
    }
}
