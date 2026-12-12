/**
 * POST /api/auth/sign-in-device
 * Auth: Bearer token (the caller's own, freshly established session)
 * Body: { reason: 'sign_in' | 'seen' }
 *
 * [2026-12-11, player protection] Every smarter.poker sign-in point (password,
 * magic link, OAuth and email links in /auth/callback, the signup code, the
 * Horses operator sign-in) fires this without waiting for it. It names the
 * browser with an HttpOnly device cookie and records it for the VERIFIED
 * caller only; when the browser is new to an account that already has a
 * recorded device, the player is told in the bell, by push and by email
 * (after the response, so sign-in never waits). 'seen' (Settings) records a
 * browser without ever notifying. Durable cap: 30 reports an hour an account.
 * Database: Club Arena 20261211200557.
 */
import { waitUntil } from '@vercel/functions';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyDurableRateLimit } from '../../../src/lib/apiRateLimit';
import { recordSignInDevice } from '../../../src/lib/security/recordSignInDevice.mjs';
import { bearerToken } from '../../../src/lib/security/signInDevice.mjs';

export const SIGN_IN_REPORTS_PER_HOUR = 30;

let _db = null;
function getDb() {
    if (!_db) {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
        const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
        if (!url || !key) return null;
        _db = createClient(url, key);
    }
    return _db;
}

export default async function handler(req, res) {
    res.setHeader('Cache-Control', 'no-store');
    if (req.method !== 'POST') {
        res.setHeader('Allow', 'POST');
        return res.status(405).json({ success: false, error: 'Method not allowed' });
    }
    const db = getDb();
    if (!db) return res.status(503).json({ success: false, error: 'Service unavailable' });

    const { user, error: authErr, status } = await getServerUserWithFallback(req, db);
    if (authErr || !user?.id) return res.status(status === 503 ? 503 : 401).json({ success: false, error: 'Not authenticated' });

    if (!(await applyDurableRateLimit(db, res, {
        key: `sign-in-device:${user.id}`, max: SIGN_IN_REPORTS_PER_HOUR, windowSeconds: 3600,
    }))) return undefined;

    const reason = req.body && typeof req.body === 'object' ? req.body.reason : undefined;
    const result = await recordSignInDevice(db, {
        req, res, userId: user.id, token: bearerToken(req), isSignIn: reason !== 'seen', defer: waitUntil,
    });
    if (!result.ok) return res.status(503).json({ success: false, error: 'Device record unavailable' });
    return res.status(200).json({ success: true, newDevice: result.isNew === true, noticeSent: result.notify === true });
}
