import { recordJoinInteraction } from '../../../src/lib/notifications/recordJoinInteraction.mjs';
/**
 * DELETE /api/notifications/delete — Delete one or more notifications
 * Body: { ids: string[] } or { id: string }, any number of ids, or
 *       { all: true, through: <created_at of the newest row on screen> }
 *       to clear everything the Notifications list shows up to that moment.
 *
 * NO CAP ON DELETING YOUR OWN NOTIFICATIONS (Dan, 2026-12-24): "don't put
 * restrictions on how many notifications a user can delete". A signed-in
 * player is never refused here; 30 a minute refused a new player who was
 * clearing her list one row at a time.
 */
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { invalidateFeedCache } from './feed';
import { invalidateUnreadCache } from './unread-count';
import { callerSupabase } from '../../../src/lib/server/callerSupabase';
import { FEED_VISIBLE_TYPE_OR_FILTER } from '../../../src/lib/notificationVisibility.mjs';
import { withTurnedOffFilters } from '../../../src/lib/notifications/turnedOff.mjs';

// NOTE: Removed edge runtime — this handler uses Node.js Pages Router API (req.query/res.status/etc)
// and cannot run on Vercel Edge Runtime. Keep as Node.js runtime.

let _supabase = null;
function getSupabase() {
    if (!_supabase) {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
        const key = requireServiceRoleKey('notifications/delete');
        _supabase = createClient(url, key);
    }
    return _supabase;
}

// dismiss_personal_notifications takes at most 100 ids a call.
const DISMISS_BATCH = 100;
const CLEAR_PAGE = 1000;
// Answer well inside the function's time limit; the page asks again until done.
const CLEAR_BUDGET_MS = 20_000;
const STAMP_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/;

/** Dismiss any number of the caller's own rows. Returns the rows confirmed gone. */
async function dismissAll(caller, supabase, userId, ids) {
    const confirmed = [];
    for (let i = 0; i < ids.length; i += DISMISS_BATCH) {
        const { data, error } = await caller
            .rpc('dismiss_personal_notifications', { p_ids: ids.slice(i, i + DISMISS_BATCH) });
        if (error) {
            // Rows already confirmed stay reported; only a first refusal is a failure.
            if (!confirmed.length) throw error;
            console.warn('[Notifications Delete] Partial:', error.message);
            break;
        }
        const rows = data || [];
        confirmed.push(...rows);
        if (rows.length) await recordJoinInteraction(supabase, userId, rows, 'dismissed');
    }
    return confirmed;
}

/**
 * Clear every row the Notifications list shows, including pages the player has
 * not scrolled to. Rows that arrive after `through` are kept: nobody has seen
 * them. Chat rows and routed operational alerts are not in the list and are
 * not touched. Types that are switched off are cleared too, so they do not
 * come back if the player switches them on again.
 */
async function clearList(caller, supabase, userId, through) {
    const deadline = Date.now() + CLEAR_BUDGET_MS;
    let deleted = 0;
    for (;;) {
        const { data, error } = await withTurnedOffFilters(caller
            .from('personal_notifications')
            .select('id')
            .eq('user_id', userId)
            .lte('created_at', through), FEED_VISIBLE_TYPE_OR_FILTER, new Set())
            .order('created_at', { ascending: false })
            .order('id', { ascending: false })
            .limit(CLEAR_PAGE);
        if (error) throw error;
        const ids = (data || []).map(row => row.id);
        if (!ids.length) return { deleted, done: true };
        const confirmed = await dismissAll(caller, supabase, userId, ids);
        deleted += confirmed.length;
        // Rows are left and none of them would go: say so, never loop.
        if (!confirmed.length) throw new Error('Clear All made no progress');
        if (Date.now() > deadline) return { deleted, done: false };
    }
}

export default async function handler(req, res) {
    try {
        if (!applyRateLimit(req, res, { ...LIMITS.write, signedInUncapped: true })) return;
        if (req.method !== 'POST' && req.method !== 'DELETE') {
            return res.status(405).json({ error: 'Method not allowed' });
        }
        res.setHeader('Cache-Control', 'private, no-store');

        const supabase = getSupabase();
        const { user: serverUser } = await getServerUserWithFallback(req, supabase);
        if (!serverUser) {
            return res.status(401).json({ success: false, error: 'Auth required' });
        }
        const userId = serverUser.id;

        // Support both single id and array of ids
        const { id, ids } = req.body || {};
        // [Audit#8] filter falsy/empty values and guard non-array `ids` so bad input returns 400 not 500
        const rawIds = Array.isArray(ids) ? ids : (id ? [id] : []);
        // AUDIT-FIX: add UUID regex validation (mark-read.js standard). Non-UUID strings
        // silently returned { deleted: 0, success: true } masking the error to the client.
        const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
        if (req.body?.action !== undefined) {
            const { action, revision } = req.body;
            if (req.method !== 'POST' || action !== 'restore' || ids !== undefined ||
                typeof id !== 'string' || !uuidRe.test(id) || typeof revision !== 'string' ||
                (revision && !uuidRe.test(revision))) {
                return res.status(400).json({ success: false, error: 'Invalid Restore Request' });
            }
            const { data, error } = await callerSupabase(req)
                .rpc('restore_dismissed_join', { p_id: id, p_revision: revision });
            if (error) throw error;
            if (data?.length !== 1) {
                return res.status(409).json({ success: false, error: 'Dismissal Has Changed' });
            }
            invalidateFeedCache(userId);
            invalidateUnreadCache(userId);
            return res.status(200).json({ success: true, restored: 1 });
        }
        if (req.body?.all !== undefined) {
            const { all, through } = req.body;
            if (all !== true || id !== undefined || ids !== undefined ||
                typeof through !== 'string' || !STAMP_RE.test(through) || !Number.isFinite(Date.parse(through))) {
                return res.status(400).json({ success: false, error: 'Invalid Clear All Request' });
            }
            const { deleted, done } = await clearList(callerSupabase(req), supabase, userId, through);
            invalidateFeedCache(userId);
            invalidateUnreadCache(userId);
            return res.status(200).json({ success: true, deleted, done });
        }
        const deleteIds = [...new Set(rawIds.filter(v => v && typeof v === 'string' && uuidRe.test(v)))];

        if (!deleteIds.length) {
            return res.status(400).json({ success: false, error: 'No notification id(s) provided' });
        }

        // Caller-scoped. Join receipts stay dismissed across updates and
        // retries. Other notifications keep hard deletion.
        const deletedCount = (await dismissAll(callerSupabase(req), supabase, userId, deleteIds)).length;
        if (deletedCount === 0) {
            return res.status(404).json({
                success: false,
                deleted: 0,
                requested: deleteIds.length,
                error: 'Notification could not be deleted',
            });
        }

        // Invalidate server-side feed cache so next fetch doesn't return deleted items
        invalidateFeedCache(userId);
        invalidateUnreadCache(userId);

        return res.status(200).json({
            success: true,
            deleted: deletedCount,
            requested: deleteIds.length,
        });

    } catch (err) {
        if (sendServiceKeyMissing(res, err)) return;
        try { reportApiError(err, req); } catch (_reportError) { console.warn('[App] Handled exception:', _reportError?.message || _reportError); }
        console.warn('[API Error]', err);
        if (!res.headersSent) return res.status(500).json({ success: false, error: 'Internal server error' });
    }
}
