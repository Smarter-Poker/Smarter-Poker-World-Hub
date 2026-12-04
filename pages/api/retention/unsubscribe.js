/**
 * One-click unsubscribe for the Weekly Hand Breakdown.
 * GET shows a confirmation page. POST accepts the mailbox one-click form.
 * The token is an HMAC of the user id. A missing email_preferences row means
 * the account was opted in; this upserts weekly_hand_breakdown to false.
 */
import { createClient } from '../../../src/lib/supabaseServerClient';
import {
    createWeeklyHandStore,
    handleUnsubscribe,
} from '../../../src/lib/retention/weeklyHandBreakdown.mjs';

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
    const client = getSupabase();
    return handleUnsubscribe(req, res, {
        store: client ? createWeeklyHandStore(client) : null,
    });
}
