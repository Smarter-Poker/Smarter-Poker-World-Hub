/**
 * Weekly Hand Breakdown sender.
 *
 * Tuesday 10:00 America/Chicago is 16:00 UTC. CHECK 6 caps vercel.json crons
 * and pages/api/cron/, so this route lives here and Open Claw calls it with
 * the CRON_SECRET bearer. A second Open Claw fire at 17:00 UTC finishes
 * anyone the first pass did not reach. weekly_hand_sends plus the Resend
 * idempotency key stop a second copy of the same ISO week.
 *
 * Inert until RESEND_BULK_API_KEY or RESEND_API_KEY is set.
 */
import { createClient } from '../../../src/lib/supabaseServerClient';
import { sendBulkEmail } from '../../../src/lib/dailyDigest/delivery.mjs';
import {
    createWeeklyHandStore,
    handleWeeklyHandCron,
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
    return handleWeeklyHandCron(req, res, {
        store: client ? createWeeklyHandStore(client) : null,
        sendEmail,
    });
}
