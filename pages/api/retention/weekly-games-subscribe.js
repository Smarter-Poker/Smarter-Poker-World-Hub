/**
 * Weekly Games opt in. Signed-in players use the session email.
 * Logged-out visitors send an email. A confirmation message is mailed;
 * the weekly digest is sent only after that confirm link is opened.
 */
import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, applyDurableRateLimit, durableCallerKey, LIMITS } from '../../../src/lib/apiRateLimit';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { sendTransactionalEmail } from '../../../src/lib/email/transactionalEmail.mjs';
import { weeklyGamesSignupLimit } from '../../../src/lib/security/crossServerCaps.mjs';
import {
    createWeeklyGamesStore,
    handleWeeklyGamesSubscribe,
} from '../../../src/lib/retention/weeklyGamesDigest.mjs';

let _supabase = null;
function getSupabase() {
    if (_supabase) return _supabase;
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) return null;
    _supabase = createClient(url, key);
    return _supabase;
}

export default async function handler(req, res) {
    if (!applyRateLimit(req, res, LIMITS.write)) return;
    const client = getSupabase();
    if (!client) return res.status(503).json({ ok: false, error: 'supabase_not_configured' });
    const session = await getServerUserWithFallback(req, client);
    const ownerId = session?.user?.id || null;
    const durable = weeklyGamesSignupLimit({
        ownerId,
        callerKey: ownerId ? null : durableCallerKey(req),
    });
    if (!await applyDurableRateLimit(client, res, durable)) return;
    return handleWeeklyGamesSubscribe(req, res, {
        store: createWeeklyGamesStore(client),
        user: session?.user || null,
        sendConfirmEmail: sendTransactionalEmail,
    });
}
