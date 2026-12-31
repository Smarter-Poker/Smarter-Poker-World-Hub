/**
 * A player's options for Favorite Tournament Reminders (2026-12-31): how long
 * before a starred tournament the reminder arrives, and whether its satellites
 * are included.
 *
 * The two database functions belong to Club Arena and read auth.uid(), so they
 * are called with the PLAYER'S OWN token, never the service key:
 *   fn_my_favorite_reminder_options()
 *   fn_set_my_favorite_reminder_options(p_lead_minutes, p_satellites)
 *
 * Three answers, never two: the options, "not available here yet" (the
 * functions are not installed: the controls are hidden), and an error. A
 * refused save is an error and is never shown as saved (CLAUDE.md 10.87).
 */
export const FAVORITE_REMINDER_LEADS = Object.freeze([3, 10, 30]);
export const FAVORITE_REMINDER_LEAD_LABELS = Object.freeze({
    3: '3 Minutes Before',
    10: '10 Minutes Before',
    30: '30 Minutes Before',
});

/** PostgREST and Postgres both say "there is no such function" in their own way. */
export function isFunctionMissing(error) {
    if (!error) return false;
    const code = String(error.code || '');
    if (code === 'PGRST202' || code === '42883') return true;
    return /could not find the function|function .* does not exist/i.test(String(error.message || ''));
}

/** The database's answer in the page's shape, or null when it is not that answer. */
export function normalizeFavoriteReminderOptions(data) {
    const row = Array.isArray(data) ? data[0] : data;
    if (!row || typeof row !== 'object') return null;
    const leadMinutes = Number(row.lead_minutes);
    if (!FAVORITE_REMINDER_LEADS.includes(leadMinutes) || typeof row.satellites !== 'boolean') return null;
    return {
        leadMinutes,
        satellites: row.satellites,
        skipped: Array.isArray(row.skipped) ? row.skipped.filter((id) => typeof id === 'string') : [],
    };
}

export function bearerToken(req) {
    const header = req?.headers?.authorization;
    if (typeof header !== 'string' || !header.startsWith('Bearer ')) return null;
    return header.slice(7).trim() || null;
}

/**
 * The whole request, with its two outside dependencies passed in:
 *   getUser(req)   -> { user } verified from the JWT (never the body or query)
 *   userDb(token)  -> a Supabase client that carries the player's own token
 */
export async function handleFavoriteReminderOptions(req, res, { getUser, userDb }) {
    res.setHeader('Cache-Control', 'private, no-store');
    if (!['GET', 'PATCH'].includes(req.method)) {
        res.setHeader('Allow', 'GET, PATCH');
        return res.status(405).json({ error: 'Method not allowed' });
    }
    try {
        const token = bearerToken(req);
        const { user } = await getUser(req);
        if (!user?.id || !token) return res.status(401).json({ error: 'Not authenticated' });
        const db = userDb(token);

        if (req.method === 'GET') {
            const { data, error } = await db.rpc('fn_my_favorite_reminder_options');
            if (isFunctionMissing(error)) return res.status(200).json({ available: false });
            if (error?.code === '42501') return res.status(401).json({ error: 'Not authenticated' });
            const options = error ? null : normalizeFavoriteReminderOptions(data);
            if (!options) return res.status(503).json({ error: 'Could not load reminder options' });
            return res.status(200).json({ available: true, options });
        }

        const body = typeof req.body === 'string' ? safeParse(req.body) : (req.body || {});
        const leadMinutes = body.leadMinutes;
        const satellites = body.satellites;
        if (!FAVORITE_REMINDER_LEADS.includes(leadMinutes) || typeof satellites !== 'boolean'
            || Object.keys(body).length !== 2) {
            return res.status(400).json({ error: 'leadMinutes must be 3, 10 or 30 and satellites true or false' });
        }
        const { data, error } = await db.rpc('fn_set_my_favorite_reminder_options', {
            p_lead_minutes: leadMinutes, p_satellites: satellites,
        });
        if (isFunctionMissing(error)) return res.status(503).json({ error: 'Reminder options are not available yet', available: false });
        if (error?.code === '22023') return res.status(400).json({ error: 'That reminder option is not allowed' });
        if (error?.code === '42501') return res.status(401).json({ error: 'Not authenticated' });
        const options = error ? null : normalizeFavoriteReminderOptions(data);
        // Saved means the database answered with exactly what was asked for.
        if (!options || options.leadMinutes !== leadMinutes || options.satellites !== satellites) {
            return res.status(503).json({ error: 'Could not confirm reminder options' });
        }
        return res.status(200).json({ ok: true, available: true, options });
    } catch (err) {
        console.warn('[favorite-reminder-options] failed:', err?.message || err);
        if (!res.headersSent) return res.status(503).json({ error: 'Could not confirm reminder options' });
    }
}

function safeParse(s) {
    try { return JSON.parse(s) || {}; } catch { return {}; }
}
