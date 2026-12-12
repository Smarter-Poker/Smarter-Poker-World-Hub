/**
 * Compact string/URL secret & PII redactor (2026-12-12, security wave 3).
 *
 * Kept intentionally small so API routes importing apiErrorHandler stay well
 * within serverless bundle budgets while scrubbing tokens, JWTs, provider
 * keys, OTPs, sensitive headers, query-string secrets, emails, and phones.
 */

export const REDACTED = '[REDACTED]';

const RULES = [
    [/(https?:\/\/)([^:@/\s]+:[^@/\s]+)@/gi, `$1${REDACTED}@`],
    [/\b(Bearer|Basic|Token)\s+[A-Za-z0-9._~+/=-]{8,}\b/gi, `$1 ${REDACTED}`],
    [/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]*\b/g, '[REDACTED_JWT]'],
    [/\b(?:sb_secret|sbp)_[A-Za-z0-9_-]{8,}\b/g, '[REDACTED_SUPABASE_KEY]'],
    [/\b(?:sk_live|sk_test|rk_live|rk_test|whsec)_[A-Za-z0-9]{8,}\b/g, '[REDACTED_STRIPE_KEY]'],
    [/\b(?:gh[pousr]_[A-Za-z0-9]{12,}|github_pat_[A-Za-z0-9_]{12,})\b/g, '[REDACTED_GITHUB_TOKEN]'],
    [/\b(?:xai-[A-Za-z0-9_-]{12,}|re_[A-Za-z0-9_]{16,}|AKIA[0-9A-Z]{16}|xox[baprs]-[A-Za-z0-9-]{10,})\b/g, '[REDACTED_API_KEY]'],
    [/([?&](?:token|access_token|refresh_token|id_token|key|api_key|apikey|secret|password|passwd|pwd|code|otp|auth|sig|signature|x-api-key|x-admin-secret|x-cron-secret|session|jwt)=)([^&\s#'"`]+)/gi, `$1${REDACTED}`],
    [/\b((?:authorization|cookie|set-cookie|x-admin-[a-z0-9_-]+|x-cron-secret|x-api-key|apikey)\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^\s,;&}]+)/gi, `$1${REDACTED}`],
    [/\b((?:otp(?:_code)?|verification[_\s-]?code|mfa[_\s-]?code|2fa[_\s-]?code|passcode|pin|security[_\s-]?code|code)\s*(?:is|[:=])\s*["']?)(\d{6})(["']?)\b/gi, '$1[REDACTED_OTP]$3'],
    [/\b([A-Za-z0-9._%+-])[A-Za-z0-9._%+-]{0,63}@([A-Za-z0-9.-]+\.[A-Za-z]{2,})\b/g, '$1***@$2'],
];

const PHONE_E164_RE = /(?<![A-Za-z0-9])(\+[1-9]\d{6,14})(?![A-Za-z0-9])/g;
const PHONE_US_RE = /(?<![A-Za-z0-9-])(?:\+?1[-.\s]?)?(?:\(\d{3}\)|\b\d{3}[-.\s])\s?\d{3}[-.\s]\d{4}\b(?![A-Za-z0-9-])/g;

export function maskEmail(value) {
    if (typeof value !== 'string') return REDACTED;
    const s = value.trim();
    const at = s.indexOf('@');
    return at > 0 && at < s.length - 1 ? `${s[0]}***@${s.slice(at + 1)}` : REDACTED;
}

export function maskPhone(value) {
    if (typeof value !== 'string' && typeof value !== 'number') return REDACTED;
    const d = String(value).replace(/\D/g, '');
    return d.length >= 7 ? `***${d.slice(-4)}` : REDACTED;
}

export function redactString(input) {
    if (input === null || input === undefined) return '';
    let text = String(input);
    if (!text) return '';
    for (const [re, repl] of RULES) text = text.replace(re, repl);
    return text.replace(PHONE_E164_RE, maskPhone).replace(PHONE_US_RE, maskPhone);
}

export function redactUrl(rawUrl) {
    return typeof rawUrl === 'string' && rawUrl ? redactString(rawUrl) : '';
}
