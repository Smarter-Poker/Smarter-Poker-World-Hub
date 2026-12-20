import { recordJoinInteraction } from '../../../src/lib/notifications/recordJoinInteraction.mjs';
/**
 * DELETE /api/notifications/delete — Delete one or more notifications
 * Body: { ids: string[] } or { id: string }
 */
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { invalidateFeedCache } from './feed';
import { invalidateUnreadCache } from './unread-count';
import { callerSupabase } from '../../../src/lib/server/callerSupabase';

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

export default async function handler(req, res) {
    try {
        if (!applyRateLimit(req, res, LIMITS.write)) return;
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
        const deleteIds = rawIds.filter(v => v && typeof v === 'string' && uuidRe.test(v));

        if (!deleteIds.length) {
            return res.status(400).json({ success: false, error: 'No notification id(s) provided' });
        }

        // Cap batch size to prevent abuse (max 100 per call)
        if (deleteIds.length > 100) {
            return res.status(400).json({ success: false, error: 'Too many IDs (max 100)' });
        }

        // One atomic, caller-scoped operation. Join receipts stay dismissed
        // across updates and retries. Other notifications keep hard deletion.
        const { data: deletedRows, error } = await callerSupabase(req)
            .rpc('dismiss_personal_notifications', { p_ids: deleteIds });

        if (error) {
            console.warn('[Notifications Delete] Error:', error);
            return res.status(500).json({ success: false, error: 'Failed to delete' });
        }

        const deletedCount = deletedRows?.length ?? 0;
        if (deletedCount === 0) {
            return res.status(404).json({
                success: false,
                deleted: 0,
                requested: deleteIds.length,
                error: 'Notification could not be deleted',
            });
        }

        await recordJoinInteraction(supabase, userId, deletedRows, 'dismissed');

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
