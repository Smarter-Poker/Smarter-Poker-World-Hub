import { sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
/**
 * Player Notes API - CRUD for player-on-player intelligence
 * GET /api/poker/player-notes?targetPlayerId=xxx
 * POST /api/poker/player-notes 
 */

import { getServiceSupabase as getSupabase } from '../../../src/lib/apiSupabase';
import { LIMITS, applyRateLimit, rateLimit } from '../../../src/lib/apiRateLimit';
import { isNotesLimit, NOTES_LIMIT_BODY } from '../../../src/lib/poker/playerNotesLimit.mjs';
import { reportApiError } from '../../../src/lib/apiErrorHandler';


const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DEFAULT_COLOR = '#B0B3B8';
/**
 * The table stores a colour LABEL (player_notes_color_label_check) and this screen
 * speaks hex. The hex went straight into the column, so the database refused every
 * save made here. Yellow notes come from the table and are shown as orange.
 */
const LABEL_BY_HEX = Object.freeze({
    '#B0B3B8': 'none', '#E74C3C': 'red', '#2ECC71': 'green', '#F39C12': 'orange', '#9B59B6': 'purple', '#3498DB': 'blue',
});
const HEX_BY_LABEL = Object.freeze({
    ...Object.fromEntries(Object.entries(LABEL_BY_HEX).map(([hex, label]) => [label, hex])),
    yellow: '#F39C12',
});

/**
 * The real `player_notes` columns are target_user_id / notes / color_label.
 * This route used to read and write target_player_id / note_content / color_tag /
 * target_player_name — none of which exist — so every GET and POST 500'd.
 * Queries now use the real columns; the response keeps the legacy aliases so the
 * existing client (src/components/poker/PlayerNotes.js) keeps working unchanged.
 */
function toClientNote(row) {
    if (!row) return null;
    return {
        ...row,
        target_player_id: row.target_user_id ?? null,
        target_player_name: row.real_name ?? row.nickname ?? null,
        note_content: row.notes ?? '',
        color_tag: HEX_BY_LABEL[row.color_label] || DEFAULT_COLOR,
    };
}

export default async function handler(req, res) {
  // [Phase 6.1.15] Rate limit — prevents enumeration + drain attacks.
  // NOTE: the prior version called a variable `apiRateLimit` that was no
  // longer imported after a rename, and also checked truthiness of the
  // result object (always truthy) — so it returned HTTP 429 on every call,
  // then 500'd after the rename because the symbol became undefined. The
  // canonical applyRateLimit + LIMITS gate replaces it.
  res.setHeader('Cache-Control', 'private, no-store');
  if (['POST','PUT','PATCH','DELETE'].includes(req.method)) {
    if (!applyRateLimit(req, res, LIMITS.write)) return;
  } else {
    if (!applyRateLimit(req, res, LIMITS.read)) return;
  }

    // ── Auth: verify JWT identity ──
    const token = req.headers.authorization?.replace('Bearer ', '');
    if (!token) return res.status(401).json({ error: 'Not authenticated' });
    const { user: authUser, error: authErr } = await getServerUserWithFallback(req, getSupabase());
    const authData = { user: authUser };
    const user = authData?.user;
    
    if (authErr || !user) {
        return res.status(401).json({ error: 'Not authenticated' });
    }

    // No gate here. This route used to refuse everything, reading included,
    // without Bankroll Pro, so a player could not read their own notes. The limit
    // (25 notes free, unlimited for members) is on NEW notes only and the database
    // applies it to every writer, this one and the browser's own (Club Arena
    // migration 20261223151946).

    // ─── GET: Fetch note for a specific player ──────────────────────────────
    if (req.method === 'GET') {
        const safeQ = (v) => v ? (Array.isArray(v) ? String(v[0]) : typeof v === 'object' ? null : String(v)) : v;
        const targetPlayerId = safeQ(req.query.targetPlayerId);
        if (!targetPlayerId) return res.status(400).json({ error: 'targetPlayerId is required' });
        if (!UUID_RE.test(targetPlayerId)) {
            return res.status(400).json({ error: 'targetPlayerId must be a valid UUID' });
        }

        try {
            const { data, error } = await getSupabase()
                .from('player_notes')
                .select('*')
                .eq('user_id', user.id)
                .eq('target_user_id', targetPlayerId)
                .maybeSingle();

            if (error) throw error;
            return res.status(200).json({ note: toClientNote(data) });
        } catch (err) {
            if (sendServiceKeyMissing(res, err)) return;
            console.warn('[PlayerNotes API] GET error:', err);
            return res.status(500).json({ error: 'Failed to fetch player note' });
        }
    }

    // ─── POST: Upsert note ──────────────────────────────────────────────────
    if (req.method === 'POST') {
        const { targetPlayerId, targetPlayerName, noteContent, colorTag } = req.body;

        if (!targetPlayerId) return res.status(400).json({ error: 'targetPlayerId is required' });
        if (!UUID_RE.test(String(targetPlayerId))) {
            return res.status(400).json({ error: 'targetPlayerId must be a valid UUID' });
        }

        try {
            // Delete if content is completely empty
            if (!noteContent || noteContent.trim() === '') {
                const { error: err_player_notes_5rksk } = await getSupabase()
                  .from('player_notes')
                  .delete()
                    .eq('user_id', user.id)
                    .eq('target_user_id', targetPlayerId);
                if (err_player_notes_5rksk) {
                    // Do NOT report deleted:true when the delete actually failed —
                    // the client would clear its UI while the row survived.
                    console.warn('[PlayerNotes API] DELETE failed:', err_player_notes_5rksk.message);
                    return res.status(500).json({ error: 'Failed to delete player note' });
                }

                return res.status(200).json({ success: true, note: null, deleted: true });
            }

            // Upsert. `player_notes` has no documented unique index on
            // (user_id, target_user_id), so an onConflict upsert cannot be relied
            // on — resolve the existing row first, then update or insert.
            const { data: existing, error: lookupErr } = await getSupabase()
                .from('player_notes')
                .select('id, color_label')
                .eq('user_id', user.id)
                .eq('target_user_id', targetPlayerId)
                .maybeSingle();
            if (lookupErr) throw lookupErr;

            const payload = {
                user_id: user.id,
                target_user_id: targetPlayerId,
                notes: noteContent.trim(),
                updated_at: new Date().toISOString()
            };
            // A colour the player did not change is not written, so an edit never recolours a note.
            const shown = HEX_BY_LABEL[existing?.color_label] || DEFAULT_COLOR;
            if (colorTag && String(colorTag).toUpperCase() !== shown) {
                payload.color_label = LABEL_BY_HEX[String(colorTag).toUpperCase()] || 'none';
            }
            // targetPlayerName is a denormalised display label; `real_name` is the
            // column that exists for it. Never blank an existing name.
            if (targetPlayerName) payload.real_name = String(targetPlayerName).slice(0, 200);

            let data, error;
            if (existing?.id) {
                ({ data, error } = await getSupabase()
                    .from('player_notes')
                    .update(payload)
                    .eq('id', existing.id)
                    .eq('user_id', user.id)
                    .select()
                    .maybeSingle());
            } else {
                ({ data, error } = await getSupabase()
                    .from('player_notes')
                    .insert(payload)
                    .select()
                    .maybeSingle());
            }

            if (error) throw error;
            return res.status(200).json({ success: true, note: toClientNote(data) });
        } catch (err) {
            if (sendServiceKeyMissing(res, err)) return;
            if (isNotesLimit(err)) return res.status(403).json(NOTES_LIMIT_BODY);
            try { reportApiError(err, req); } catch (_reportError) { console.warn('[App] Handled exception:', _reportError?.message || _reportError); }
            console.warn('[PlayerNotes API] POST error:', err);
            return res.status(500).json({ error: 'Failed to save player note' });
        }
    }

    return res.status(405).json({ error: 'Method not allowed' });
}
