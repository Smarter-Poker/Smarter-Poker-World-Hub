/**
 * Unsubscribe for Weekly Games. GET shows one Unsubscribe button; POST, from that
 * button or from the mailbox's own one-click control, unsubscribes.
 */
import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import {
    createWeeklyGamesStore,
    handleWeeklyGamesUnsubscribe,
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
    return handleWeeklyGamesUnsubscribe(req, res, {
        store: client ? createWeeklyGamesStore(client) : null,
    });
}
