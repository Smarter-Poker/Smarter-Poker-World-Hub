/** Authenticated, read-only standings and personal progress. */
import { opponentDisplayName } from '../../../../src/lib/trivia/opponentLabel.mjs';
import { applyRateLimit, LIMITS } from '../../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../../src/lib/apiErrorHandler';
import { getServerUserWithFallback } from '../../../../src/lib/serverAuth';
import { createClient } from '../../../../src/lib/supabaseServerClient';
import { serviceRoleKeyOrNull } from '../../../../src/lib/server/serviceRoleKey.js';

import {
    isTriviaPvpReleased,
    rejectUnavailableTriviaPvp,
} from '../../../../src/lib/trivia/pvpReleaseControl.mjs';
let cachedClient = null;
function serviceClient() {
    const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
    const key = serviceRoleKeyOrNull('api/trivia/pvp/season');
    if (!url || !key) return null;
    if (!cachedClient) cachedClient = createClient(url, key, { auth: { persistSession: false } });
    return cachedClient;
}

export default async function handler(req, res) {
    if (req.method !== 'GET') {
        res.setHeader('Allow', 'GET');
        return res.status(405).json({ success: false, error: 'method_not_allowed' });
    }
    if (!isTriviaPvpReleased(process.env)) {
        return rejectUnavailableTriviaPvp(res);
    }
    if (!applyRateLimit(req, res, { ...LIMITS.read, scope: 'trivia-pvp-season' })) return undefined;


    res.setHeader('Cache-Control', 'private, no-store, max-age=0');

    const sb = serviceClient();
    if (!sb) {
        return res.status(503).json({ success: false, error: 'server_misconfigured' });
    }

    try {
        const { user, error: authError } = await getServerUserWithFallback(req, sb);
        if (authError || !user?.id) {
            return res.status(401).json({ success: false, error: 'authentication_required' });
        }

        const {data, error} = await sb.rpc('trivia_pvp_season_v1', {p_user_id: user.id});
        if (error || !data?.boards || !data?.career) throw error || new Error('season_not_available');
        for (const board of Object.values(data.boards)) {
            for (const key of ['leaders','finals']) {
                board[key] = board[key].filter(row => opponentDisplayName({displayName:row.name}, 'Unavailable') !== 'Unavailable');
            }
        }
        return res.status(200).json({success: true, season: data});
    } catch (err) {
        reportApiError(err, req);
        return res.status(503).json({success:false, error:'season_unavailable'});
    }
}
