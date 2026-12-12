/**
 * Central Secret & PII Log Redaction (2026-12-12, security wave 3).
 *
 * Scrubs authentication credentials, provider keys, OTP codes, sensitive
 * headers, query-string secrets, and personal identifiers (emails, phone
 * numbers) before error diagnostics or notifications leave the process.
 */

import { REDACTED, maskEmail, maskPhone, redactString, redactUrl } from './redactString.mjs';
export { REDACTED, maskEmail, maskPhone, redactString, redactUrl };

const SENSITIVE_HEADER_RE = /^(?:authorization|proxy-authorization|cookie|set-cookie|x-admin-[a-z0-9_-]*|x-api-key|apikey|x-cron-secret|x-service-key|x-internal-key|x-supabase-auth|stripe-signature|svix-signature|x-twilio-signature|x-pf-webhook-signature|x-webhook-secret)$/i;

const SENSITIVE_KEY_RE = /^(?:password|passwd|pwd|secret|token|access_token|refresh_token|id_token|apikey|api_key|authorization|cookie|cookies|set_cookie|set-cookie|x-admin-[a-z0-9_-]*|private_key|privatekey|client_secret|webhook_secret|signing_secret|session_secret|backup_code|backup_codes|backupcode|backupcodes|ssn|credit_card|card_number|cvv|cvc)$/i;

const OTP_KEY_RE = /^(?:otp|otp_code|otpcode|mfa_code|mfacode|verification_code|verificationcode|sms_code|smscode|totp|totp_code|passcode|pin|two_factor_code|security_code)$/i;

const EMAIL_KEY_RE = /^(?:email|email_address|user_email|recipient_email|to_email)$/i;
const PHONE_KEY_RE = /^(?:phone|phone_number|mobile|tel|telephone|to_number|from_number|sms_phone)$/i;

/**
 * Return a safe copy of an HTTP headers object with secret/auth/admin headers
 * replaced by '[REDACTED]'.
 */
export function redactHeaders(headers) {
    if (!headers || typeof headers !== 'object') return {};
    const out = {};
    const entries = typeof headers.entries === 'function'
        ? Array.from(headers.entries())
        : Object.entries(headers);
    for (const [key, value] of entries) {
        const lower = String(key || '').toLowerCase();
        if (SENSITIVE_HEADER_RE.test(lower)) {
            out[key] = REDACTED;
        } else if (Array.isArray(value)) {
            out[key] = value.map((item) => redactString(item));
        } else if (typeof value === 'string') {
            out[key] = redactString(value);
        } else if (value !== undefined) {
            out[key] = value;
        }
    }
    return out;
}

/**
 * Deeply scrub any plain object, array, or Error instance for safe logging.
 */
export function redactObject(value, { maxDepth = 6 } = {}, _depth = 0, _seen = new WeakSet()) {
    if (value === null || value === undefined) return value;
    if (typeof value === 'string') return redactString(value);
    if (typeof value === 'number' || typeof value === 'boolean') return value;
    if (_depth >= maxDepth) return '[Truncated]';

    if (value instanceof Error) {
        const out = {
            name: redactString(value.name || 'Error'),
            message: redactString(value.message || ''),
        };
        if (value.code !== undefined) out.code = typeof value.code === 'string' ? redactString(value.code) : value.code;
        if (value.status !== undefined) out.status = value.status;
        if (value.statusCode !== undefined) out.statusCode = value.statusCode;
        return out;
    }

    if (typeof value !== 'object') return redactString(String(value));
    if (_seen.has(value)) return '[Circular]';
    _seen.add(value);

    if (Array.isArray(value)) {
        return value.map((item) => redactObject(item, { maxDepth }, _depth + 1, _seen));
    }

    const out = {};
    for (const [key, val] of Object.entries(value)) {
        const lower = String(key || '').toLowerCase();
        if (lower === 'headers' && val && typeof val === 'object') {
            out[key] = redactHeaders(val);
        } else if (OTP_KEY_RE.test(lower)) {
            out[key] = '[REDACTED_OTP]';
        } else if (SENSITIVE_KEY_RE.test(lower) || SENSITIVE_HEADER_RE.test(lower)) {
            out[key] = REDACTED;
        } else if (EMAIL_KEY_RE.test(lower) && typeof val === 'string') {
            out[key] = maskEmail(val);
        } else if (PHONE_KEY_RE.test(lower) && (typeof val === 'string' || typeof val === 'number')) {
            out[key] = maskPhone(val);
        } else if (lower === 'code' && typeof val === 'string' && /^\d{6}$/.test(val.trim())) {
            out[key] = '[REDACTED_OTP]';
        } else {
            out[key] = redactObject(val, { maxDepth }, _depth + 1, _seen);
        }
    }
    return out;
}

/**
 * Produce a redacted error summary safe to pass to loggers or error sinks.
 */
export function redactError(error) {
    if (error instanceof Error) {
        return {
            name: redactString(error.name || 'Error'),
            message: redactString(error.message || 'Unknown error'),
        };
    }
    if (typeof error === 'string') {
        return { name: 'Error', message: redactString(error) };
    }
    if (error && typeof error === 'object') {
        const name = typeof error.name === 'string' ? redactString(error.name) : 'Error';
        const message = typeof error.message === 'string'
            ? redactString(error.message)
            : redactString(JSON.stringify(redactObject(error)));
        return { name, message };
    }
    return { name: 'Error', message: 'Unknown error' };
}

export default {
    REDACTED,
    maskEmail,
    maskPhone,
    redactString,
    redactUrl,
    redactHeaders,
    redactObject,
    redactError,
};
