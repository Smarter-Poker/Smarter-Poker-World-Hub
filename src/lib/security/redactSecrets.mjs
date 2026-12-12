/**
 * Central Secret & PII Log Redaction (2026-12-12, security wave 3).
 *
 * Scrubs authentication credentials, provider keys, OTP codes, sensitive
 * headers, query-string secrets, and personal identifiers (emails, phone
 * numbers) before error diagnostics or notifications leave the process.
 */

export const REDACTED = '[REDACTED]';

const SENSITIVE_HEADER_RE = /^(?:authorization|proxy-authorization|cookie|set-cookie|x-admin-[a-z0-9_-]*|x-api-key|apikey|x-cron-secret|x-service-key|x-internal-key|x-supabase-auth|stripe-signature|svix-signature|x-twilio-signature|x-pf-webhook-signature|x-webhook-secret)$/i;

const SENSITIVE_KEY_RE = /^(?:password|passwd|pwd|secret|token|access_token|refresh_token|id_token|apikey|api_key|authorization|cookie|cookies|set_cookie|set-cookie|x-admin-[a-z0-9_-]*|private_key|privatekey|client_secret|webhook_secret|signing_secret|session_secret|backup_code|backup_codes|backupcode|backupcodes|ssn|credit_card|card_number|cvv|cvc)$/i;

const OTP_KEY_RE = /^(?:otp|otp_code|otpcode|mfa_code|mfacode|verification_code|verificationcode|sms_code|smscode|totp|totp_code|passcode|pin|two_factor_code|security_code)$/i;

const EMAIL_KEY_RE = /^(?:email|email_address|user_email|recipient_email|to_email)$/i;
const PHONE_KEY_RE = /^(?:phone|phone_number|mobile|tel|telephone|to_number|from_number|sms_phone)$/i;

const SENSITIVE_QUERY_PARAM_RE = /([?&](?:token|access_token|refresh_token|id_token|key|api_key|apikey|secret|password|passwd|pwd|code|otp|auth|sig|signature|x-api-key|x-admin-secret|x-cron-secret|session|jwt)=)([^&\s#'"`]+)/gi;

// Patterns ordered from most specific structured tokens to generic PII.
const JWT_RE = /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]*\b/g;
const AUTH_SCHEME_RE = /\b(Bearer|Basic|Token)\s+[A-Za-z0-9._~+/=-]{8,}\b/gi;
const SUPABASE_KEY_RE = /\b(?:sb_secret|sbp)_[A-Za-z0-9_-]{8,}\b/g;
const STRIPE_KEY_RE = /\b(?:sk_live|sk_test|rk_live|rk_test|whsec)_[A-Za-z0-9]{8,}\b/g;
const GITHUB_TOKEN_RE = /\b(?:gh[pousr]_[A-Za-z0-9]{12,}|github_pat_[A-Za-z0-9_]{12,})\b/g;
const OTHER_API_KEY_RE = /\b(?:xai-[A-Za-z0-9_-]{12,}|re_[A-Za-z0-9_]{16,}|AKIA[0-9A-Z]{16}|xox[baprs]-[A-Za-z0-9-]{10,})\b/g;
const URL_USERINFO_RE = /(https?:\/\/)([^:@/\s]+:[^@/\s]+)@/gi;
const INLINE_HEADER_SECRET_RE = /\b((?:authorization|cookie|set-cookie|x-admin-[a-z0-9_-]+|x-cron-secret|x-api-key|apikey)\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^\s,;&}]+)/gi;
const CONTEXT_OTP_RE = /\b((?:otp(?:_code)?|verification[_\s-]?code|mfa[_\s-]?code|2fa[_\s-]?code|passcode|pin|security[_\s-]?code|code)\s*(?:is|[:=])\s*["']?)(\d{6})(["']?)\b/gi;
const EMAIL_RE = /\b([A-Za-z0-9._%+-])[A-Za-z0-9._%+-]{0,63}@([A-Za-z0-9.-]+\.[A-Za-z]{2,})\b/g;
// Matches E.164 (+15551234567) or North American formatted numbers ((555) 123-4567, 555-123-4567)
// without matching ISO dates (2026-12-12) or hex UUID segments.
const PHONE_E164_RE = /(?<![A-Za-z0-9])(\+[1-9]\d{6,14})(?![A-Za-z0-9])/g;
const PHONE_US_RE = /(?<![A-Za-z0-9-])(?:\+?1[-.\s]?)?(?:\(\d{3}\)|\b\d{3}[-.\s])\s?\d{3}[-.\s]\d{4}\b(?![A-Za-z0-9-])/g;

export function maskEmail(value) {
    if (typeof value !== 'string') return REDACTED;
    const trimmed = value.trim();
    const at = trimmed.indexOf('@');
    if (at <= 0 || at === trimmed.length - 1) return REDACTED;
    const domain = trimmed.slice(at + 1);
    return `${trimmed[0]}***@${domain}`;
}

export function maskPhone(value) {
    if (typeof value !== 'string' && typeof value !== 'number') return REDACTED;
    const digits = String(value).replace(/\D/g, '');
    if (digits.length < 7) return REDACTED;
    return `***${digits.slice(-4)}`;
}

/**
 * Scrub secrets, tokens, OTPs, sensitive headers, query secrets, emails,
 * and phone numbers from any string.
 */
export function redactString(input) {
    if (input === null || input === undefined) return '';
    let text = String(input);
    if (!text) return '';

    text = text.replace(URL_USERINFO_RE, `$1${REDACTED}@`);
    text = text.replace(AUTH_SCHEME_RE, '$1 [REDACTED]');
    text = text.replace(JWT_RE, '[REDACTED_JWT]');
    text = text.replace(SUPABASE_KEY_RE, '[REDACTED_SUPABASE_KEY]');
    text = text.replace(STRIPE_KEY_RE, '[REDACTED_STRIPE_KEY]');
    text = text.replace(GITHUB_TOKEN_RE, '[REDACTED_GITHUB_TOKEN]');
    text = text.replace(OTHER_API_KEY_RE, '[REDACTED_API_KEY]');
    text = text.replace(SENSITIVE_QUERY_PARAM_RE, `$1${REDACTED}`);
    text = text.replace(INLINE_HEADER_SECRET_RE, `$1${REDACTED}`);
    text = text.replace(CONTEXT_OTP_RE, '$1[REDACTED_OTP]$3');
    text = text.replace(EMAIL_RE, '$1***@$2');
    text = text.replace(PHONE_E164_RE, (m) => maskPhone(m));
    text = text.replace(PHONE_US_RE, (m) => maskPhone(m));

    return text;
}

/**
 * Scrub sensitive query parameters and credentials from a URL or route string.
 */
export function redactUrl(rawUrl) {
    if (typeof rawUrl !== 'string' || !rawUrl) return '';
    return redactString(rawUrl);
}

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
