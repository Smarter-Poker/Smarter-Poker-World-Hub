/**
 * Double opt-in confirm for Weekly Games. GET opens the link from the
 * confirmation email and marks the subscription confirmed.
 */
import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import {
    createWeeklyGamesStore,
    handleWeeklyGamesConfirm,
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
    if (!applyRateLimit(req, res, LIMITS.read)) return;
    const client = getSupabase();
    return handleWeeklyGamesConfirm(req, res, {
        store: client ? createWeeklyGamesStore(client) : null,
    });
}
