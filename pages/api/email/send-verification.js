/* POST /api/email/send-verification
   Sends the signed "verify your email" link to the address on the caller's own
   account (Dan, 2026-12-02: phone AND email must be verified to qualify for the
   KingFish signup bonus). Identity comes from the bearer token only. */
import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { botVerdictFor } from '../../../src/lib/security/botGate.mjs';
import { FRONT_DOOR_MESSAGES } from '../../../src/lib/security/frontDoor.mjs';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { sendEmailVerification } from '../../../src/lib/email/sendEmailVerification.mjs';
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';

let _supabase = null;
function getSupabase() {
    if (!_supabase) {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
        _supabase = createClient(url, requireServiceRoleKey('email/send-verification'));
    }
    return _supabase;
}

export default async function handler(req, res) {
    try {
        if (req.method !== 'POST') return res.status(405).json({ success: false, error: 'Method not allowed' });
        if (!applyRateLimit(req, res, LIMITS.write)) return undefined;
        // Vercel BotID (front door, 2026-12-11): a definite bot is refused.
        if ((await botVerdictFor(req)).verdict === 'bot') {
            return res.status(403).json({ success: false, error: FRONT_DOOR_MESSAGES.bot });
        }

        const raw = req.headers.authorization || '';
        const token = raw.startsWith('Bearer ') ? raw.slice(7).trim() : '';
        if (!token) return res.status(401).json({ success: false, error: 'Sign in to verify your email' });

        const supabase = getSupabase();
        const { data, error } = await supabase.auth.getUser(token);
        const user = data?.user;
        if (error || !user?.id) return res.status(401).json({ success: false, error: 'Invalid or expired session' });

        const email = typeof user.email === 'string' ? user.email.trim() : '';
        if (!email) return res.status(400).json({ success: false, error: 'This Account Has No Email Address' });

        const { data: profile, error: readErr } = await supabase
            .from('profiles')
            .select('email_verified')
            .eq('id', user.id)
            .maybeSingle();
        if (readErr) return res.status(503).json({ success: false, error: 'Unable To Check Your Email Right Now. Please Try Again.' });
        if (profile?.email_verified === true) return res.status(200).json({ success: true, alreadyVerified: true });

        const sent = await sendEmailVerification({ userId: user.id, email });
        if (!sent.ok) {
            console.warn('[send-verification] email not sent:', sent.error);
            return res.status(502).json({ success: false, error: 'We Could Not Send The Verification Email. Please Try Again.' });
        }
        return res.status(200).json({ success: true, sent: true });
    } catch (err) {
        if (sendServiceKeyMissing(res, err)) return undefined;
        try { reportApiError(err, req); } catch (_e) { console.warn('[App] Handled exception:', _e?.message || _e); }
        if (!res.headersSent) return res.status(500).json({ success: false, error: 'Internal server error' });
        return undefined;
    }
}
