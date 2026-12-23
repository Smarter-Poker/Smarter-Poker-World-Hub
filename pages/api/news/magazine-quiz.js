/**
 * The Smarter.Poker Test: saved scores and the monthly board (/api/news/magazine-quiz).
 * Dan, 2026-12-23.
 *
 * GET  ?issue=<slug|uuid> The issue's board: top 10 (screen name, picture, score,
 *                        rank) and, for a signed-in player, their own rank, score
 *                        and saved picks. Anyone may read it; guests get the board.
 * POST { issue, answers: { <questionKey>: 'A' | 'B' | ... } }
 *                        A signed-in player's FIRST attempt for a published issue.
 *                        The server reads the issue's own answer key and scores the
 *                        picks itself; any score, total or correct count in the body
 *                        is ignored. One row per player per issue (unique index);
 *                        a second attempt changes nothing and returns the first.
 *
 * Writes use the service role only after the player's session is verified, and
 * only the computed row for that player. Browsers hold no INSERT or UPDATE grant
 * on public.magazine_quiz_scores; they may read only their own row (RLS).
 * There is no reward of any kind: nothing here pays diamonds, chips or anything
 * else. Pinned by __tests__/magazine-quiz-hands.law.test.mjs.
 */
import { getServerUser } from '../../../src/lib/serverAuth.js';
import { reportApiError } from '../../../src/lib/apiErrorHandler.js';
import { applyRateLimit } from '../../../src/lib/apiRateLimit.js';
import { refuseIfDecoy } from '../../../src/lib/security/decoyCredentials.mjs';
import { normalizeIssueManifest } from '../../../src/lib/magazine/magazineSchema.mjs';
import {
    QUIZ_BOARD_READ_LIMIT,
    QUIZ_BOARD_SIZE,
    QUIZ_SCORE_POLICY,
    buildQuizBoard,
    buildQuizScoreRow,
    compareQuizRows,
    quizBoardMonthLabel,
} from '../../../src/lib/magazine/magazineQuiz.mjs';
import { fetchPublicProfilesBatched } from '../../../src/lib/trivia/dailyLeaderboardHelper.mjs';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SLUG_RE = /^[a-z0-9][a-z0-9-]{2,80}$/;
const SCORE_FIELDS = 'id, user_id, correct_count, question_count, submitted_at, answers';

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
    const header = req?.headers?.authorization;
    if (typeof header !== 'string' || !header.startsWith('Bearer ')) return null;
    return getServerUser(req);
}

const READ_CAP = { max: 60, windowMs: 60_000, scope: 'magazine-quiz' };
const WRITE_CAP = { max: 10, windowMs: 60_000, scope: 'magazine-quiz' };

function rateLimited(req, res) {
    if (typeof req?._rateLimitFn === 'function') return !req._rateLimitFn(req, res);
    return !applyRateLimit(req, res, req.method === 'GET' ? READ_CAP : WRITE_CAP);
}

/** A published issue by id or slug; drafts never count. */
async function readPublishedIssue(sb, issueRef, withManifest) {
    const { data, error } = await sb
        .from('magazine_issues')
        .select(withManifest ? 'id, status, issue_period, slug, manifest_json' : 'id, status, issue_period, slug')
        .eq(UUID_RE.test(issueRef) ? 'id' : 'slug', issueRef)
        .eq('status', 'published')
        .limit(1);
    if (error) throw error;
    const row = Array.isArray(data) ? data[0] : null;
    return row && row.status === 'published' ? row : null;
}

/** The board for one issue, with profiles read for the rows it can show. */
export async function loadQuizBoard(sb, issue, viewerId = null) {
    const { data, error } = await sb
        .from('magazine_quiz_scores')
        .select(SCORE_FIELDS)
        .eq('issue_id', issue.id)
        .order('correct_count', { ascending: false })
        .order('submitted_at', { ascending: true })
        .limit(QUIZ_BOARD_READ_LIMIT);
    if (error) throw error;
    const rows = (Array.isArray(data) ? data : []).sort(compareQuizRows);
    const viewerIdx = viewerId ? rows.findIndex((r) => String(r.user_id) === String(viewerId)) : -1;
    // Enough profiles for the top 10 (with room for deleted accounts) and for the rows above the viewer.
    const needed = Math.max(QUIZ_BOARD_SIZE + 20, viewerIdx + 1);
    const ids = rows.slice(0, needed).map((r) => String(r.user_id));
    const { profileMap, error: profErr } = await fetchPublicProfilesBatched(sb, ids);
    if (profErr) throw profErr;
    const board = buildQuizBoard(rows, profileMap, viewerId);
    return {
        period: String(issue.issue_period || ''),
        monthLabel: quizBoardMonthLabel(issue.issue_period),
        policy: QUIZ_SCORE_POLICY,
        ...board,
    };
}

export default async function handler(req, res) {
    if (await refuseIfDecoy(req, res, '/api/news/magazine-quiz')) return;
    res.setHeader('Cache-Control', 'private, no-store');
    if (!['GET', 'POST'].includes(req.method)) {
        res.setHeader('Allow', 'GET, POST');
        return res.status(405).json({ success: false, error: 'Method Not Allowed.' });
    }
    if (rateLimited(req, res)) return;

    // PREVIEW BRANCH ONLY (never merged): sample board, no database on previews.
    if (process.env.VERCEL_ENV === 'preview' && !req?._supabase) {
        const { previewQuizBoard } = await import('../../../src/components/magazine/previewQuizHandsFixture.mjs');
        const board = previewQuizBoard();
        if (board && req.method === 'GET') return res.status(200).json(board);
        if (board) return res.status(401).json({ success: false, error: 'Sign In To Save Your Score.' });
    }

    try {
        const sb = await getSupabase(req);
        const body = req.method === 'POST' && req.body && typeof req.body === 'object' ? req.body : {};
        const rawIssue = req.method === 'GET' ? req.query?.issue || req.query?.issueId : body.issue || body.issueId;
        const issueId = String(rawIssue || '').trim().toLowerCase();
        if (!UUID_RE.test(issueId) && !SLUG_RE.test(issueId)) {
            return res.status(400).json({ success: false, error: 'Choose An Issue.' });
        }

        if (req.method === 'GET') {
            const user = await currentUser(req).catch(() => null);
            const issue = await readPublishedIssue(sb, issueId, false);
            if (!issue) return res.status(404).json({ success: false, error: 'This Issue Has No Board Yet.' });
            const board = await loadQuizBoard(sb, issue, user?.id || null);
            return res.status(200).json({ success: true, signedIn: Boolean(user?.id), ...board });
        }

        const user = await currentUser(req);
        if (!user?.id) return res.status(401).json({ success: false, error: 'Sign In To Save Your Score.' });

        const issue = await readPublishedIssue(sb, issueId, true);
        if (!issue) return res.status(404).json({ success: false, error: 'Scores Save Once The Issue Is Published.' });
        const manifest = normalizeIssueManifest(issue.manifest_json || {}, issue);
        const built = buildQuizScoreRow({ manifest, issue, userId: user.id, body });
        if (!built.ok) {
            const msg = built.reason === 'incomplete' ? 'Answer Every Question First.' : 'That Score Could Not Be Saved.';
            return res.status(400).json({ success: false, error: msg, reason: built.reason });
        }

        // First attempt counts: a second attempt is ignored by the unique index.
        const { data: inserted, error: insertError } = await sb
            .from('magazine_quiz_scores')
            .upsert(built.row, { onConflict: 'issue_id,user_id', ignoreDuplicates: true })
            .select('id');
        if (insertError) throw insertError;
        const savedNow = Array.isArray(inserted) && inserted.length === 1;

        const board = await loadQuizBoard(sb, issue, user.id);
        return res.status(200).json({
            success: true,
            signedIn: true,
            saved: savedNow,
            firstAttemptKept: !savedNow,
            ...board,
        });
    } catch (error) {
        try {
            reportApiError(error, req);
        } catch {
            /* ignore */
        }
        return res.status(500).json({ success: false, error: 'The Board Is Unavailable Right Now.' });
    }
}
