/**
 * /api/poker/venue-notes  (Player Notes on a venue page)
 *
 *   GET    ?venue_id=N   recent notes, newest first (last 30 days, at most 12)
 *   POST   { venue_id, body }   signed-in players only
 *   DELETE ?id=UUID      the author removes their own note
 *
 * PRIVACY: the check-in rule (checkinLeaderboard.mjs, whos-here). No user id
 * ever leaves this route. Authors are named only for the signed-in caller
 * and their accepted friends; everyone else is "Player". Answers depend on
 * who is asking, so nothing here is cached in a shared cache.
 *
 * MODERATION: signed-in only; accounts restricted from reviews
 * (profiles.can_review = false) cannot post; links, e-mails and phone
 * numbers are refused (venuePlayerNotes.mjs); checkProfanity blocks slurs and
 * threats; at most 3 notes per account per hour (durable limiter). Staff hide
 * a note by setting status 'hidden_by_staff'.
 */
import { sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { getServiceSupabase } from '../../../src/lib/apiSupabase';
import { applyRateLimit, applyDurableRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { checkProfanity } from '../../../src/lib/profanityFilter';
import {
    NOTE_LIST_MAX,
    NOTE_WINDOW_DAYS,
    publicVenueNotes,
    validateVenueNote,
} from '../../../src/lib/poker-near-me/venuePlayerNotes.mjs';

export const NOTES_PER_HOUR = 3;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function venueIdFrom(value) {
    const raw = Array.isArray(value) ? value[0] : value;
    const id = Number.parseInt(String(raw ?? ''), 10);
    return Number.isSafeInteger(id) && id > 0 && String(id) === String(raw ?? '').trim() ? id : null;
}

async function callerId(req, db) {
    if (!req.headers.authorization?.startsWith('Bearer ')) return null;
    const { user } = await getServerUserWithFallback(req, db);
    return user?.id || null;
}

async function readNotes(req, res, db) {
    const venueId = venueIdFrom(req.query.venue_id);
    if (!venueId) return res.status(400).json({ success: false, error: 'venue_id is required' });
    const since = new Date(Date.now() - NOTE_WINDOW_DAYS * 86400000).toISOString();
    const { data: rows, error } = await db
        .from('pnm_venue_player_notes')
        .select('id, user_id, body, created_at')
        .eq('venue_id', venueId)
        .eq('status', 'visible')
        .gte('created_at', since)
        .order('created_at', { ascending: false })
        .limit(NOTE_LIST_MAX);
    if (error) throw error;

    const viewerId = await callerId(req, db);
    const visibleIds = new Set();
    if (viewerId) {
        visibleIds.add(viewerId);
        const authors = [...new Set((rows || []).map((r) => r.user_id).filter((id) => id && id !== viewerId))];
        if (authors.length) {
            const { data: friendships, error: friendError } = await db
                .from('friendships')
                .select('user_id, friend_id')
                .eq('status', 'accepted')
                .or(`user_id.eq.${viewerId},friend_id.eq.${viewerId}`);
            if (friendError) console.warn('[venue-notes] friend lookup failed:', friendError.message);
            for (const f of friendships || []) visibleIds.add(f.user_id === viewerId ? f.friend_id : f.user_id);
        }
    }
    const namedIds = [...new Set((rows || []).map((r) => r.user_id).filter((id) => visibleIds.has(id)))];
    const profiles = {};
    if (namedIds.length) {
        // in-list: bounded by NOTE_LIST_MAX (12) authors on one page of notes
        const { data: found } = await db.from('profiles').select('id, username, display_name').in('id', namedIds);
        for (const p of found || []) profiles[p.id] = p;
    }
    return res.status(200).json({
        success: true,
        notes: publicVenueNotes(rows || [], { visibleIds, viewerId, profiles }),
        signed_in: Boolean(viewerId),
        window_days: NOTE_WINDOW_DAYS,
    });
}

async function writeNote(req, res, db) {
    const userId = await callerId(req, db);
    if (!userId) return res.status(401).json({ success: false, error: 'Sign In To Add A Note' });
    const venueId = venueIdFrom(req.body?.venue_id);
    if (!venueId) return res.status(400).json({ success: false, error: 'Unknown Venue' });
    const checked = validateVenueNote(req.body?.body);
    if (!checked.ok) return res.status(400).json({ success: false, error: checked.error });
    if (checkProfanity(checked.value).blocked) {
        return res.status(400).json({ success: false, error: 'That Note Breaks The Community Guidelines' });
    }
    const { data: profile } = await db.from('profiles').select('can_review').eq('id', userId).maybeSingle();
    if (profile && profile.can_review === false) {
        return res.status(403).json({ success: false, error: 'Your Account Cannot Post Notes Right Now' });
    }
    if (!await applyDurableRateLimit(db, res, { key: `pnm-venue-note:user:${userId}`, max: NOTES_PER_HOUR, windowSeconds: 3600 })) return;
    const { data: venue, error: venueError } = await db.from('poker_venues').select('id').eq('id', venueId).maybeSingle();
    if (venueError) throw venueError;
    if (!venue) return res.status(404).json({ success: false, error: 'Unknown Venue' });
    const { error } = await db.from('pnm_venue_player_notes').insert({ venue_id: venueId, user_id: userId, body: checked.value });
    if (error) throw error;
    return res.status(201).json({ success: true });
}

async function removeNote(req, res, db) {
    const userId = await callerId(req, db);
    if (!userId) return res.status(401).json({ success: false, error: 'Sign In To Remove A Note' });
    const id = Array.isArray(req.query.id) ? req.query.id[0] : req.query.id;
    if (!UUID_RE.test(String(id || ''))) return res.status(400).json({ success: false, error: 'Unknown Note' });
    const { data, error } = await db
        .from('pnm_venue_player_notes')
        .update({ status: 'removed_by_author', removed_at: new Date().toISOString() })
        .eq('id', id)
        .eq('user_id', userId)
        .eq('status', 'visible')
        .select('id');
    if (error) throw error;
    if (!data || data.length === 0) return res.status(404).json({ success: false, error: 'Unknown Note' });
    return res.status(200).json({ success: true });
}

export default async function handler(req, res) {
    res.setHeader('Cache-Control', 'private, no-store');
    try {
        const db = getServiceSupabase();
        if (req.method === 'GET') {
            if (!applyRateLimit(req, res, LIMITS.read)) return;
            return await readNotes(req, res, db);
        }
        if (req.method === 'POST') {
            if (!applyRateLimit(req, res, { max: 5, windowMs: 60_000, scope: 'pnm-venue-note' })) return;
            return await writeNote(req, res, db);
        }
        if (req.method === 'DELETE') {
            if (!applyRateLimit(req, res, LIMITS.write)) return;
            return await removeNote(req, res, db);
        }
        res.setHeader('Allow', 'GET, POST, DELETE');
        return res.status(405).json({ success: false, error: 'Method Not Allowed' });
    } catch (err) {
        if (sendServiceKeyMissing(res, err)) return;
        try { reportApiError(err, req); } catch (_e) { console.warn('[venue-notes] report failed:', _e?.message || _e); }
        console.warn('[venue-notes] failed:', err?.message || err);
        return res.status(500).json({ success: false, error: 'Notes Are Unavailable Right Now' });
    }
}
