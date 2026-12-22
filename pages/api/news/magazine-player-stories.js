/**
 * Permission-based player stories: the admin side (/api/news/magazine-player-stories).
 *
 * Dan approved (2026-12-22) a monthly Club Champion story and a Hand Of The
 * Month player story, on the condition that each prints only with that
 * player's permission.
 *
 * GET  ?period=YYYY-MM (admin session, CRON_SECRET or the operator key): the
 *      drafted request for each candidate (the notification words, the story
 *      the player would be asked about, the player's screen name and account id)
 *      plus any answer already on record. Reads only. Writes nothing, notifies
 *      nobody.
 *
 * POST (a signed-in platform admin ONLY, one player per request): creates the
 *      request row and sends the in-app notification for ONE candidate, and
 *      only when the body carries the admin's confirmation for that period,
 *      story kind, player and exact facts ({ kind, userId, token,
 *      confirmedByAdmin: true }). There is no bulk path and no cron path.
 *      A row that already exists is never re-requested or re-notified.
 *
 * Simulated players never appear: the pickers skip accounts that cannot give
 * permission, and nothing here says that any account was skipped.
 */
import { reportApiError } from '../../../src/lib/apiErrorHandler.js';
import { applyRateLimit } from '../../../src/lib/apiRateLimit.js';
import { refuseIfDecoy } from '../../../src/lib/security/decoyCredentials.mjs';
import { currentIssuePeriod, isValidIssuePeriod } from '../../../src/lib/magazine/magazineSchema.mjs';
import { loadPlayerStoryDrafts, readConsentStatuses } from '../../../src/lib/magazine/playerStoryServer.mjs';
import { verifyPlayerStoryRequestConfirmation } from '../../../src/lib/magazine/playerStories.mjs';
import { authorizeRoomAdmin } from './magazine-rooms.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

let _supabase = null;
async function getSupabase(req) {
    if (req?._supabase) return req._supabase;
    if (!_supabase) {
        const { createClient } = await import('../../../src/lib/supabaseServerClient.js');
        _supabase = createClient();
    }
    return _supabase;
}

async function notify(sb, req, args) {
    if (typeof req?._notifyFn === 'function') return req._notifyFn(sb, args);
    const { notifyUser } = await import('../../../src/lib/club-arena/notify.js');
    return notifyUser(sb, args);
}

const READ_CAP = { max: 20, windowMs: 60_000, scope: 'magazine-player-stories' };
const WRITE_CAP = { max: 10, windowMs: 60_000, scope: 'magazine-player-stories' };

function rateLimited(req, res) {
    if (typeof req?._rateLimitFn === 'function') return !req._rateLimitFn(req, res);
    return !applyRateLimit(req, res, req.method === 'GET' ? READ_CAP : WRITE_CAP);
}

export default async function handler(req, res) {
    if (await refuseIfDecoy(req, res, '/api/news/magazine-player-stories')) return;
    res.setHeader('Cache-Control', 'private, no-store');
    if (!['GET', 'POST'].includes(req.method)) {
        res.setHeader('Allow', 'GET, POST');
        return res.status(405).json({ success: false, error: 'Method Not Allowed.' });
    }
    if (rateLimited(req, res)) return;

    const sb = await getSupabase(req);
    try {
        const auth = await authorizeRoomAdmin(req, sb);
        if (!auth) return res.status(401).json({ success: false, error: 'Administrator Access Required.' });

        const body = req.method === 'POST' && req.body && typeof req.body === 'object' ? req.body : {};
        const rawPeriod = String((req.method === 'GET' ? req.query?.period : body.period) || '').trim();
        const period = isValidIssuePeriod(rawPeriod) ? rawPeriod : currentIssuePeriod();
        const rawClub = String((req.method === 'GET' ? req.query?.clubId : body.clubId) || '').trim();
        const clubId = UUID_RE.test(rawClub) ? rawClub : null;

        const drafts = await loadPlayerStoryDrafts(sb, period, { clubId });
        const statuses = await readConsentStatuses(sb, period);
        const withStatus = drafts.map((d) => {
            const row = statuses.get(`${d.kind}:${d.userId}`) || null;
            return { ...d, existing: row ? { status: row.status, requestedAt: row.requested_at, answeredAt: row.answered_at } : null };
        });

        if (req.method === 'GET') {
            return res.status(200).json({ success: true, period, clubId, requests: withStatus });
        }

        if (body.action !== 'request') {
            return res.status(400).json({ success: false, error: 'Unknown Action.' });
        }
        const confirmation = body.confirm && typeof body.confirm === 'object' ? body.confirm : {};
        const draft = withStatus.find((d) => d.kind === confirmation.kind && d.userId === confirmation.userId) || null;
        const verdict = verifyPlayerStoryRequestConfirmation({ auth, draft, confirmation });
        if (!verdict.ok) {
            const status = verdict.reason === 'admin_session_required' ? 403 : verdict.reason === 'not_a_candidate' ? 404 : 409;
            return res.status(status).json({ success: false, error: 'Confirm This Exact Request Before Sending It.', reason: verdict.reason });
        }
        if (draft.existing) {
            return res.status(409).json({ success: false, error: 'This Player Was Already Asked For This Issue.', existing: draft.existing });
        }

        const inserted = await sb
            .from('magazine_story_consents')
            .insert({
                issue_period: period,
                story_kind: draft.kind,
                user_id: draft.userId,
                status: 'requested',
                screen_name: draft.screenName,
                story_facts: draft.facts,
                hand_token: draft.facts?.token || null,
                requested_by: auth.userId,
            })
            .select('id')
            .limit(1);
        if (inserted.error) {
            if (String(inserted.error.code) === '23505') {
                return res.status(409).json({ success: false, error: 'This Player Was Already Asked For This Issue.' });
            }
            throw inserted.error;
        }
        const consentId = Array.isArray(inserted.data) ? inserted.data[0]?.id : null;
        if (!consentId) throw new Error('Story request was not recorded');

        await notify(sb, req, {
            userId: draft.userId,
            type: draft.notification.type,
            title: draft.notification.title,
            message: draft.notification.message,
            data: { kind: 'magazine_story_permission', consentId, period, storyKind: draft.kind },
            pushUrl: draft.notification.pushUrl,
        });
        return res.status(201).json({ success: true, requested: true, consentId, kind: draft.kind, period });
    } catch (error) {
        try {
            reportApiError(error, req);
        } catch {
            /* ignore */
        }
        return res.status(500).json({ success: false, error: 'Magazine Player Story Operation Failed.' });
    }
}
