/**
 * Reader hands for the magazine (/api/news/magazine-hands). Dan, 2026-12-23.
 *
 * Player (signed in):
 *   GET                         their own submissions, how many they can still send
 *                               this month, and the permission words.
 *   POST { action: 'submit', game, stakes, handText?, replay?, permissionToPrint: true }
 *                               one hand. Validated on the server (readerHands.mjs);
 *                               refused without the permission box; at most
 *                               READER_HAND_MONTHLY_LIMIT per player per month
 *                               (America/Chicago), counted here and again by a
 *                               database trigger. A replay link must be one the
 *                               player shared themselves and has not revoked.
 *
 * Admin (a signed-in platform admin ONLY; the cron secret and operator key are refused):
 *   GET ?review=1[&period=YYYY-MM]  the review list.
 *   POST { action: 'review', id, decision: 'approve'|'decline'|'pick'|'unpick', period }
 *                               one submission. A hand is picked only after it was
 *                               approved; one picked hand per issue month (unique index).
 *
 * Nothing here sends a message to anyone and nothing prints without an admin
 * approving and picking the hand. Browsers hold no write grant on
 * public.magazine_reader_hands; every write is the service role after these
 * checks. Pinned by __tests__/magazine-quiz-hands.law.test.mjs.
 */
import { getServerUser } from '../../../src/lib/serverAuth.js';
import { reportApiError } from '../../../src/lib/apiErrorHandler.js';
import { applyRateLimit } from '../../../src/lib/apiRateLimit.js';
import { refuseIfDecoy } from '../../../src/lib/security/decoyCredentials.mjs';
import { currentIssuePeriod, isValidIssuePeriod } from '../../../src/lib/magazine/magazineSchema.mjs';
import { screenNameOf } from '../../../src/lib/magazine/playerStories.mjs';
import {
    READER_HAND_MONTHLY_LIMIT,
    READER_HAND_PERMISSION_TEXT,
    READER_HAND_GAMES,
    buildReaderHandRow,
    buildReaderHandStory,
    decideReaderHandReview,
    playerFacingReaderHand,
    readerHandGameLabel,
    readerHandMonth,
    readerHandWithinLimit,
    validateReaderHandSubmission,
} from '../../../src/lib/magazine/readerHands.mjs';
import { authorizeRoomAdmin } from './magazine-rooms.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ROW_FIELDS =
    'id, user_id, submitted_month, screen_name, game, stakes, hand_text, replay_token, permission_to_print, status, picked_for_period, reviewed_at, created_at';

let _supabase = null;
async function getSupabase(req) {
    if (req?._supabase) return req._supabase;
    if (!_supabase) {
        const { createClient } = await import('../../../src/lib/supabaseServerClient.js');
        _supabase = createClient();
    }
    return _supabase;
}

async function currentUser(req) {
    if (typeof req?._userFn === 'function') return req._userFn(req);
    return getServerUser(req);
}

async function adminAuth(req, sb) {
    if (typeof req?._adminFn === 'function') return req._adminFn(req);
    return authorizeRoomAdmin(req, sb);
}

const READ_CAP = { max: 60, windowMs: 60_000, scope: 'magazine-hands' };
const WRITE_CAP = { max: 10, windowMs: 60_000, scope: 'magazine-hands' };

function rateLimited(req, res) {
    if (typeof req?._rateLimitFn === 'function') return !req._rateLimitFn(req, res);
    return !applyRateLimit(req, res, req.method === 'GET' ? READ_CAP : WRITE_CAP);
}

function now(req) {
    return req?._now instanceof Date ? req._now : new Date();
}

async function countThisMonth(sb, userId, month) {
    const { count, error } = await sb
        .from('magazine_reader_hands')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', userId)
        .eq('submitted_month', month);
    if (error) throw error;
    return Number(count) || 0;
}

/** Admin view of one row: the player's words, the story that would print if picked. */
function adminRow(row) {
    const preview = buildReaderHandStory({ ...row, status: 'picked', picked_for_period: row.picked_for_period || currentIssuePeriod() });
    return {
        id: row.id,
        screenName: row.screen_name,
        userId: row.user_id,
        game: readerHandGameLabel(row.game),
        stakes: row.stakes,
        handText: row.hand_text || '',
        replayPath: row.replay_token ? `/h/${row.replay_token}` : '',
        permissionToPrint: row.permission_to_print === true,
        status: row.status,
        pickedForPeriod: row.picked_for_period || null,
        submittedMonth: row.submitted_month,
        submittedAt: row.created_at,
        reviewedAt: row.reviewed_at || null,
        wouldPrint: preview,
    };
}

async function handleAdmin(req, res, sb) {
    const auth = await adminAuth(req, sb);
    // Review is a person's decision: only a signed-in admin, never a key.
    if (!auth || auth.kind !== 'admin' || !auth.userId) {
        return res.status(401).json({ success: false, error: 'Administrator Access Required.' });
    }
    const body = req.method === 'POST' && req.body && typeof req.body === 'object' ? req.body : {};
    const rawPeriod = String((req.method === 'GET' ? req.query?.period : body.period) || '').trim();
    const period = isValidIssuePeriod(rawPeriod) ? rawPeriod : currentIssuePeriod();

    if (req.method === 'GET') {
        const { data, error } = await sb
            .from('magazine_reader_hands')
            .select(ROW_FIELDS)
            .order('created_at', { ascending: false })
            .limit(150);
        if (error) throw error;
        const rows = (Array.isArray(data) ? data : []).map(adminRow);
        const picked = rows.find((r) => r.status === 'picked' && r.pickedForPeriod === period) || null;
        return res.status(200).json({ success: true, period, picked, submissions: rows });
    }

    const id = String(body.id || '').trim();
    if (!UUID_RE.test(id)) return res.status(400).json({ success: false, error: 'Choose A Hand To Review.' });
    const { data: found, error: readError } = await sb.from('magazine_reader_hands').select(ROW_FIELDS).eq('id', id).limit(1);
    if (readError) throw readError;
    const row = Array.isArray(found) ? found[0] : null;
    const decision = decideReaderHandReview({ auth, row, decision: body.decision, period });
    if (!decision.ok) {
        const status = decision.reason === 'not_found' ? 404 : 400;
        return res.status(status).json({ success: false, error: 'That Review Could Not Be Saved.', reason: decision.reason });
    }
    if (!decision.changed) return res.status(200).json({ success: true, submission: adminRow(row) });

    const { data: updated, error: updateError } = await sb
        .from('magazine_reader_hands')
        .update({
            status: decision.status,
            picked_for_period: decision.pickedForPeriod,
            reviewed_by: auth.userId,
            reviewed_at: now(req).toISOString(),
        })
        .eq('id', id)
        .eq('status', row.status)
        .select(ROW_FIELDS);
    if (updateError) {
        if (String(updateError.code) === '23505') {
            return res.status(409).json({ success: false, error: 'Another Hand Is Already Picked For This Month. Unpick It First.' });
        }
        throw updateError;
    }
    if (!Array.isArray(updated) || updated.length !== 1) {
        return res.status(409).json({ success: false, error: 'That Hand Changed. Refresh And Try Again.' });
    }
    return res.status(200).json({ success: true, submission: adminRow(updated[0]) });
}

async function handlePlayer(req, res, sb) {
    const user = await currentUser(req);
    if (!user?.id) return res.status(401).json({ success: false, error: 'Sign In To Send A Hand.' });
    const month = readerHandMonth(now(req));

    if (req.method === 'GET') {
        const { data, error } = await sb
            .from('magazine_reader_hands')
            .select(ROW_FIELDS)
            .eq('user_id', user.id)
            .order('created_at', { ascending: false })
            .limit(12);
        if (error) throw error;
        const rows = (Array.isArray(data) ? data : []).filter((r) => String(r.user_id) === String(user.id));
        const used = rows.filter((r) => r.submitted_month === month).length;
        return res.status(200).json({
            success: true,
            games: READER_HAND_GAMES,
            permissionText: READER_HAND_PERMISSION_TEXT,
            monthlyLimit: READER_HAND_MONTHLY_LIMIT,
            remainingThisMonth: Math.max(0, READER_HAND_MONTHLY_LIMIT - used),
            submissions: rows.map(playerFacingReaderHand).filter(Boolean),
        });
    }

    const body = req.body && typeof req.body === 'object' ? req.body : {};
    if (body.action !== 'submit') return res.status(400).json({ success: false, error: 'Unknown Action.' });
    const checked = validateReaderHandSubmission(body);
    if (!checked.ok) return res.status(400).json({ success: false, error: checked.error, reason: checked.reason });

    const used = await countThisMonth(sb, user.id, month);
    if (!readerHandWithinLimit(used)) {
        return res.status(429).json({
            success: false,
            error: `You Can Send ${READER_HAND_MONTHLY_LIMIT} Hands A Month. Send Another Next Month.`,
            reason: 'monthly_limit',
        });
    }

    if (checked.value.replayToken) {
        const { data: shared, error: shareError } = await sb
            .from('ca_shared_hands')
            .select('token, sender_id, revoked_at')
            .eq('token', checked.value.replayToken)
            .limit(1);
        if (shareError) throw shareError;
        const hand = Array.isArray(shared) ? shared[0] : null;
        if (!hand || hand.revoked_at || String(hand.sender_id) !== String(user.id)) {
            return res.status(400).json({
                success: false,
                error: 'Use A Replay Link You Shared Yourself, Or Tell The Hand In Your Words.',
                reason: 'replay_not_yours',
            });
        }
    }

    const { data: profRows, error: profError } = await sb
        .from('profiles')
        .select('id, username, display_name')
        .eq('id', user.id)
        .limit(1);
    if (profError) throw profError;
    const screenName = screenNameOf(Array.isArray(profRows) ? profRows[0] : null);
    if (!screenName) {
        return res.status(400).json({ success: false, error: 'Set A Screen Name On Your Profile First.', reason: 'no_screen_name' });
    }

    const row = buildReaderHandRow({ value: checked.value, userId: user.id, screenName, month });
    const { data: inserted, error: insertError } = await sb.from('magazine_reader_hands').insert(row).select(ROW_FIELDS);
    if (insertError) {
        // The database trigger holds the same monthly limit when two sends race.
        if (/reader hand limit/i.test(String(insertError.message || ''))) {
            return res.status(429).json({
                success: false,
                error: `You Can Send ${READER_HAND_MONTHLY_LIMIT} Hands A Month. Send Another Next Month.`,
                reason: 'monthly_limit',
            });
        }
        throw insertError;
    }
    const saved = Array.isArray(inserted) ? inserted[0] : null;
    return res.status(200).json({
        success: true,
        submission: playerFacingReaderHand(saved),
        remainingThisMonth: Math.max(0, READER_HAND_MONTHLY_LIMIT - used - 1),
    });
}

export default async function handler(req, res) {
    if (await refuseIfDecoy(req, res, '/api/news/magazine-hands')) return;
    res.setHeader('Cache-Control', 'private, no-store');
    if (!['GET', 'POST'].includes(req.method)) {
        res.setHeader('Allow', 'GET, POST');
        return res.status(405).json({ success: false, error: 'Method Not Allowed.' });
    }
    if (rateLimited(req, res)) return;
    // PREVIEW BRANCH ONLY (never merged): sample form, nothing is stored on previews.
    if (process.env.VERCEL_ENV === 'preview' && !req?._supabase) {
        const { previewHandsForm } = await import('../../../src/components/magazine/previewQuizHandsFixture.mjs');
        const form = previewHandsForm();
        if (form && req.method === 'GET') return res.status(200).json(form);
        if (form) return res.status(200).json({ success: true, submission: null, remainingThisMonth: 1, preview: true });
    }
    try {
        const sb = await getSupabase(req);
        const isReview =
            (req.method === 'GET' && (req.query?.review === '1' || req.query?.review === 'true')) ||
            (req.method === 'POST' && req.body && typeof req.body === 'object' && req.body.action === 'review');
        if (isReview) return await handleAdmin(req, res, sb);
        return await handlePlayer(req, res, sb);
    } catch (error) {
        try {
            reportApiError(error, req);
        } catch {
            /* ignore */
        }
        return res.status(500).json({ success: false, error: 'That Did Not Go Through. Try Again Shortly.' });
    }
}
