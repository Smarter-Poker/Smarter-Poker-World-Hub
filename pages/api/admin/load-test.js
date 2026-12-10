/**
 * Load Test API - Run load tests from admin panel
 *
 * POST /api/admin/load-test
 *   { url, method, concurrency, totalRequests, headers, body }
 *
 * GET /api/admin/load-test
 *   Returns default test suite configuration
 */
import { withAdminSecondFactor } from '../../../src/lib/adminSecondFactor.js';
import { authorizedAlert } from '../../../src/lib/operationalAlerts.mjs';
import { runLoadTest, getDefaultTestSuite } from '../../../src/lib/loadTest';
import { reportApiError } from '../../../src/lib/apiErrorHandler';

import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';

/**
 * The only origins a load test may be aimed at: this deployment itself.
 * 2026-12-10 (lane WH-D5): `url` came straight from the request body, so an
 * authorised caller could send 500 requests from our servers to any address,
 * including another company's site or an internal one. The target is now
 * resolved against a fixed list: the canonical public origin, the host names
 * Vercel states for this deployment, and (outside production only) the local
 * development server. A path such as "/api/health" is read against the
 * canonical origin. Redirects are not followed, so an own-origin address that
 * redirects elsewhere cannot carry the test off this deployment.
 */
const CANONICAL_ORIGIN = 'https://smarter.poker';

function ownOrigins() {
    const origins = new Set([CANONICAL_ORIGIN, 'https://www.smarter.poker']);
    for (const host of [process.env.VERCEL_URL, process.env.VERCEL_BRANCH_URL]) {
        const clean = String(host || '').trim().toLowerCase();
        if (/^[a-z0-9.-]+$/.test(clean)) origins.add(`https://${clean}`);
    }
    if (process.env.NODE_ENV !== 'production') {
        origins.add('http://localhost:3000');
        origins.add('http://127.0.0.1:3000');
    }
    return origins;
}

function ownOriginTarget(raw) {
    if (typeof raw !== 'string' || !raw.trim() || raw.length > 2048) return null;
    const value = raw.trim();
    // A backslash or a second slash after the first would let the parser read
    // a host out of what looks like a path.
    if (value.startsWith('/') && (value.startsWith('//') || value.includes('\\'))) return null;
    let parsed;
    try {
        parsed = value.startsWith('/') ? new URL(value, CANONICAL_ORIGIN) : new URL(value);
    } catch {
        return null;
    }
    if (parsed.username || parsed.password) return null;
    if (!ownOrigins().has(parsed.origin)) return null;
    return parsed.toString();
}

function boundedCount(value, fallback, max) {
    const n = Number.parseInt(value, 10);
    if (!Number.isFinite(n) || n < 1) return fallback;
    return Math.min(n, max);
}

const LOAD_TEST_METHODS = ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE'];

async function handler(req, res) {
  // [Phase 6.1.15] Rate limit writes — prevents enumeration + drain attacks.
  if (['POST','PUT','PATCH','DELETE'].includes(req.method)) {
    if (!applyRateLimit(req, res, LIMITS.write)) return;
  }

    // Basic auth check - only allow in development or with admin token
    if (process.env.NODE_ENV === 'production') {
        // SECURITY: a missing ADMIN_API_TOKEN is a server misconfiguration, not
        // a grant. This previously FAILED OPEN in production: with the token
        // unset the template collapsed to the literal string "Bearer undefined",
        // so `Authorization: Bearer undefined` authenticated any caller.
        const adminApiToken = process.env.ADMIN_API_TOKEN;
        if (!adminApiToken) {
            console.warn('[load-test] ADMIN_API_TOKEN is not configured - rejecting request');
            return res.status(500).json({ error: 'Server misconfigured' });
        }
        // Constant time, header only (the shared helper W3H moved the cron
        // routes onto): `!==` leaked how many leading characters matched.
        if (!authorizedAlert(req, adminApiToken)) {
            return res.status(403).json({ error: 'Forbidden - Admin access required' });
        }
    }

    if (req.method === 'GET') {
        const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || `http://localhost:3000`;
        return res.status(200).json({
            success: true,
            defaultSuite: getDefaultTestSuite(baseUrl),
        });
    }

    if (req.method === 'POST') {
        const { url, method = 'GET', concurrency = 10, totalRequests = 50, headers = {}, body } = req.body;

        if (!url) {
            return res.status(400).json({ error: 'url is required' });
        }

        const target = ownOriginTarget(url);
        if (!target) {
            return res.status(400).json({ error: 'A load test can only target this deployment. Use a path such as /api/health' });
        }
        const safeMethod = String(method || 'GET').toUpperCase();
        if (!LOAD_TEST_METHODS.includes(safeMethod)) {
            return res.status(400).json({ error: 'Unsupported method' });
        }

        // Limit concurrency and total requests to prevent abuse. Whole numbers
        // of at least 1: a zero or negative concurrency never finished.
        const safeConcurrency = boundedCount(concurrency, 10, 50);
        const safeTotal = boundedCount(totalRequests, 50, 500);

        try {
            const results = await runLoadTest({
                url: target,
                method: safeMethod,
                concurrency: safeConcurrency,
                totalRequests: safeTotal,
                headers: headers && typeof headers === 'object' && !Array.isArray(headers) ? headers : {},
                body,
                redirect: 'manual',
            });

            return res.status(200).json({ success: true, results });
        } catch (error) {
            try { reportApiError(error, req); } catch (_reportError) { console.warn('[App] Handled exception:', _reportError?.message || _reportError); }
            console.warn('[load-test] run failed:', error?.message || error);
            return res.status(500).json({ error: 'The load test could not be run' });
        }
    }

    return res.status(405).json({ error: 'Method not allowed' });
}

export default withAdminSecondFactor(handler, { adminSession: 'always' });
