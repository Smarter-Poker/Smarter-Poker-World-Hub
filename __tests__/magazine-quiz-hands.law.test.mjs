/**
 * MAGAZINE QUIZ BOARD AND READER HANDS: THE LAWS (Dan, 2026-12-23).
 *
 * Root cause guarded: The Smarter.Poker Test kept each page's picks in that
 * page's React state and stored nothing, so a reader who left lost every
 * answer, and there was no score to rank. Reader hands had no path at all.
 *
 *   1. The server scores the quiz from the issue's own answer key; a score in
 *      the request is never read (no client-trusted scores).
 *   2. One row per player per issue, first attempt kept, never updated.
 *   3. Board visibility: players read only their own row through RLS; the board
 *      the route serves carries a name, a picture, a score and a rank, nothing
 *      that identifies or labels an account; every player is ranked alike.
 *   4. No reward of any kind is paid by either feature.
 *   5. A reader hand needs the permission box, at every layer.
 *   6. At most 3 hands per player per month, in the route and the database.
 *   7. Review is a signed-in admin's alone; a hand prints only once picked.
 *   8. The quiz pages share one saved state; the browser sends picks, not scores.
 *
 * Pure: no database, no network. Run:
 *   node --test __tests__/magazine-quiz-hands.law.test.mjs
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
    QUIZ_SCORE_POLICY,
    buildQuizBoard,
    buildQuizScoreRow,
    quizQuestionsFromManifest,
} from '../src/lib/magazine/magazineQuiz.mjs';
import {
    READER_HAND_MONTHLY_LIMIT,
    buildReaderHandStory,
    decideReaderHandReview,
    parseReplayToken,
    validateReaderHandSubmission,
    readerHandMonth,
} from '../src/lib/magazine/readerHands.mjs';
import {
    magazineReaderHandForPage,
    normalizeIssueManifest,
    normalizeManifestReaderHand,
} from '../src/lib/magazine/magazineSchema.mjs';
import { keepStillPickedReaderHand, loadPickedReaderHand } from '../src/lib/magazine/readerHandServer.mjs';
import quizHandler from '../pages/api/news/magazine-quiz.js';
import handsHandler from '../pages/api/news/magazine-hands.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(ROOT, p), 'utf8');
const MIGRATION = read('supabase/migrations/20261224143338_magazine_quiz_scores_and_reader_hands.sql');

const ISSUE_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const PLAYER = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const SIM = '33333333-3333-4333-8333-333333333333';
const ADMIN = '55555555-5555-4555-8555-555555555555';
const HAND_ID = '66666666-6666-4666-8666-666666666666';

const QUESTIONS = [
    { slug: 'q-one', number: 1, question: 'One?', options: [{ key: 'A' }, { key: 'B' }, { key: 'C' }, { key: 'D' }], answerKey: 'B' },
    { slug: 'q-two', number: 2, question: 'Two?', options: [{ key: 'A' }, { key: 'B' }, { key: 'C' }, { key: 'D' }], answerKey: 'C' },
    { slug: 'q-three', number: 3, question: 'Three?', options: [{ key: 'A' }, { key: 'B' }, { key: 'C' }, { key: 'D' }], answerKey: 'A' },
    { slug: 'q-four', number: 4, question: 'Four?', options: [{ key: 'A' }, { key: 'B' }, { key: 'C' }, { key: 'D' }], answerKey: 'D' },
];
const MANIFEST = {
    issuePeriod: '2026-11',
    pages: [
        { pageNumber: 34, kind: 'the_test_quiz', items: QUESTIONS.slice(0, 2), meta: { allQuestions: QUESTIONS } },
        { pageNumber: 35, kind: 'the_test_quiz', items: QUESTIONS.slice(2, 4), meta: { allQuestions: QUESTIONS } },
    ],
};
const PUBLISHED = { id: ISSUE_ID, status: 'published', issue_period: '2026-11', slug: '2026-11', manifest_json: MANIFEST };
const ALL_WRONG = { 'q-one': 'A', 'q-two': 'A', 'q-three': 'B', 'q-four': 'A' };
const ALL_RIGHT = { 'q-one': 'B', 'q-two': 'C', 'q-three': 'A', 'q-four': 'D' };

/** A chainable, awaitable stand-in for supabase-js; `resolve(table, ops)` answers. */
function fakeDb(resolve) {
    const calls = [];
    return {
        calls,
        from(table) {
            const ops = [];
            const q = {};
            for (const name of ['select', 'eq', 'in', 'order', 'limit', 'range', 'is', 'gte', 'lt', 'insert', 'upsert', 'update']) {
                q[name] = (...args) => {
                    ops.push({ name, args });
                    return q;
                };
            }
            q.then = (ok, bad) => {
                calls.push({ table, ops });
                return Promise.resolve(resolve(table, ops)).then(ok, bad);
            };
            return q;
        },
    };
}
const has = (ops, name) => ops.find((o) => o.name === name);

function fakeRes() {
    return {
        statusCode: 200,
        body: null,
        headers: {},
        setHeader(k, v) {
            this.headers[k] = v;
        },
        status(c) {
            this.statusCode = c;
            return this;
        },
        json(b) {
            this.body = b;
            return this;
        },
    };
}

const noLimit = () => true;

// ── 1. The server scores; the request's score is never read ─────────────────
test('LAW 1: the score is computed from the answer key, never taken from the request', () => {
    assert.equal(QUIZ_SCORE_POLICY, 'first_attempt');
    assert.equal(quizQuestionsFromManifest(MANIFEST).length, 4);
    const built = buildQuizScoreRow({
        manifest: MANIFEST,
        issue: PUBLISHED,
        userId: PLAYER,
        body: { answers: ALL_WRONG, score: 4, correct: 4, correct_count: 4, total: 4 },
    });
    assert.equal(built.ok, true);
    assert.equal(built.row.correct_count, 0);
    assert.equal(built.row.question_count, 4);
    const right = buildQuizScoreRow({ manifest: MANIFEST, issue: PUBLISHED, userId: PLAYER, body: { answers: ALL_RIGHT } });
    assert.equal(right.row.correct_count, 4);
    // Incomplete, unknown letters and drafts are refused.
    assert.equal(buildQuizScoreRow({ manifest: MANIFEST, issue: PUBLISHED, userId: PLAYER, body: { answers: { 'q-one': 'B' } } }).reason, 'incomplete');
    assert.equal(
        buildQuizScoreRow({ manifest: MANIFEST, issue: PUBLISHED, userId: PLAYER, body: { answers: { ...ALL_RIGHT, 'q-one': 'Z' } } }).reason,
        'bad_answers'
    );
    assert.equal(buildQuizScoreRow({ manifest: MANIFEST, issue: { ...PUBLISHED, status: 'review' }, userId: PLAYER, body: { answers: ALL_RIGHT } }).reason, 'not_published');
    assert.equal(buildQuizScoreRow({ manifest: MANIFEST, issue: PUBLISHED, userId: null, body: { answers: ALL_RIGHT } }).reason, 'sign_in');
});

test('LAW 1b: the route writes the server score even when the body claims 4 of 4', async () => {
    let written = null;
    const db = fakeDb((table, ops) => {
        if (table === 'magazine_issues') return { data: [PUBLISHED], error: null };
        if (table === 'magazine_quiz_scores' && has(ops, 'upsert')) {
            written = has(ops, 'upsert').args;
            return { data: [{ id: 'row-1' }], error: null };
        }
        if (table === 'magazine_quiz_scores') return { data: written ? [{ id: 'row-1', submitted_at: '2026-12-23T10:00:00Z', ...written[0] }] : [], error: null };
        if (table === 'hub_listed_profiles') return { data: [{ id: PLAYER, display_name: 'RiverRat', avatar_url: '/a.png' }], error: null };
        return { data: [], error: null };
    });
    const res = fakeRes();
    await quizHandler(
        {
            method: 'POST',
            headers: {},
            body: { issue: ISSUE_ID, answers: ALL_WRONG, score: 4, correct_count: 4 },
            _supabase: db,
            _userFn: async () => ({ id: PLAYER }),
            _rateLimitFn: noLimit,
        },
        res
    );
    assert.equal(res.statusCode, 200, JSON.stringify(res.body));
    assert.equal(written[0].correct_count, 0);
    assert.equal(written[0].user_id, PLAYER);
    assert.deepEqual(written[1], { onConflict: 'issue_id,user_id', ignoreDuplicates: true });
    assert.equal(res.body.saved, true);
    assert.equal(res.body.you.correct, 0);

    const guest = fakeRes();
    await quizHandler(
        { method: 'POST', headers: {}, body: { issue: ISSUE_ID, answers: ALL_RIGHT }, _supabase: db, _userFn: async () => null, _rateLimitFn: noLimit },
        guest
    );
    assert.equal(guest.statusCode, 401);
    assert.equal(guest.body.error, 'Sign In To Save Your Score.');
});

// ── 2. One row per player per issue, first attempt kept ─────────────────────
test('LAW 2: one row per player per issue; a second attempt changes nothing', async () => {
    assert.match(MIGRATION, /CONSTRAINT magazine_quiz_scores_once UNIQUE \(issue_id, user_id\)/);
    assert.match(MIGRATION, /GRANT SELECT, INSERT ON TABLE public\.magazine_quiz_scores TO service_role;/);
    assert.doesNotMatch(MIGRATION, /GRANT[^;]*UPDATE[^;]*magazine_quiz_scores/);
    const route = read('pages/api/news/magazine-quiz.js');
    assert.doesNotMatch(route, /\.update\(/, 'the quiz route never updates a score');

    const first = { id: 'row-1', user_id: PLAYER, correct_count: 2, question_count: 4, submitted_at: '2026-12-01T00:00:00Z', answers: { 'q-one': 'B' } };
    const db = fakeDb((table, ops) => {
        if (table === 'magazine_issues') return { data: [PUBLISHED], error: null };
        if (table === 'magazine_quiz_scores' && has(ops, 'upsert')) return { data: [], error: null }; // conflict: ignored
        if (table === 'magazine_quiz_scores') return { data: [first], error: null };
        if (table === 'hub_listed_profiles') return { data: [{ id: PLAYER, username: 'RiverRat' }], error: null };
        return { data: [], error: null };
    });
    const res = fakeRes();
    await quizHandler(
        { method: 'POST', headers: {}, body: { issue: ISSUE_ID, answers: ALL_RIGHT }, _supabase: db, _userFn: async () => ({ id: PLAYER }), _rateLimitFn: noLimit },
        res
    );
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.saved, false);
    assert.equal(res.body.firstAttemptKept, true);
    assert.equal(res.body.you.correct, 2, 'the first attempt stands');
});

// ── 3. Board visibility ─────────────────────────────────────────────────────
test('LAW 3: players read only their own row; the board names, pictures and ranks everyone alike', () => {
    assert.match(MIGRATION, /ALTER TABLE public\.magazine_quiz_scores ENABLE ROW LEVEL SECURITY;/);
    assert.match(MIGRATION, /REVOKE ALL ON TABLE public\.magazine_quiz_scores FROM PUBLIC, anon, authenticated, service_role;/);
    assert.match(
        MIGRATION,
        /CREATE POLICY magazine_quiz_scores_own_read\s+ON public\.magazine_quiz_scores FOR SELECT TO authenticated\s+USING \(user_id = \(SELECT auth\.uid\(\)\)\);/
    );
    assert.doesNotMatch(MIGRATION, /GRANT [^;]* ON TABLE public\.magazine_quiz_scores TO anon/);

    const rows = [
        { id: '1', user_id: OTHER, correct_count: 4, question_count: 4, submitted_at: '2026-12-02T00:00:00Z', answers: ALL_RIGHT },
        { id: '2', user_id: SIM, correct_count: 4, question_count: 4, submitted_at: '2026-12-01T00:00:00Z', answers: ALL_RIGHT },
        { id: '3', user_id: PLAYER, correct_count: 3, question_count: 4, submitted_at: '2026-12-01T00:00:00Z', answers: { 'q-one': 'B' } },
        { id: '4', user_id: 'dead', correct_count: 4, question_count: 4, submitted_at: '2026-11-30T00:00:00Z', answers: {} },
    ];
    const profiles = new Map([
        [OTHER, { id: OTHER, display_name: 'NutPeddler', username: 'nut', avatar_url: '/o.png' }],
        [SIM, { id: SIM, display_name: '', username: 'DeepStackDan', avatar_url: '', is_horse: true }],
        [PLAYER, { id: PLAYER, display_name: 'RiverRat', username: 'rr', avatar_url: null }],
        ['dead', { id: 'dead', username: 'deleted-123', status: 'deleted' }],
    ]);
    const board = buildQuizBoard(rows, profiles, PLAYER);
    // Most correct, then who finished first; every player alike; deleted accounts drop out.
    assert.deepEqual(board.entries.map((e) => e.displayName), ['DeepStackDan', 'NutPeddler', 'RiverRat']);
    assert.deepEqual(board.entries.map((e) => e.rank), [1, 2, 3]);
    assert.equal(board.you.rank, 3);
    const text = JSON.stringify(board.entries);
    for (const forbidden of ['user_id', 'userId', OTHER, SIM, 'is_horse', 'horse', 'simulated', 'answers']) {
        assert.ok(!text.includes(forbidden), `board entries must not carry ${forbidden}`);
    }
    assert.equal(buildQuizBoard(rows, profiles, null).you, null);
    const sample = Array.from({ length: 30 }, (_, i) => ({ ...rows[0], id: String(i), user_id: `u${i}` }));
    assert.equal(buildQuizBoard(sample, new Map()).entries.length, 0);
    assert.equal(buildQuizBoard(sample, new Map(sample.map(r => [r.user_id, { id: r.user_id }]))).entries.length, 10);
});

// ── 4. No rewards anywhere ──────────────────────────────────────────────────
test('LAW 4: neither feature pays a diamond, a chip or any other reward', () => {
    const files = [
        'src/lib/magazine/magazineQuiz.mjs',
        'src/lib/magazine/readerHands.mjs',
        'src/lib/magazine/readerHandServer.mjs',
        'pages/api/news/magazine-quiz.js',
        'pages/api/news/magazine-hands.js',
        'src/components/magazine/useMagazineQuiz.js',
        'src/components/magazine/MagazineReaderDesk.js',
        'src/components/admin/MagazineReaderHandsPanel.jsx',
    ];
    const codeOnly = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    for (const f of files) {
        const code = codeOnly(read(f));
        assert.doesNotMatch(code, /award|reward_catalog|diamond|wallet|ledger|\.rpc\(|chips?\b|prize|bonus/i, `${f} must not touch rewards`);
    }
    const sql = MIGRATION.replace(/--.*$/gm, '');
    assert.doesNotMatch(sql, /award_diamonds|diamond_reward_catalog|wallet|ledger/i);
});

// ── 5. A reader hand needs the permission box ───────────────────────────────
test('LAW 5: no permission box, no submission (form, route and database)', async () => {
    const base = { game: 'nlh', stakes: '1/2', handText: 'I opened AK from the cutoff and the button 3-bet me to 30.' };
    assert.equal(validateReaderHandSubmission(base).reason, 'permission_required');
    assert.equal(validateReaderHandSubmission({ ...base, permissionToPrint: 'true' }).reason, 'permission_required');
    assert.equal(validateReaderHandSubmission({ ...base, permissionToPrint: true }).ok, true);
    assert.equal(validateReaderHandSubmission({ game: 'nlh', stakes: '1/2', permissionToPrint: true }).reason, 'empty');
    assert.equal(validateReaderHandSubmission({ ...base, handText: 'see https://x.y', permissionToPrint: true }).ok, false);
    assert.equal(parseReplayToken('https://smarter.poker/h/TSbeXaMy?x=1'), 'TSbeXaMy');
    assert.equal(parseReplayToken('TSbeXaMy'), 'TSbeXaMy');
    assert.equal(parseReplayToken('https://evil.example/h/TSbeXaMy'), null);
    assert.match(MIGRATION, /permission_to_print boolean NOT NULL CHECK \(permission_to_print = true\)/);

    let inserted = false;
    const db = fakeDb((table, ops) => {
        if (has(ops, 'insert')) inserted = true;
        return { data: [], error: null, count: 0 };
    });
    const res = fakeRes();
    await handsHandler(
        { method: 'POST', headers: {}, body: { action: 'submit', ...base }, _supabase: db, _userFn: async () => ({ id: PLAYER }), _rateLimitFn: noLimit },
        res
    );
    assert.equal(res.statusCode, 400);
    assert.equal(res.body.reason, 'permission_required');
    assert.equal(inserted, false);
});

// ── 6. Rate limit ───────────────────────────────────────────────────────────
test('LAW 6: at most 3 hands per player per month, in the route and the database', async () => {
    assert.equal(READER_HAND_MONTHLY_LIMIT, 3);
    assert.match(MIGRATION, /IF v_count >= 3 THEN/);
    assert.match(MIGRATION, /pg_advisory_xact_lock/);
    assert.match(readerHandMonth(new Date('2026-12-01T03:00:00Z')), /^2026-11$/, 'months follow America/Chicago');

    let inserted = false;
    const db = fakeDb((table, ops) => {
        if (has(ops, 'insert')) inserted = true;
        if (table === 'magazine_reader_hands') return { data: null, error: null, count: 3 };
        return { data: [], error: null };
    });
    const res = fakeRes();
    await handsHandler(
        {
            method: 'POST',
            headers: {},
            body: { action: 'submit', game: 'nlh', stakes: '1/2', handText: 'A hand told in more than twenty characters.', permissionToPrint: true },
            _supabase: db,
            _userFn: async () => ({ id: PLAYER }),
            _rateLimitFn: noLimit,
        },
        res
    );
    assert.equal(res.statusCode, 429);
    assert.equal(res.body.reason, 'monthly_limit');
    assert.equal(inserted, false);
});

test('LAW 6b: a replay link must be one the player shared and still shares', async () => {
    const db = fakeDb((table) => {
        if (table === 'magazine_reader_hands') return { data: null, error: null, count: 0 };
        if (table === 'ca_shared_hands') return { data: [{ token: 'TSbeXaMy', sender_id: OTHER, revoked_at: null }], error: null };
        return { data: [], error: null };
    });
    const res = fakeRes();
    await handsHandler(
        {
            method: 'POST',
            headers: {},
            body: { action: 'submit', game: 'nlh', stakes: '1/2', replay: 'smarter.poker/h/TSbeXaMy', permissionToPrint: true },
            _supabase: db,
            _userFn: async () => ({ id: PLAYER }),
            _rateLimitFn: noLimit,
        },
        res
    );
    assert.equal(res.statusCode, 400);
    assert.equal(res.body.reason, 'replay_not_yours');
});

// ── 7. Admin-only review; prints only once picked ───────────────────────────
test('LAW 7: only a signed-in admin reviews, and a hand is picked only after approval', async () => {
    const row = { id: HAND_ID, status: 'submitted', permission_to_print: true, picked_for_period: null };
    const admin = { kind: 'admin', userId: ADMIN };
    for (const auth of [null, { kind: 'cron', userId: null }, { kind: 'operator', userId: null }, { kind: 'admin', userId: null }]) {
        assert.equal(decideReaderHandReview({ auth, row, decision: 'approve' }).reason, 'admin_session_required');
    }
    assert.equal(decideReaderHandReview({ auth: admin, row, decision: 'pick', period: '2026-12' }).reason, 'bad_state');
    assert.equal(decideReaderHandReview({ auth: admin, row, decision: 'approve' }).status, 'approved');
    const pick = decideReaderHandReview({ auth: admin, row: { ...row, status: 'approved' }, decision: 'pick', period: '2026-12' });
    assert.deepEqual([pick.status, pick.pickedForPeriod], ['picked', '2026-12']);
    assert.match(MIGRATION, /CREATE UNIQUE INDEX magazine_reader_hands_one_pick_per_month\s+ON public\.magazine_reader_hands \(picked_for_period\)\s+WHERE status = 'picked';/);
    assert.match(MIGRATION, /a reader hand is picked only after it is approved/);
    assert.doesNotMatch(MIGRATION, /GRANT [^;]*(INSERT|UPDATE)[^;]* ON TABLE public\.magazine_reader_hands TO (anon|authenticated)/);

    // The route: a key is not a person; a player cannot review.
    for (const adminFn of [async () => ({ kind: 'cron', userId: null }), async () => ({ kind: 'operator', userId: null }), async () => null]) {
        let wrote = false;
        const db = fakeDb((table, ops) => {
            if (has(ops, 'update')) wrote = true;
            return { data: [row], error: null };
        });
        const res = fakeRes();
        await handsHandler(
            { method: 'POST', headers: {}, body: { action: 'review', id: HAND_ID, decision: 'approve' }, _supabase: db, _adminFn: adminFn, _userFn: async () => ({ id: PLAYER }), _rateLimitFn: noLimit },
            res
        );
        assert.equal(res.statusCode, 401);
        assert.equal(wrote, false);
    }
});

test('LAW 7b: only a picked hand with permission reaches a page, and only p. 33', async () => {
    const pickedRow = {
        id: HAND_ID,
        user_id: PLAYER,
        screen_name: 'RiverRat',
        game: 'nlh',
        stakes: '1/2',
        hand_text: 'I flopped a set of fours and the river paired the board.',
        replay_token: 'TSbeXaMy',
        permission_to_print: true,
        status: 'picked',
        picked_for_period: '2026-11',
    };
    const story = buildReaderHandStory(pickedRow);
    assert.equal(story.screenName, 'RiverRat');
    assert.equal(story.replayPath, '/h/TSbeXaMy');
    assert.equal(buildReaderHandStory({ ...pickedRow, status: 'approved' }), null);
    assert.equal(buildReaderHandStory({ ...pickedRow, permission_to_print: false }), null);
    assert.equal(normalizeManifestReaderHand({ ...story, status: 'approved' }), null);
    assert.equal(normalizeManifestReaderHand({ ...story, permissionToPrint: false }), null);

    const manifest = normalizeIssueManifest({ issuePeriod: '2026-11', readerHand: story, pages: [] });
    assert.equal(manifest.readerHand.handId, HAND_ID);
    assert.ok(magazineReaderHandForPage({ kind: 'strategy_ai_coach', runIndex: 1 }, story));
    assert.equal(magazineReaderHandForPage({ kind: 'strategy_ai_coach', runIndex: 0 }, story), null);
    assert.equal(magazineReaderHandForPage({ kind: 'hand_of_the_month', runIndex: 1 }, story), null);

    // The read-time check: an unpicked hand comes out; a failed read takes it out.
    const unpicked = fakeDb(() => ({ data: [{ id: HAND_ID, status: 'approved', permission_to_print: true, picked_for_period: null }], error: null }));
    assert.equal((await keepStillPickedReaderHand(unpicked, manifest)).readerHand, null);
    const failing = fakeDb(() => ({ data: null, error: { message: 'down' } }));
    assert.equal((await keepStillPickedReaderHand(failing, manifest)).readerHand, null);
    const still = fakeDb(() => ({ data: [{ id: HAND_ID, status: 'picked', permission_to_print: true, picked_for_period: '2026-11' }], error: null }));
    assert.equal(await keepStillPickedReaderHand(still, manifest), manifest);
    // The print hook: two picked rows (impossible by index) print none; a failure prints none.
    assert.equal(await loadPickedReaderHand(fakeDb(() => ({ data: [pickedRow, pickedRow], error: null })), '2026-11'), null);
    assert.equal(await loadPickedReaderHand(failing, '2026-11'), null);
    assert.equal((await loadPickedReaderHand(fakeDb(() => ({ data: [pickedRow], error: null })), '2026-11')).handId, HAND_ID);

    // Every server read path runs the same check (it rides in keepStillGrantedPlayerStories).
    assert.match(read('src/lib/magazine/playerStoryServer.mjs'), /return keepStillPickedReaderHand\(client, await keepOnlyGrantedStories\(client, manifest\)\);/);
    assert.match(read('src/lib/magazine/magazineCompiler.mjs'), /readerHand: pickedReaderHand,/);
    assert.match(read('src/lib/magazine/magazinePdfBuilder.mjs'), /magazineReaderHandForPage\(page, issueMeta\?\.readerHand\)/);
});

// ── 8. The quiz pages share one saved state ─────────────────────────────────
test('LAW 8: the quiz pages keep picks in the shared store, and the browser sends picks only', () => {
    const renderer = read('src/components/magazine/MagazineSpreadRenderer.js');
    const layout = renderer.slice(renderer.indexOf('function TheTestQuizLayout'), renderer.indexOf('/* House sections (pass 6)'));
    assert.match(layout, /useMagazineQuiz\(interactive \? issueMeta\?\.slug : ''\)/);
    assert.doesNotMatch(layout, /const \[answers, setAnswers\] = useState/, 'per-page state forgot every answer');
    const hook = read('src/components/magazine/useMagazineQuiz.js');
    assert.match(hook, /JSON\.stringify\(\{ issue: issueKey, answers \}\)/);
    assert.doesNotMatch(hook, /score:|correct_count|correct:/);
    assert.match(renderer, /Sign In To Save Your Score/);
    assert.match(read('pages/hub/magazine/[issue].js'), /<MagazineReaderDesk/);
    assert.match(read('pages/admin/newsletter.js'), /<MagazineReaderHandsPanel token=\{token\}/);
});

// ── 7c. The compile prints the picked hand, on p. 33, and nothing else changes ─
function compileClient(tables = {}, { errors = {} } = {}) {
    const writes = [];
    return {
        writes,
        from(table) {
            const q = { filters: [], ins: [], op: 'select', payload: null };
            const result = () => {
                if (errors[table]) return { data: null, error: { message: errors[table] } };
                if (q.op === 'insert') return { data: [{ id: 'new-issue-id', ...q.payload }], error: null };
                const rows = (tables[table] || []).filter(
                    (r) => q.filters.every(([k, v]) => String(r[k]) === String(v)) && q.ins.every(([k, vs]) => vs.map(String).includes(String(r[k])))
                );
                if (q.op === 'update') return { data: rows.map((r) => ({ ...r, ...q.payload })), error: null };
                return { data: rows, error: null };
            };
            const chain = {
                select: () => chain,
                eq: (k, v) => (q.filters.push([k, v]), chain),
                in: (k, vs) => (q.ins.push([k, vs]), chain),
                gte: () => chain,
                lt: () => chain,
                gt: () => chain,
                is: () => chain,
                order: () => chain,
                range: async () => result(),
                limit: async () => result(),
                then: (res, rej) => Promise.resolve(result()).then(res, rej),
                insert: (payload) => ((q.op = 'insert'), (q.payload = payload), writes.push({ table, op: 'insert', payload }), chain),
                update: (payload) => ((q.op = 'update'), (q.payload = payload), writes.push({ table, op: 'update', payload }), chain),
            };
            return chain;
        },
    };
}

test('LAW 7c: the compile carries the picked hand only, and the page plan never changes', async () => {
    const { compileMonthlyMagazineIssue } = await import('../src/lib/magazine/magazineCompiler.mjs');
    const hand = (status, extra = {}) => ({
        id: HAND_ID,
        user_id: PLAYER,
        screen_name: 'RiverRat',
        game: 'plo4',
        stakes: '2/5',
        hand_text: 'Four way to the flop and I held the nut wrap with a flush draw.',
        replay_token: null,
        permission_to_print: true,
        status,
        picked_for_period: status === 'picked' ? '2026-11' : null,
        ...extra,
    });
    const run = async (tables, opts) => {
        const client = compileClient({ magazine_vault_items: [], magazine_issues: [], ...tables }, opts);
        const out = await compileMonthlyMagazineIssue(client, { issuePeriod: '2026-11', nowMs: Date.parse('2026-12-31T13:00:00Z') });
        const saved = client.writes.find((w) => w.table === 'magazine_issues' && (w.op === 'insert' || w.op === 'update'));
        return { out, saved };
    };
    const picked = await run({ magazine_reader_hands: [hand('picked')] });
    assert.equal(picked.out.manifest.readerHand.screenName, 'RiverRat');
    assert.equal(picked.saved.payload.manifest_json.readerHand.handId, HAND_ID);
    const approved = await run({ magazine_reader_hands: [hand('approved')] });
    assert.equal(approved.out.manifest.readerHand, null);
    assert.doesNotMatch(JSON.stringify(approved.saved.payload), /RiverRat/, 'an unpicked hand never prints');
    const failed = await run({}, { errors: { magazine_reader_hands: 'boom' } });
    assert.equal(failed.out.manifest.readerHand, null);
    const plan = (m) => m.pages.map((p) => `${p.pageNumber}:${p.kind}`).join(',');
    assert.equal(plan(picked.out.manifest), plan(approved.out.manifest));
    const p33 = picked.out.manifest.pages.find((p) => p.pageNumber === 33);
    assert.ok(magazineReaderHandForPage(normalizeIssueManifest(picked.out.manifest).pages.find((p) => p.pageNumber === 33), picked.out.manifest.readerHand));
    assert.equal(p33.kind, 'strategy_ai_coach');
});
