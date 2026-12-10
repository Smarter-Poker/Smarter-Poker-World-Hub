/**
 * POST /api/auth/password-changed-notice
 * Auth: Bearer token (the caller's own session)
 *
 * [2026-12-08, review finding F2.13] Tells the account's own address that its
 * password just changed. /auth/reset-password calls it once the new password
 * is saved (the emailed recovery link is the proof for the change itself;
 * this is the notice). The address comes from the Auth record, never from the
 * request, and the durable limiter caps it at 3 an hour per account, so the
 * route cannot be used to mail anyone else or to flood the account's own inbox.
 *
 * [2026-12-10, finding F2.12] It also raises the account's second-factor
 * proof epoch, so every mfa_session / mfa_trusted_device cookie minted before
 * the password change stops satisfying any gate, on every browser. This runs
 * before the notice limiter: the limiter caps mail, not the revocation.
 * Raising one's own epoch only costs the caller a fresh text code.
 *
 * What this route cannot do: a session that calls Supabase Auth directly to
 * set a password never reaches it. The project-level controls for that are
 * Supabase Auth's "Secure password change" and "Password changed" email
 * notification settings (project configuration, not in this repository).
 */
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyDurableRateLimit } from '../../../src/lib/apiRateLimit';
import { raiseMfaProofEpoch } from '../../../src/lib/mfaProofEpoch';
import { sendTransactionalEmail, isDeliverableAddress } from '../../../src/lib/email/transactionalEmail.mjs';

export const NOTICES_PER_HOUR = 3;

let _supabase = null;
function getSupabase() {
    if (!_supabase) {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
        const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
        if (!url || !key) return null;
        _supabase = createClient(url, key);
    }
    return _supabase;
}

export default async function handler(req, res) {
    res.setHeader('Cache-Control', 'no-store');
    if (req.method !== 'POST') {
        res.setHeader('Allow', 'POST');
        return res.status(405).json({ success: false, error: 'Method not allowed' });
    }
    const supabase = getSupabase();
    if (!supabase) return res.status(503).json({ success: false, error: 'Notice service unavailable' });

    const { user, error: authErr } = await getServerUserWithFallback(req, supabase);
    if (authErr || !user?.id) return res.status(401).json({ success: false, error: 'Not authenticated' });

    const raised = await raiseMfaProofEpoch(supabase, user.id);
    if (!raised.ok) console.error('[password-changed-notice] second-factor proof epoch not raised:', raised.error?.message || raised.error);
    const proofsRevoked = raised.ok === true;

    if (!(await applyDurableRateLimit(supabase, res, {
        key: `notice:password-changed:${user.id}`, max: NOTICES_PER_HOUR, windowSeconds: 3600,
    }))) return undefined;

    let email = '';
    try {
        const { data, error } = await supabase.auth.admin.getUserById(user.id);
        if (error || !data?.user) return res.status(503).json({ success: false, error: 'Account record unavailable' });
        email = data.user.email || '';
    } catch (_error) {
        return res.status(503).json({ success: false, error: 'Account record unavailable' });
    }
    if (!isDeliverableAddress(email)) return res.status(200).json({ success: true, sent: false, proofsRevoked });

    const line = 'The password on your Smarter.Poker account was just changed. If this was not you, reset your password now from the sign-in page and contact support@smarter.poker.';
    try {
        const sent = await sendTransactionalEmail({
            to: email,
            subject: 'Your Smarter.Poker Password Was Changed',
            text: line,
            html: `<p style="font-family:Arial,sans-serif;font-size:15px;line-height:1.5;">${line}</p>`,
            idempotencyKey: `password-changed:${String(user.id).toLowerCase()}:${Math.floor(Date.now() / 60000)}`,
        });
        return res.status(200).json({ success: true, sent: sent?.ok === true, proofsRevoked });
    } catch (err) {
        console.warn('[password-changed-notice] send failed:', err?.message || err);
        return res.status(200).json({ success: true, sent: false, proofsRevoked });
    }
}
