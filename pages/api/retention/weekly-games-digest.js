/**
 * Weekly Games digest sender.
 *
 * Wednesday 15:10 UTC is a weekday morning that avoids the :50 to :03 UTC
 * break window. CHECK 6 caps vercel.json crons and pages/api/cron/, so this
 * route lives here and Open Claw calls it with the CRON_SECRET bearer.
 * A second fire at 16:10 UTC finishes anyone the first pass did not reach.
 * weekly_games_sends plus the Resend idempotency key stop a second copy of
 * the same ISO week. Only confirmed subscriptions are mailed.
 *
 * OFF until the switch in src/lib/retention/weeklyGamesSwitch.mjs is set: the
 * scheduled call answers 200 with reason "switched_off" and sends nothing.
 */
import { createClient } from '../../../src/lib/supabaseServerClient';
import { sendBulkEmail } from '../../../src/lib/dailyDigest/delivery.mjs';
import {
    createWeeklyGamesStore,
    handleWeeklyGamesCron,
} from '../../../src/lib/retention/weeklyGamesDigest.mjs';

export const config = { maxDuration: 300 };

let _supabase = null;
function getSupabase() {
    if (_supabase) return _supabase;
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) return null;
    _supabase = createClient(url, key);
    return _supabase;
}

function sendEmail(message) {
    return sendBulkEmail({
        to: [message.to],
        subject: message.subject,
        html: message.html,
        text: message.text,
        headers: message.headers,
        idempotencyKey: message.idempotencyKey,
    });
}

export default async function handler(req, res) {
    const client = getSupabase();
    return handleWeeklyGamesCron(req, res, {
        store: client ? createWeeklyGamesStore(client) : null,
        sendEmail,
    });
}
