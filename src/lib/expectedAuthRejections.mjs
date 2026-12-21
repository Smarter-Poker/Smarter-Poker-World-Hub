/**
 * Expected user-input and user-action authentication rejections that must not
 * be persisted as application crashes in public.client_crash_log.
 *
 * Pure zero-dependency ESM module so build-safety-gate CHECK 8 and Node VM
 * route harnesses can load it without node_modules.
 *
 * Policy:
 *   - Wrong password / unknown email (`invalid_credentials`, "Invalid login credentials"),
 *     user-cancelled OAuth consent (`access_denied`), expired/used one-time links
 *     (`otp_expired`), unconfirmed email (`email_not_confirmed`), and per-address
 *     send cooldowns (`over_email_send_rate_limit`) are normal user-input outcomes
 *     handled via inline UI feedback, never application defects.
 *   - Genuine runtime exceptions (`TypeError`, `ReferenceError`, `SyntaxError`,
 *     `RangeError`, `ChunkLoadError`) and server/provider failures (`server_error`,
 *     `unexpected_failure`, "Unable to exchange external code", `oauth_no_email`,
 *     database/5xx errors) ALWAYS return `null` so they continue to be persisted.
 */

export const EXPECTED_AUTH_REJECTION_CODES = Object.freeze([
  'invalid_credentials',
  'access_denied',
  'otp_expired',
  'email_not_confirmed',
  'over_email_send_rate_limit',
  'over_sms_send_rate_limit',
]);

const JS_RUNTIME_EXCEPTION_NAMES = new Set([
  'typeerror',
  'referenceerror',
  'syntaxerror',
  'rangeerror',
  'urierror',
  'evalerror',
  'chunkloaderror',
]);

const SERVER_AUTH_FAILURE_CODES = new Set([
  'server_error',
  'unexpected_failure',
  'temporarily_unavailable',
  'oauth_no_email',
  '500',
  '502',
  '503',
  '504',
]);

const SERVER_AUTH_FAILURE_MESSAGE_RE =
  /unable to exchange external code|database error|internal server error|\bunexpected_failure\b|returned a session with no email/i;

function norm(value) {
  if (value === undefined || value === null) return '';
  return String(value).trim().toLowerCase();
}

/**
 * Returns a stable `expected-auth:<code>` reason string when the payload
 * represents an expected user-input or user-cancelled auth rejection, or `null`
 * when it must be treated as a real crash / operational failure.
 */
export function expectedAuthRejectionReason({
  flow,
  errorName,
  code,
  errorCode,
  message,
} = {}) {
  const normFlow = norm(flow);
  const normName = norm(errorName);
  const normCode = norm(code);
  const normErrorCode = norm(errorCode);
  const normMsg = norm(message);

  // Provider scope defect (OAuth succeeded without sharing email) is an operational issue.
  if (normFlow === 'oauth_no_email') return null;

  // Never suppress JavaScript runtime exceptions.
  if (JS_RUNTIME_EXCEPTION_NAMES.has(normName)) return null;
  if (/^(?:typeerror|referenceerror|syntaxerror|rangeerror|chunkloaderror):/i.test(normMsg)) {
    return null;
  }

  // Never suppress server/provider handshake or database failures, even if paired
  // with an ambiguous OAuth error parameter.
  if (
    SERVER_AUTH_FAILURE_CODES.has(normName) ||
    SERVER_AUTH_FAILURE_CODES.has(normCode) ||
    SERVER_AUTH_FAILURE_CODES.has(normErrorCode) ||
    SERVER_AUTH_FAILURE_MESSAGE_RE.test(normMsg)
  ) {
    return null;
  }

  const tokens = new Set([normName, normCode, normErrorCode].filter(Boolean));

  if (
    tokens.has('invalid_credentials') ||
    normMsg.includes('invalid login credentials') ||
    /\binvalid credentials\b/.test(normMsg)
  ) {
    return 'expected-auth:invalid_credentials';
  }

  if (
    tokens.has('otp_expired') ||
    /\botp_expired\b/.test(normMsg) ||
    normMsg.includes('email link is invalid or has expired') ||
    normMsg.includes('token has expired or is invalid') ||
    normMsg.includes('verification link is invalid or expired')
  ) {
    return 'expected-auth:otp_expired';
  }

  if (
    tokens.has('email_not_confirmed') ||
    normMsg.includes('email not confirmed')
  ) {
    return 'expected-auth:email_not_confirmed';
  }

  if (
    tokens.has('over_email_send_rate_limit') ||
    tokens.has('over_sms_send_rate_limit') ||
    /\bover_(?:email|sms)_send_rate_limit\b/.test(normMsg) ||
    normMsg.includes('email rate limit exceeded') ||
    normMsg.includes('sms rate limit exceeded') ||
    normMsg.includes('for security purposes, you can only request this after')
  ) {
    return 'expected-auth:over_email_send_rate_limit';
  }

  if (
    tokens.has('access_denied') ||
    /\baccess_denied\b/.test(normMsg) ||
    normMsg.includes('the user denied your request') ||
    normMsg.includes('user denied access') ||
    normMsg.includes('user cancelled login') ||
    normMsg.includes('user canceled login')
  ) {
    return 'expected-auth:access_denied';
  }

  return null;
}
