/**
 * The Smarter.Poker Test (pp. 34-35): saved scores and the monthly board
 * (Dan, 2026-12-23).
 *
 * Pure helpers shared by /api/news/magazine-quiz and the reader. No database,
 * no network, no React.
 *
 * Rules (pinned by __tests__/magazine-quiz-hands.law.test.mjs):
 *   - The server scores. A score is computed here from the reader's picks and
 *     the issue's own answer key; a score, total or "correct" field sent by a
 *     browser is never read.
 *   - FIRST ATTEMPT COUNTS. One row per player per issue, written once and
 *     never updated. The answer key is printed upside down on page 35 and each
 *     pick reveals its explanation, so a "best attempt" rule would let every
 *     reader retake the test until it read 4 of 4. The first answer locks.
 *   - The month's board is the board of that month's issue: top 10 by correct
 *     answers, then by who finished first. Every player is ranked alike under
 *     the name and picture the rest of the site shows (screen name first,
 *     then handle, as the Trivia boards do); only deleted accounts drop out.
 *   - Nothing is paid. The test has no diamond, chip or other reward, and
 *     nothing here grants one.
 */

export const QUIZ_SCORE_POLICY = 'first_attempt';
export const QUIZ_BOARD_SIZE = 10;
/** Rows read for one issue's board; far above any month's readers. */
export const QUIZ_BOARD_READ_LIMIT = 5000;

const OPTION_KEY_RE = /^[A-Za-z0-9]{1,2}$/;
const QUESTION_KEY_RE = /^[A-Za-z0-9_.:-]{1,80}$/;

/** The key the reader and the server both use for a question. */
export function quizQuestionKey(q, idx = 0) {
    return String(q?.slug || q?.number || idx + 1);
}

/**
 * The issue's questions with their answers, read from its own the_test_quiz
 * pages (meta.allQuestions when present, otherwise each page's items in page
 * order). Returns [{ key, options: ['A',...], answer }].
 */
export function quizQuestionsFromManifest(manifest) {
    const pages = (Array.isArray(manifest?.pages) ? manifest.pages : [])
        .filter((p) => p && p.kind === 'the_test_quiz')
        .sort((a, b) => Number(a.pageNumber || 0) - Number(b.pageNumber || 0));
    if (!pages.length) return [];
    const withAll = pages.find((p) => Array.isArray(p?.meta?.allQuestions) && p.meta.allQuestions.length);
    const raw = withAll ? withAll.meta.allQuestions : pages.flatMap((p) => (Array.isArray(p.items) ? p.items : []));
    const out = [];
    const seen = new Set();
    raw.forEach((q, idx) => {
        if (!q || typeof q !== 'object') return;
        const key = quizQuestionKey(q, idx);
        if (!QUESTION_KEY_RE.test(key) || seen.has(key)) return;
        const options = (Array.isArray(q.options) ? q.options : [])
            .map((o) => String(o?.key || ''))
            .filter((k) => OPTION_KEY_RE.test(k))
            .slice(0, 4);
        const answer = String(q.answerKey || q.correctKey || '');
        if (!options.length || !options.includes(answer)) return;
        seen.add(key);
        out.push({ key, options, answer });
    });
    return out.slice(0, 4);
}

/**
 * The reader's picks, checked against the issue's questions. Every question
 * must be answered with one of its own option letters; unknown keys are
 * dropped. Returns { ok, answers } or { ok: false, reason }.
 */
export function normalizeQuizAnswers(raw, questions) {
    if (!Array.isArray(questions) || !questions.length) return { ok: false, reason: 'no_quiz' };
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, reason: 'bad_answers' };
    const answers = {};
    for (const q of questions) {
        const pick = raw[q.key];
        if (pick === undefined || pick === null || pick === '') return { ok: false, reason: 'incomplete' };
        const key = String(pick);
        if (!q.options.includes(key)) return { ok: false, reason: 'bad_answers' };
        answers[q.key] = key;
    }
    return { ok: true, answers };
}

/** Correct answers out of the issue's questions. Reads only the answer key. */
export function scoreQuizAnswers(questions, answers) {
    let correct = 0;
    for (const q of questions) {
        if (answers && answers[q.key] === q.answer) correct += 1;
    }
    return { correct, total: questions.length };
}

/**
 * The row the route writes for one player's first attempt, or a refusal.
 * `body` is the browser's request; only body.answers is read.
 */
export function buildQuizScoreRow({ manifest, issue, userId, body } = {}) {
    if (!userId) return { ok: false, reason: 'sign_in' };
    if (!issue || issue.status !== 'published' || !issue.id) return { ok: false, reason: 'not_published' };
    const questions = quizQuestionsFromManifest(manifest);
    if (!questions.length) return { ok: false, reason: 'no_quiz' };
    const checked = normalizeQuizAnswers(body?.answers, questions);
    if (!checked.ok) return checked;
    const { correct, total } = scoreQuizAnswers(questions, checked.answers);
    return {
        ok: true,
        row: {
            issue_id: String(issue.id),
            issue_period: String(issue.issue_period || manifest?.issuePeriod || ''),
            user_id: String(userId),
            answers: checked.answers,
            correct_count: correct,
            question_count: total,
        },
    };
}

/** Board order: most correct, then who finished first, then row id. */
export function compareQuizRows(a, b) {
    return (
        (Number(b?.correct_count) || 0) - (Number(a?.correct_count) || 0) ||
        String(a?.submitted_at || '').localeCompare(String(b?.submitted_at || '')) ||
        String(a?.id || '').localeCompare(String(b?.id || ''))
    );
}

/** The name the site shows for a player: screen name first, then handle. */
export function quizBoardName(profile) {
    for (const name of [profile?.display_name, profile?.username]) {
        if (typeof name === 'string' && name.trim()) return name.trim().slice(0, 48);
    }
    return 'Player';
}

function isDeletedProfile(profile) {
    if (!profile) return false;
    if (String(profile.status || '').toLowerCase() === 'deleted') return true;
    return /^deleted-/i.test(String(profile.username || ''));
}

/**
 * The month's top 10 and the viewer's own place. `rows` are the issue's
 * score rows, `profiles` a Map of id -> { display_name, username, avatar_url,
 * status }. The output carries no account ids and no flag of any kind about
 * who a player is: a name, a picture, a score and a rank.
 */
export function buildQuizBoard(rows = [], profiles = new Map(), viewerId = null) {
    const ranked = (Array.isArray(rows) ? rows : [])
        .filter((r) => r && r.user_id)
        .filter((r) => !isDeletedProfile(profiles.get(String(r.user_id))))
        .sort(compareQuizRows);
    const entries = ranked.slice(0, QUIZ_BOARD_SIZE).map((r, i) => {
        const p = profiles.get(String(r.user_id)) || null;
        const avatar = typeof p?.avatar_url === 'string' && p.avatar_url.trim() ? p.avatar_url.trim() : null;
        return {
            rank: i + 1,
            displayName: quizBoardName(p),
            avatarUrl: avatar,
            correct: Math.max(0, Math.trunc(Number(r.correct_count) || 0)),
            total: Math.max(0, Math.trunc(Number(r.question_count) || 0)),
            isYou: Boolean(viewerId) && String(r.user_id) === String(viewerId),
        };
    });
    let you = null;
    if (viewerId) {
        const idx = ranked.findIndex((r) => String(r.user_id) === String(viewerId));
        if (idx >= 0) {
            const r = ranked[idx];
            you = {
                rank: idx + 1,
                correct: Math.max(0, Math.trunc(Number(r.correct_count) || 0)),
                total: Math.max(0, Math.trunc(Number(r.question_count) || 0)),
                answers: r.answers && typeof r.answers === 'object' ? r.answers : {},
            };
        }
    }
    return { entries, you, players: ranked.length };
}

/** "December 2026" from "2026-12"; '' when the period is not a month. */
export function quizBoardMonthLabel(period) {
    const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(String(period || ''));
    if (!m) return '';
    const names = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    return `${names[Number(m[2]) - 1]} ${m[1]}`;
}
