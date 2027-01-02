/**
 * One-shot transactional email through the platform's Resend account.
 *
 * Built for callers that sit on a payment path (the Stripe webhook): it makes
 * exactly ONE attempt with a short timeout, never throws, and always passes
 * the caller's Idempotency-Key so a redelivered event cannot mail the same
 * member twice. The account and sender domain come from resendAccount.mjs,
 * the same helper every other sender uses.
 */
import { resendApiKey, resendFrom } from './resendAccount.mjs';

export const TRANSACTIONAL_FROM = 'Smarter.Poker <noreply@smarter.poker>';
const RESEND_ENDPOINT = 'https://api.resend.com/emails';
const EMAIL_PATTERN = /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]+$/;

export function isDeliverableAddress(value) {
    return typeof value === 'string' && value.length <= 254 && EMAIL_PATTERN.test(value.trim());
}

export async function sendTransactionalEmail({
    to,
    subject,
    html,
    text,
    idempotencyKey,
    scheduledAt = null,
    retryOn429 = false,
    from = TRANSACTIONAL_FROM,
    replyTo = null,
    headers = null,
    attachments = null,
    fetchImpl = globalThis.fetch,
    timeoutMs = 8000,
    env = process.env,
} = {}) {
    try {
        const apiKey = resendApiKey(env);
        if (!apiKey) return { ok: false, error: 'email_not_configured' };
        const normalizedTo = Array.isArray(to)
            ? (to.length === 1 && typeof to[0] === 'string' ? to[0].trim() : '')
            : (typeof to === 'string' ? to.trim() : '');
        if (!isDeliverableAddress(normalizedTo)) return { ok: false, error: 'invalid_recipient' };
        if (!subject || !html || !text) return { ok: false, error: 'incomplete_message' };
        if (typeof idempotencyKey !== 'string' || !idempotencyKey || idempotencyKey.length > 256) {
            return { ok: false, error: 'missing_idempotency_key' };
        }
        const payload = {
            from: resendFrom(from, env),
            to: [normalizedTo],
            subject,
            html,
            text,
            ...(replyTo ? { reply_to: replyTo } : {}),
            ...(headers ? { headers } : {}),
            ...(Array.isArray(attachments) && attachments.length > 0 ? { attachments } : {}),
        };
        if (typeof scheduledAt === 'string' && scheduledAt.trim()) {
            payload.scheduled_at = scheduledAt.trim();
        }
        const sendOnce = () => fetchImpl(RESEND_ENDPOINT, {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${apiKey}`,
                'Content-Type': 'application/json',
                'Idempotency-Key': idempotencyKey,
            },
            signal: AbortSignal.timeout(timeoutMs),
            body: JSON.stringify(payload),
        });
        let response = await sendOnce();
        if (response.status === 429 && retryOn429 === true) {
            await new Promise((resolve) => setTimeout(resolve, 650));
            response = await sendOnce();
        }
        const body = await response.json().catch(() => ({}));
        if (response.ok && body?.id) return { ok: true, id: String(body.id) };
        const detail = typeof body?.message === 'string' && body.message.trim()
            ? body.message.trim().slice(0, 200)
            : undefined;
        return detail
            ? { ok: false, error: `resend_${response.status}`, detail }
            : { ok: false, error: `resend_${response.status}` };
    } catch (error) {
        return { ok: false, error: `resend_threw:${String(error?.name || 'Error')}` };
    }
}
