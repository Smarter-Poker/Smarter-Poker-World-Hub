/**
 * GET   /api/notifications/favorite-reminder-options -> { available, options: { leadMinutes, satellites, skipped } }
 * PATCH /api/notifications/favorite-reminder-options -> { leadMinutes: 3|10|30, satellites: boolean }
 *
 * The player comes from the JWT. The database functions read auth.uid(), so
 * they are called with the player's own token through the anon-key client,
 * never with the service key. Logic: src/lib/notifications/favoriteReminderOptions.mjs.
 */
import { createClient } from '../../../src/lib/supabaseServerClient';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { applyRateLimit } from '../../../src/lib/apiRateLimit';
import { handleFavoriteReminderOptions } from '../../../src/lib/notifications/favoriteReminderOptions.mjs';

let serviceClient = null;
const service = () => (serviceClient ||= createClient());
const userDb = (token) => createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    { auth: { persistSession: false, autoRefreshToken: false }, global: { headers: { Authorization: `Bearer ${token}` } } },
);

export default async function handler(req, res) {
    res.setHeader('Vary', 'Authorization');
    if (!applyRateLimit(req, res, { max: 60, windowMs: 60_000, scope: 'favorite-reminder-options' })) return;
    return handleFavoriteReminderOptions(req, res, {
        getUser: (request) => getServerUserWithFallback(request, service()),
        userDb,
    });
}
