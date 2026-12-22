/**
 * A player's answer to a magazine player story request (/api/news/magazine-story-consent).
 *
 * GET  the signed-in player's own requests, with the exact story each would print.
 * POST { id, decision: 'grant' | 'decline' | 'withdraw' } answers ONE of the
 *      player's own requests.
 *
 * Both run with the PLAYER'S OWN session (anon key + their bearer token), never
 * the service key, so row level security on public.magazine_story_consents is
 * what decides: a player reads only rows where user_id is their own id, may
 * change only the status column, and only to granted, declined or withdrawn.
 * The route checks the same rule first (decidePlayerAnswer) and requires the
 * update to touch exactly one row. Pinned by
 * __tests__/magazine-rooms-players.law.test.mjs.
 */
import { getServerUser } from '../../../src/lib/serverAuth.js';
import { reportApiError } from '../../../src/lib/apiErrorHandler.js';
import { applyRateLimit } from '../../../src/lib/apiRateLimit.js';
import { refuseIfDecoy } from '../../../src/lib/security/decoyCredentials.mjs';
import { decidePlayerAnswer, playerFacingRequest } from '../../../src/lib/magazine/playerStories.mjs';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ROW_FIELDS = 'id, issue_period, story_kind, user_id, status, story_facts, requested_at, answered_at';

function bearer(req) {
    const header = req?.headers?.authorization;
    if (typeof header !== 'string' || !header.startsWith('Bearer ')) return null;
    const token = header.slice(7).trim();
    return token.length >= 20 ? token : null;
}

/** The player's own client: anon key from the environment, their token, RLS applies. */
async function playerClient(req, token) {
    if (typeof req?._playerClientFn === 'function') return req._playerClientFn(token);
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || '';
    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';
    if (!url || !anonKey || !token) return null;
    const { createClient } = await import('../../../src/lib/supabaseServerClient.js');
    return createClient(url, anonKey, {
        auth: { persistSession: false, autoRefreshToken: false },
        global: { headers: { Authorization: `Bearer ${token}` } },
    });
}

async function currentUser(req) {
    if (typeof req?._userFn === 'function') return req._userFn(req);
    return getServerUser(req);
}

const READ_CAP = { max: 60, windowMs: 60_000, scope: 'magazine-story-consent' };
const WRITE_CAP = { max: 20, windowMs: 60_000, scope: 'magazine-story-consent' };

function rateLimited(req, res) {
    if (typeof req?._rateLimitFn === 'function') return !req._rateLimitFn(req, res);
    return !applyRateLimit(req, res, req.method === 'GET' ? READ_CAP : WRITE_CAP);
}

export default async function handler(req, res) {
    if (await refuseIfDecoy(req, res, '/api/news/magazine-story-consent')) return;
    res.setHeader('Cache-Control', 'private, no-store');
    if (!['GET', 'POST'].includes(req.method)) {
        res.setHeader('Allow', 'GET, POST');
        return res.status(405).json({ success: false, error: 'Method Not Allowed.' });
    }
    if (rateLimited(req, res)) return;

    try {
        const user = await currentUser(req);
        const token = bearer(req);
        if (!user?.id || !token) return res.status(401).json({ success: false, error: 'Sign In To Answer.' });
        const db = await playerClient(req, token);
        if (!db) return res.status(503).json({ success: false, error: 'Answers Are Unavailable Right Now.' });

        if (req.method === 'GET') {
            const { data, error } = await db
                .from('magazine_story_consents')
                .select(ROW_FIELDS)
                .eq('user_id', user.id)
                .order('requested_at', { ascending: false })
                .limit(24);
            if (error) throw error;
            const requests = (data || [])
                .filter((r) => String(r.user_id) === String(user.id))
                .map(playerFacingRequest)
                .filter(Boolean);
            return res.status(200).json({ success: true, requests });
        }

        const body = req.body && typeof req.body === 'object' ? req.body : {};
        const id = String(body.id || '').trim();
        if (!UUID_RE.test(id)) return res.status(400).json({ success: false, error: 'Choose A Request To Answer.' });

        const { data: rows, error: readError } = await db
            .from('magazine_story_consents')
            .select(ROW_FIELDS)
            .eq('id', id)
            .eq('user_id', user.id)
            .limit(1);
        if (readError) throw readError;
        const row = Array.isArray(rows) ? rows[0] : null;
        const decision = decidePlayerAnswer({ row, userId: user.id, decision: body.decision });
        if (!decision.ok) {
            const status = decision.reason === 'not_found' || decision.reason === 'not_yours' ? 404 : 400;
            return res.status(status).json({ success: false, error: 'That Answer Could Not Be Saved.', reason: decision.reason });
        }
        if (!decision.changed) {
            return res.status(200).json({ success: true, request: playerFacingRequest(row) });
        }

        const { data: updated, error: updateError } = await db
            .from('magazine_story_consents')
            .update({ status: decision.status })
            .eq('id', id)
            .eq('user_id', user.id)
            .select(ROW_FIELDS)
            .limit(1);
        if (updateError) throw updateError;
        if (!Array.isArray(updated) || updated.length !== 1) {
            return res.status(409).json({ success: false, error: 'That Answer Could Not Be Saved.' });
        }
        return res.status(200).json({ success: true, request: playerFacingRequest(updated[0]) });
    } catch (error) {
        try {
            reportApiError(error, req);
        } catch {
            /* ignore */
        }
        return res.status(500).json({ success: false, error: 'That Answer Could Not Be Saved.' });
    }
}
