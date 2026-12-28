/**
 * Double opt-in for Weekly Games. GET is the link in the confirmation email and
 * shows one Confirm button; only the POST that button sends confirms anything.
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
    if (!applyRateLimit(req, res, LIMITS.write)) return;
    const client = getSupabase();
    return handleWeeklyGamesConfirm(req, res, {
        store: client ? createWeeklyGamesStore(client) : null,
    });
}
