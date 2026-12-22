/**
 * GET /api/notifications/unread-count
 *
 * Returns the authenticated user's unread notification count.
 * Used by the header bell badge. Cheap query — count only, no joins.
 */
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { FEED_VISIBLE_TYPE_OR_FILTER } from '../../../src/lib/notificationVisibility.mjs';
import { loadTurnedOffKeys, withTurnedOffFilters } from '../../../src/lib/notifications/turnedOff.mjs';
import { callerSupabase } from '../../../src/lib/server/callerSupabase';

let _supabase = null;
function getSupabase() {
    if (!_supabase) {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
        const key = requireServiceRoleKey('notifications/unread-count');
        _supabase = createClient(url, key);
    }
    return _supabase;
}

// Retained as a no-op export for existing callers; serverless lambdas do not
// share process memory, so caching counts per-lambda served stale badges for 30s.
export function invalidateUnreadCache() {
    // no-op: unread count is always read fresh with private, no-store
}

export default async function handler(req, res) {
    try {
        if (req.method !== 'GET') return res.status(405).json({ error: 'GET only' });
        if (!applyRateLimit(req, res, LIMITS.read)) return;
        res.setHeader('Cache-Control', 'private, no-store');

        const { user } = await getServerUserWithFallback(req, getSupabase());
        if (!user) return res.status(401).json({ error: 'Auth required' });

        const uid = user.id;
        const sb = getSupabase();
        const callerSb = callerSupabase(req);
        // A type the player turned off is never counted: neither a row the
        // database stored turned off nor an older row of that type.
        const turnedOffPromise = loadTurnedOffKeys(sb, uid);

        const [turnedOffKeys, socialResult, followResult] = await Promise.all([
            turnedOffPromise,
            (async () => {
                const keys = await turnedOffPromise;
                return withTurnedOffFilters(callerSb
                    .from('personal_notifications')
                    .select('*', { count: 'exact', head: true })
                    .eq('user_id', uid), FEED_VISIBLE_TYPE_OR_FILTER, keys)
                    .not('read', 'is', true)
                    .not('is_read', 'is', true);
            })(),
            sb
                .from('page_followers')
                .select('page_type, page_id')
                .eq('user_id', uid)
                .limit(100),
        ]);

        if (socialResult.error) {
            console.warn('[unread-count] DB error:', socialResult.error.message);
            return res.status(500).json({ error: 'Failed to fetch count' });
        }
        if (followResult.error) {
            console.warn('[unread-count] page_followers error:', followResult.error.message);
            return res.status(500).json({ error: 'Failed to fetch count' });
        }

        // Include unread followed-page notifications using the exact same bounded
        // keyset algorithm as get-header-stats.js so every badge endpoint agrees.
        const follows = [...new Map((followResult.data || []).filter(f =>
            /^[A-Za-z0-9_]{1,32}$/.test(String(f.page_type || '')) &&
            /^[A-Za-z0-9_-]{1,64}$/.test(String(f.page_id || ''))
        ).map(f => [`${f.page_type}:${f.page_id}`, f])).values()];

        let pokerUnread = 0;
        if (follows.length > 0) {
            const chunkSize = 20;
            const chunks = [];
            for (let i = 0; i < follows.length; i += chunkSize) {
                chunks.push(follows.slice(i, i + chunkSize));
            }
            const chunkCounts = await Promise.all(chunks.map(async (chunk) => {
                const orConditions = chunk
                    .map((f) => `and(page_type.eq.${f.page_type},page_id.eq.${f.page_id})`)
                    .join(',');
                const pageSize = 100;
                let afterId = null;
                let unread = 0;
                for (;;) {
                    let query = sb
                        .from('page_notifications')
                        .select('id')
                        .or(orConditions)
                        .order('id', { ascending: true })
                        .limit(pageSize);
                    if (afterId) query = query.gt('id', afterId);
                    const { data: rows, error: pageError } = await query;
                    if (pageError) throw pageError;
                    const ids = (rows || []).map((row) => row.id);
                    if (!ids.length) break;
                    const { data: reads, error: readError } = await sb
                        .from('notification_reads')
                        .select('notification_id')
                        .eq('user_id', uid)
                        // in-list: bounded by pageSize (100)
                        .in('notification_id', ids)
                        .limit(ids.length);
                    if (readError) throw readError;
                    const readSet = new Set((reads || []).map((row) => row.notification_id));
                    unread += ids.filter((id) => !readSet.has(id)).length;
                    if (ids.length < pageSize) break;
                    const nextId = ids.at(-1);
                    if (afterId && nextId <= afterId) throw new Error('Notification Cursor Did Not Advance');
                    afterId = nextId;
                }
                return unread;
            }));
            pokerUnread = chunkCounts.reduce((total, n) => total + n, 0);
        }

        return res.status(200).json({ count: (socialResult.count || 0) + pokerUnread, cached: false });
    } catch (err) {
        if (sendServiceKeyMissing(res, err)) return;
        console.warn('[unread-count] Error:', err.message);
        if (!res.headersSent) return res.status(500).json({ error: 'Internal server error' });
    }
}
