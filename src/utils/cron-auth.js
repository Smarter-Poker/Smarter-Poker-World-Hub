/**
 * Cron Authentication Helper
 * Validates requests from external cron services (cron-job.org) and Vercel's built-in cron.
 *
 * Usage:
 *   import { validateCronAuth } from '../utils/cron-auth';
 *
 *   export default async function handler(req, res) {
 *     if (!validateCronAuth(req)) {
 *       return res.status(401).json({ error: 'Unauthorized' });
 *     }
 *     // ... handler logic
 *   }
 *
 * CONTRACT: returns `true` only when the caller presented the correct secret,
 * `false` when it presented a wrong/absent one (call sites turn that into 401).
 * When CRON_SECRET itself is not configured this THROWS — callers surface that
 * as a 500, because a misconfiguration must never become an authorization
 * decision. Do NOT "simplify" the throw back into `return true`.
 */

import crypto from 'crypto';

export function validateCronAuth(req) {
    const cronSecret = process.env.CRON_SECRET;

    // SECURITY: a missing CRON_SECRET is a server misconfiguration, not an
    // authorization decision.
    //
    // This previously FAILED OPEN — `if (!cronSecret) return true` meant an
    // unset (or misspelled) CRON_SECRET silently disabled authentication on
    // every cron route in this repo and accepted any anonymous caller.
    //
    // We THROW rather than return a richer value on purpose: every call site
    // uses the `if (!validateCronAuth(req)) return 401` shape, so a throw still
    // fails CLOSED at any call site that was missed. Returning an object here
    // would make `!result` permanently false and authorize every caller.
    if (!cronSecret) {
        console.warn('[cron-auth] CRON_SECRET is not configured - rejecting cron request');
        throw new Error('Cron authentication is not configured');
    }

    // Header only, and constant time (2026-12-08, review F1.10).
    //
    // This used to accept the secret as `?secret=` as well and compared with
    // `===`. A query string is written to the host's access log, to any proxy
    // log on the way and to the browser history of whoever pastes the URL, so
    // the one secret that opens every cron route was being copied into places
    // nobody rotates. No first-party caller used that form: the Open Claw
    // dispatcher and Vercel's own cron both send `Authorization: Bearer`.
    //   x-cron-secret         external cron services
    //   Authorization: Bearer the dispatcher, Vercel cron
    const presented = [];
    const header = firstHeader(req?.headers?.['x-cron-secret']);
    if (header) presented.push(header);
    const authorization = firstHeader(req?.headers?.authorization);
    if (authorization && authorization.startsWith('Bearer ')) presented.push(authorization.slice(7));

    let ok = false;
    for (const candidate of presented) {
        // No early exit: every presented value costs the same comparison.
        if (safeEqual(candidate, cronSecret)) ok = true;
    }
    return ok;
}

function firstHeader(value) {
    const v = Array.isArray(value) ? value[0] : value;
    return typeof v === 'string' && v ? v : null;
}

/** Constant-time comparison that does not leak the secret's length. */
function safeEqual(candidate, secret) {
    const key = crypto.randomBytes(32);
    const a = crypto.createHmac('sha256', key).update(String(candidate)).digest();
    const b = crypto.createHmac('sha256', key).update(String(secret)).digest();
    return crypto.timingSafeEqual(a, b);
}
