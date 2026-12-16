import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
/**
 * API: Bookmark Solutions — Save/Retrieve/Delete Favorite Spots
 * ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
 * POST /api/training/bookmark-solution
 *   body: { spotId, scenarioHash, action: 'save' | 'delete' }
 *
 * GET /api/training/bookmark-solution
 *   Returns all bookmarks for the authenticated user.
 * ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
 */

import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { sanitizeIdentifier, sanitizeParam, withTiming, withTrainingQueryTimeout } from '../../../src/utils/trainingApiUtils';
import { reportApiError } from '../../../src/lib/apiErrorHandler';

// ●● Lazy Supabase getter (SSG-safe) ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
let _supabase = null;
function getSupabase() {
    if (!_supabase) {
        _supabase = createClient(
            process.env.NEXT_PUBLIC_SUPABASE_URL,
            process.env.SUPABASE_SERVICE_ROLE_KEY
        );
    }
    return _supabase;
}
export default async function handler(req, res) {
    try {
        withTiming(res);
        res.setHeader('Cache-Control', 'private, no-store');
        res.setHeader('Vary', 'Authorization');

        if (!['GET', 'POST', 'DELETE'].includes(req.method)) {
            res.setHeader('Allow', 'GET, POST, DELETE');
            return res.status(405).json({ success: false, error: 'Method not allowed' });
        }

        // Rate limit both read and write operations
        if (!applyRateLimit(req, res, ['POST', 'DELETE'].includes(req.method) ? LIMITS.write : LIMITS.read)) return;

        // Auth check — JWT only (no x-user-id fallback — prevents IDOR)
        const authHeader = req.headers.authorization;
        let userId = null;

        if (authHeader?.startsWith('Bearer ')) {
            const { user: authUser, error: authErr, status: authStatus } = await getServerUserWithFallback(req, getSupabase());
            if (authStatus === 503) {
                return res.status(503).json({
                    success: false,
                    error: 'Authentication service is temporarily unavailable',
                    retryable: true,
                });
            }
            if (!authErr && authUser) userId = authUser.id;
        }

        if (!userId) {
            return res.status(401).json({ success: false, error: 'Authentication required' });
        }

        // ●●● GET: Retrieve user's bookmarks ●●●●●●●●●●●●●●●●●●●●●●●●●●
        if (req.method === 'GET') {
            const { data: bookmarks, error } = await withTrainingQueryTimeout(
                getSupabase()
                    .from('solution_bookmarks')
                    .select('id, spot_id, scenario_hash, notes, created_at')
                    .eq('user_id', userId)
                    .order('created_at', { ascending: false })
                    .limit(200),
                6_500,
                'TRAINING_BOOKMARK_TIMEOUT',
            );

            if (error) {
                console.warn('[BookmarkSolution] Query error:', error.message);
                return res.status(503).json({
                    success: false,
                    error: 'Bookmarks are temporarily unavailable. Please retry.',
                    code: 'TRAINING_BOOKMARK_PERSISTENCE_UNAVAILABLE',
                    retryable: true,
                });
            }

            return res.status(200).json({ success: true, bookmarks: bookmarks || [] });
        }

        // ●●● DELETE: Remove a bookmark directly ●●●●●●●●●●●●●●●●●●●●●
        if (req.method === 'DELETE') {
            const scenarioHash = sanitizeIdentifier(req.body?.scenarioHash || req.query?.scenarioHash, 256);
            if (!scenarioHash) {
                return res.status(400).json({ success: false, error: 'scenarioHash is required' });
            }
            const { data: deleted, error: deleteErr } = await getSupabase()
                .from('solution_bookmarks')
                .delete()
                .eq('user_id', userId)
                .eq('scenario_hash', scenarioHash)
                .select('id');

            if (deleteErr) {
                console.warn('[BookmarkSolution] Delete error:', deleteErr);
                return res.status(503).json({
                    success: false,
                    error: 'Bookmark removal failed. Please retry.',
                    code: 'TRAINING_BOOKMARK_PERSISTENCE_UNAVAILABLE',
                    retryable: true,
                });
            }

            return res.status(200).json({
                success: true,
                action: 'deleted',
                deletedCount: Array.isArray(deleted) ? deleted.length : 0,
            });
        }

        // ●●● POST: Save or delete a bookmark ●●●●●●●●●●●●●●●●●●●●●●●●●
        if (req.method === 'POST') {
            // Body size guard — only accepts spotId, scenarioHash, action, notes
            const bodySize = JSON.stringify(req.body || {}).length;
            if (bodySize > 5120) {
                return res.status(413).json({ success: false, error: 'Request body too large' });
            }

            const action = sanitizeParam(req.body?.action, 16);
            const scenarioHash = sanitizeIdentifier(req.body?.scenarioHash, 256);
            const spotId = req.body?.spotId == null ? null : sanitizeIdentifier(req.body.spotId, 180);
            const hasNotesField = Object.prototype.hasOwnProperty.call(req.body || {}, 'notes');
            const notes = !hasNotesField
                ? undefined
                : req.body.notes == null
                    ? null
                    : String(req.body.notes).replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '').trim().slice(0, 2000);

            if (!action || !scenarioHash) {
                return res.status(400).json({ success: false, error: 'action and scenarioHash are required' });
            }

            if (action === 'save') {
                // Upsert — don't create duplicates
                const { data: existing, error: existingError } = await getSupabase()
                    .from('solution_bookmarks')
                    .select('id')
                    .eq('user_id', userId)
                    .eq('scenario_hash', scenarioHash)
                    .limit(1)
                    .maybeSingle();

                if (existingError) {
                    console.warn('[BookmarkSolution] Existing bookmark lookup failed:', existingError.message);
                    return res.status(503).json({
                        success: false,
                        error: 'Bookmark could not be verified. Please retry.',
                        code: 'TRAINING_BOOKMARK_PERSISTENCE_UNAVAILABLE',
                        retryable: true,
                    });
                }

                if (existing) {
                    // Only update notes when the caller explicitly passed a `notes` field
                    if (hasNotesField && notes !== undefined) {
                        const { data: updated, error: updateError } = await getSupabase()
                          .from('solution_bookmarks')
                          .update({ notes })
                          .eq('user_id', userId)
                          .eq('id', existing.id)
                          .select('id')
                          .maybeSingle();
                        if (updateError || !updated?.id) {
                            console.warn('[BookmarkSolution] Bookmark update failed:', updateError?.message || 'updated row missing');
                            return res.status(503).json({
                                success: false,
                                error: 'Bookmark update failed. Please retry.',
                                code: 'TRAINING_BOOKMARK_PERSISTENCE_UNAVAILABLE',
                                retryable: true,
                            });
                        }
                    }
                    return res.status(200).json({ success: true, action: 'updated', bookmarkId: existing.id });
                }

                const { data: newBookmark, error: insertErr } = await getSupabase()
                    .from('solution_bookmarks')
                    .upsert({
                        user_id: userId,
                        spot_id: spotId || null,
                        scenario_hash: scenarioHash,
                        notes: notes ?? null,
                    }, { onConflict: 'user_id,scenario_hash' })
                    .select('id')
                    .maybeSingle();

                if (insertErr || !newBookmark?.id) {
                    console.warn('[BookmarkSolution] Insert error:', insertErr);
                    return res.status(503).json({
                        success: false,
                        error: 'Bookmark save failed. Please retry.',
                        code: 'TRAINING_BOOKMARK_PERSISTENCE_UNAVAILABLE',
                        retryable: true,
                    });
                }

                return res.status(200).json({ success: true, action: 'saved', bookmarkId: newBookmark?.id });
            }

            if (action === 'delete') {
                const { data: deleted, error: deleteErr } = await getSupabase()
                    .from('solution_bookmarks')
                    .delete()
                    .eq('user_id', userId)
                    .eq('scenario_hash', scenarioHash)
                    .select('id');

                if (deleteErr) {
                    console.warn('[BookmarkSolution] Delete error:', deleteErr);
                    return res.status(503).json({
                        success: false,
                        error: 'Bookmark removal failed. Please retry.',
                        code: 'TRAINING_BOOKMARK_PERSISTENCE_UNAVAILABLE',
                        retryable: true,
                    });
                }

                return res.status(200).json({
                    success: true,
                    action: 'deleted',
                    deletedCount: Array.isArray(deleted) ? deleted.length : 0,
                });
            }

            return res.status(400).json({ success: false, error: 'Invalid action' });
        }

        res.setHeader('Allow', 'GET, POST, DELETE');
        return res.status(405).json({ success: false, error: 'Method not allowed' });

    } catch (err) {
        if (err?.code === 'TRAINING_BOOKMARK_TIMEOUT') {
            return res.status(503).json({
                success: false,
                code: 'TRAINING_BOOKMARK_TIMEOUT',
                error: 'Bookmarks lookup timed out. Please retry shortly.',
                retryable: true,
            });
        }
        try { reportApiError(err, req); } catch (_reportError) { console.warn('[App] Handled exception:', _reportError?.message || _reportError); }
        console.warn('[BookmarkSolution] Error:', err);
        if (!res.headersSent) return res.status(500).json({ success: false, error: 'Internal server error' });
    }
}
