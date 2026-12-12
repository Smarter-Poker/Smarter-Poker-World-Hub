/**
 * Local API diagnostics and error responses with central secret & PII redaction
 * (2026-12-12, security wave 3).
 *
 * Overrides the vendored commander-shared shim so every error logged through
 * reportApiError or withApiErrorHandler scrubs Bearer tokens, JWTs, provider
 * secrets (sb_secret_*, sk_live_*, ghp_*, github_pat_*), OTPs, auth/admin
 * headers, query-string secrets, and emails/phones before anything reaches logs.
 */
import { redactString } from './security/redactString.mjs';

function routeOf(req) {
    const raw = typeof req?.url === 'string'
        ? req.url
        : typeof req?.route === 'string' && req.route.startsWith('/')
            ? req.route
            : '';
    return raw ? redactString(raw).split('?')[0].slice(0, 200) : 'unknown';
}

/** Logs only the redacted error summary and route, never headers, body or user context. */
export function reportApiError(error, req) {
    try {
        const name = error instanceof Error
            ? redactString(error.name || 'Error')
            : typeof error?.name === 'string'
                ? redactString(error.name)
                : 'Error';
        const message = error instanceof Error
            ? redactString(error.message || 'Unknown error')
            : typeof error === 'string'
                ? redactString(error)
                : typeof error?.message === 'string'
                    ? redactString(error.message)
                    : 'Unknown error';
        console.error('[API Error]', {
            route: routeOf(req),
            method: typeof req?.method === 'string' ? req.method.slice(0, 16) : 'unknown',
            name,
            message,
        });
    } catch { /* A broken console must not change the API response. */ }
}

/** Preserves handler results, safe production errors and already-sent responses. */
export function withApiErrorHandler(handler) {
    return async (req, res) => {
        try {
            return await handler(req, res);
        } catch (error) {
            reportApiError(error, req);
            if (!res.headersSent) {
                const safeMessage = process.env.NODE_ENV === 'production'
                    ? 'Internal server error'
                    : (redactString(error?.message || '') || 'Internal server error');
                return res.status(500).json({
                    success: false,
                    error: safeMessage,
                });
            }
            return undefined;
        }
    };
}

export default { reportApiError, withApiErrorHandler };
