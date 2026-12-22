import { getSupabaseAdmin } from '../../../lib/supabaseAdmin';
import { applyRateLimit, verifiedAccountId } from '../../../src/lib/apiRateLimit';
import { SIGNUP_ALIAS_CHECK, countedCaller } from '../../../src/lib/requestPace/pacedRouteBudget.mjs';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import {
    SIGNUP_ALIAS_HINT,
    SIGNUP_ALIAS_PATTERN,
    findAvailableAliasSuggestions,
    signupAliasAvailable,
} from '../../../src/lib/signupAlias.mjs';

export default async function handler(req, res) {
    res.setHeader('Cache-Control', 'private, no-store');
    if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });
    // Signed out, a whole room shares one address (sharedAddressRoom.mjs).
    const caller = countedCaller(req, SIGNUP_ALIAS_CHECK, verifiedAccountId(req));
    if (!applyRateLimit(caller.request, res, caller.limit)) return;
    const alias = req.body?.pokerAlias;
    if (typeof alias !== 'string' || !SIGNUP_ALIAS_PATTERN.test(alias)) return res.status(400).json({ error: SIGNUP_ALIAS_HINT });
    try {
        const db = getSupabaseAdmin();
        let accountId = null;
        if (req.headers.authorization) {
            const { user, error, status } = await getServerUserWithFallback(req, db);
            if (status === 503 || error || !user) return res.status(status === 503 ? 503 : 401).json({ error: 'Your Session Could Not Be Checked.' });
            accountId = user.id;
        }
        const available = await signupAliasAvailable(db, alias, accountId);
        if (available) return res.status(200).json({ available: true });
        const suggestions = await findAvailableAliasSuggestions(db, alias, { max: 3 });
        return res.status(200).json({ available: false, suggestions });
    } catch {
        return res.status(503).json({ error: 'Availability Could Not Be Checked.' });
    }
}
