// LAW (2026-12-20): ordinary Trivia play can never be answered with
// "Too many requests".
//
// What happened: four Trivia surfaces were built to call a route more often
// than the route's cap allowed (ledger rows 204 to 207):
//   1. every wrong answer sent its own review-list call (cap 30 a minute);
//   2. Time Attack can send about 99 answers a minute (cap 60);
//   3. one Nightly round sends about 33 `play` calls (cap 30);
//   4. the Nightly page reloaded on a timer AND on every server push, up to
//      three bracket reads each time (cap 120).
// The caps are now computed from the pages' own pacing in
// src/lib/trivia/requestBudget.mjs, wrong answers leave in batches, and the
// Nightly reloads share one gate. Each test drives the real code.
//
// Run: node --experimental-vm-modules --test __tests__/trivia-play-is-never-throttled.law.test.mjs
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as limiter from '../src/lib/apiRateLimit.js';
import * as budget from '../src/lib/trivia/requestBudget.mjs';
import * as srs from '../src/lib/trivia/spacedRepetition.mjs';
import * as tournamentRelease from '../src/lib/trivia/tournamentReleaseControl.mjs';
import * as pvpRelease from '../src/lib/trivia/pvpReleaseControl.mjs';
import * as nightlyPolicy from '../src/lib/trivia/nightlyTournamentPolicy.mjs';
import * as authCookieHelper from '../src/lib/trivia/authCookieHelper.mjs';
import * as awardResponsePolicy from '../src/lib/trivia/awardResponsePolicy.mjs';
import * as phase3Engine from '../src/lib/trivia/phase3Engine.mjs';
import * as strategyContextPolicy from '../src/lib/trivia/strategyContextPolicy.mjs';
import * as communitySplitRemap from '../src/lib/trivia/communitySplitRemap.mjs';
import { DEFAULT_POLL_JITTER_RATIO, computeJitteredPollDelay } from '../src/lib/trivia/realtimeJitter.mjs';
import { currentRules } from '../src/lib/trivia/rules/index.mjs';
import {
    tournamentConnectedPollDelay,
    tournamentPollDelay,
} from '../src/components/trivia/tournaments/tournamentModel.mjs';
import { loadRoute, fakeRes } from './helpers/route-harness.mjs';

const { LIMITS, applyRateLimit } = limiter;
const read = path => fs.readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const WINDOW = budget.TRIVIA_BUDGET_WINDOW_MS;

let sessions = 0;
// A fresh signed-in caller: its own session token and its own network address.
const caller = (url, extra = {}) => {
    const n = ++sessions;
    return {
        url,
        query: {},
        body: {},
        headers: {
            authorization: `Bearer ${'t'.repeat(40)}.trivia-law-${String(n).padStart(20, '0')}`,
            'x-real-ip': `198.51.100.${n}`,
        },
        ...extra,
    };
};
const uuid = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const settle = () => new Promise(resolve => setImmediate(resolve));
const memoryStorage = () => {
    const map = new Map();
    return { getItem: k => (map.has(k) ? map.get(k) : null), setItem: (k, v) => { map.set(k, String(v)); }, removeItem: k => { map.delete(k); } };
};

// ── 1. Wrong answers leave in batches ───────────────────────────────────────
function srsServer({ refuseFirst = 0, retryAfter = null } = {}) {
    const req = caller('/api/trivia/study-srs', { method: 'POST' });
    const calls = [];
    let refused = 0;
    const fetchImpl = async (url, init) => {
        const body = JSON.parse(init.body);
        const call = { url, body, keepalive: init.keepalive === true, status: 200 };
        calls.push(call);
        if (refused < refuseFirst) {
            refused += 1;
            call.status = 429;
            return { ok: false, status: 429, headers: { get: () => (retryAfter === null ? null : String(retryAfter)) } };
        }
        // The route's own limiter line, with the route's own cap and scope.
        const res = fakeRes();
        if (!applyRateLimit(req, res, { ...budget.STUDY_SRS_POST_LIMIT, scope: 'trivia-study-srs' })) {
            call.status = 429;
            return { ok: false, status: 429, headers: { get: name => res.getHeader(name) ?? null } };
        }
        return { ok: true, status: 200, headers: { get: () => null } };
    };
    const delivered = () => calls.filter(c => c.status === 200).flatMap(c => c.body.questionIds);
    return { calls, fetchImpl, delivered };
}

test('a game\'s wrong answers go to the review list in one call, not one call each', async (t) => {
    t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
    const server = srsServer();
    const storage = memoryStorage();
    for (let i = 0; i < 40; i++) {
        srs.recordWrongAnswerIntoSpacedRepetition('law-user-1', uuid(1000 + i), 'token-1', { storage, fetchImpl: server.fetchImpl });
    }
    assert.equal(server.calls.length, 0, 'no call is sent per wrong answer');
    assert.equal(Object.keys(srs.readSpacedRepetitionMap('law-user-1', storage)).length, 40, 'the device list still records every miss at once');
    t.mock.timers.tick(budget.SRS_MISS_FLUSH_DELAY_MS);
    await settle();
    assert.equal(server.calls.length, 1, 'one call after the flush delay');
    assert.equal(server.calls[0].body.action, 'seed_misses');
    assert.equal(server.calls[0].body.questionIds.length, 40);
    assert.equal(srs.pendingSpacedRepetitionMissCount(), 0);
});

test('two fast games of wrong answers in one minute all arrive and none is refused by the real cap', async (t) => {
    t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
    const server = srsServer();
    const storage = memoryStorage();
    const sent = [];
    // One wrong answer per Time Attack answer cycle for a whole minute.
    for (let elapsed = 0; elapsed < WINDOW; elapsed += budget.TIME_ATTACK_ANSWER_CYCLE_MS) {
        const id = uuid(2000 + sent.length);
        sent.push(id);
        srs.recordWrongAnswerIntoSpacedRepetition('law-user-2', id, 'token-2', { storage, fetchImpl: server.fetchImpl });
        t.mock.timers.tick(budget.TIME_ATTACK_ANSWER_CYCLE_MS);
        await settle();
    }
    t.mock.timers.tick(budget.SRS_MISS_FLUSH_DELAY_MS);
    await settle();
    assert.ok(sent.length > LIMITS.write.max, `the minute holds ${sent.length} wrong answers, more than the ${LIMITS.write.max}-call cap`);
    assert.equal(server.calls.filter(c => c.status === 429).length, 0, 'no call was refused');
    assert.deepEqual(server.delivered().sort(), [...sent].sort(), 'every wrong answer reached the route exactly once');
    assert.ok(server.calls.length <= budget.SRS_MISS_POSTS_PER_WINDOW, `${server.calls.length} calls, ceiling ${budget.SRS_MISS_POSTS_PER_WINDOW}`);
    assert.ok(budget.SRS_MISS_POSTS_PER_WINDOW < budget.STUDY_SRS_POST_LIMIT.max, 'the route cap holds the batch ceiling plus the Study page\'s reviews and bookmarks');
});

test('a refused review-list call keeps its questions and offers them again after the wait the server names', async (t) => {
    t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
    const server = srsServer({ refuseFirst: 1, retryAfter: 45 });
    const ids = [uuid(3001), uuid(3002), uuid(3003)];
    for (const id of ids) srs.recordWrongAnswerIntoSpacedRepetition('law-user-3', id, 'token-3', { storage: memoryStorage(), fetchImpl: server.fetchImpl });
    t.mock.timers.tick(budget.SRS_MISS_FLUSH_DELAY_MS);
    await settle();
    assert.equal(server.calls.length, 1);
    assert.equal(srs.pendingSpacedRepetitionMissCount(), 3, 'the refused questions are still waiting');
    t.mock.timers.tick(44_000);
    await settle();
    assert.equal(server.calls.length, 1, 'nothing is sent again inside the wait the server named');
    t.mock.timers.tick(1_000);
    await settle();
    assert.equal(server.calls.length, 2);
    assert.deepEqual(server.calls[1].body.questionIds, ids, 'the same questions, in order');
    assert.equal(srs.pendingSpacedRepetitionMissCount(), 0);
});

test('leaving the page sends the waiting wrong answers at once, and a repeat miss is counted twice', async (t) => {
    t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
    const server = srsServer();
    const storage = memoryStorage();
    const [a, b] = [uuid(4001), uuid(4002)];
    for (const id of [a, b, a]) srs.recordWrongAnswerIntoSpacedRepetition('law-user-4', id, 'token-4', { storage, fetchImpl: server.fetchImpl });
    srs.flushSpacedRepetitionMisses({ leaving: true });
    await settle();
    assert.deepEqual(server.calls.map(c => c.body.questionIds), [[a, b], [a]], 'the route counts one miss per id per call, so the repeat goes in its own call');
    assert.ok(server.calls.every(c => c.keepalive), 'the calls are allowed to finish after the page is gone');
    assert.equal(srs.pendingSpacedRepetitionMissCount(), 0);
});

test('only the batching queue sends wrong answers, and the route takes the batch size the queue sends', () => {
    const source = read('src/lib/trivia/spacedRepetition.mjs');
    assert.equal(source.match(/action: 'seed_misses'/g)?.length, 1, 'one place builds a seed_misses call');
    assert.match(source, /window\.addEventListener\('pagehide', leave\)/);
    const routeBatch = Number(read('pages/api/trivia/study-srs.js').match(/const MAX_SEED_MISSES = (\d+);/)?.[1]);
    assert.equal(budget.SRS_MISS_BATCH_MAX, routeBatch, 'the queue sends at most what the route takes in one call');
    assert.match(read('pages/api/trivia/study-srs.js'), /req\.method === 'POST' \? STUDY_SRS_POST_LIMIT : LIMITS\.read/);
    for (const file of ['src/components/trivia/TimeAttackGame.jsx', 'src/components/trivia/TriviaGame.jsx',
        'src/components/trivia/StrategyTrivia.jsx', 'pages/hub/trivia/survival-game.js', 'pages/hub/trivia/mixed.js',
        'pages/hub/trivia/endless.js']) {
        const page = read(file);
        assert.match(page, /recordWrongAnswerIntoSpacedRepetition\(/, `${file} records misses through the queue`);
        assert.doesNotMatch(page, /seed_misses/, `${file} must not send its own seed_misses call`);
    }
});

// ── 2. Solo graded answers ──────────────────────────────────────────────────
test('the solo answer cap is computed from Time Attack\'s pacing and covers games replayed with no pause', () => {
    assert.equal(budget.TIME_ATTACK_ANSWER_CYCLE_MS, budget.TIME_ATTACK_REVEAL_MS + budget.TIME_ATTACK_TAP_GUARD_MS);
    assert.equal(budget.SOLO_ANSWER_LIMIT.max, budget.SOLO_ANSWER_PACE_CEILING + budget.SOLO_ANSWER_RETAP_ALLOWANCE);
    assert.equal(budget.SOLO_ANSWER_LIMIT.windowMs, WINDOW);

    // Independent count: three games back to back, an answer the instant each
    // tap is allowed and a server that answers in no time.
    const gameMs = budget.TIME_ATTACK_GAME_SECONDS * 1000;
    const stamps = [];
    for (let game = 0; game < 3; game++) {
        const start = game * gameMs;
        // The last answer may leave just as the clock runs out.
        for (let at = 0; at <= gameMs; at += budget.TIME_ATTACK_ANSWER_CYCLE_MS) stamps.push(start + at);
    }
    let busiest = 0;
    for (const from of stamps) busiest = Math.max(busiest, stamps.filter(s => s >= from && s < from + WINDOW).length);
    assert.ok(busiest > 60, `the page can send ${busiest} answers a minute, more than the old fixed 60`);
    assert.ok(busiest <= budget.SOLO_ANSWER_PACE_CEILING, `${busiest} answers must fit the computed ceiling ${budget.SOLO_ANSWER_PACE_CEILING}`);
});

test('Time Attack paces itself with the constants the cap was computed from', () => {
    const game = read('src/components/trivia/TimeAttackGame.jsx');
    assert.match(game, /const GAME_DURATION = TIME_ATTACK_GAME_SECONDS;/);
    assert.match(game, /const POST_ADVANCE_TAP_GUARD_MS = TIME_ATTACK_TAP_GUARD_MS;/);
    assert.match(game, /\}, TIME_ATTACK_REVEAL_MS\);/);
    assert.doesNotMatch(game, /safeSetTimeout\([\s\S]{0,4000}?\}, \d+\);\s*\/\/ Fast reveal/, 'the reveal delay must not be a bare number again');
    // No other solo surface advances faster than Time Attack.
    assert.match(read('src/components/trivia/TriviaGame.jsx'), /safeSetTimeout\(\(\) => advanceQuestion\(newAnswers\), 800\);/);
});

async function loadSessionAnswerRoute() {
    return loadRoute('pages/api/trivia/session-answer.js', {
        imports: {
            serverAuth: { getServerUserWithFallback: async () => ({ user: null, error: null }) },
            apiRateLimit: limiter,
            apiErrorHandler: { reportApiError() {} },
            supabaseServerClient: { createClient: () => ({ from() {}, rpc() {} }) },
            'tournament-lifecycle': { serviceClient: () => ({ from() {}, rpc() {} }) },
            pvpReleaseControl: pvpRelease,
            tournamentReleaseControl: tournamentRelease,
            awardResponsePolicy,
            requestBudget: budget,
            phase3Engine,
            strategyContextPolicy,
            communitySplitRemap,
        },
    });
}

test('the real answer route accepts every answer the fastest page can send and still refuses one more', async () => {
    const route = await loadSessionAnswerRoute();
    const req = caller('/api/trivia/session-answer', { method: 'POST' });
    for (let i = 1; i <= budget.SOLO_ANSWER_LIMIT.max; i++) {
        const res = fakeRes();
        await route.default(req, res);
        // The limiter let it through: the stubbed sign-in check answers next.
        assert.equal(res.statusCode, 401, `answer ${i} of ${budget.SOLO_ANSWER_LIMIT.max} must pass the cap`);
    }
    const over = fakeRes();
    await route.default(req, over);
    assert.equal(over.statusCode, 429, 'one answer over the computed cap is refused');
    assert.equal(over.body.error, 'Too many requests');
    assert.ok(Number(over.getHeader('retry-after')) > 0);
});

// ── 3. Nightly round play ───────────────────────────────────────────────────
test('the Nightly play cap is computed from what a round sends', () => {
    assert.equal(budget.NIGHTLY_QUESTIONS_PER_ROUND, currentRules('tournament.nightly').rules.match.questions);
    assert.equal(budget.NIGHTLY_PLAY_POSTS_PER_ROUND,
        budget.NIGHTLY_PLAY_POSTS_PER_ROUND_EDGE + budget.NIGHTLY_PLAY_POSTS_PER_QUESTION * budget.NIGHTLY_QUESTIONS_PER_ROUND);
    assert.equal(budget.NIGHTLY_PLAY_LIMIT.max,
        budget.NIGHTLY_ROUNDS_PER_WINDOW * budget.NIGHTLY_PLAY_POSTS_PER_ROUND + budget.NIGHTLY_PLAY_RECOVERY_ALLOWANCE);
    assert.ok(budget.NIGHTLY_PLAY_POSTS_PER_ROUND > LIMITS.write.max, 'one round alone is more than the generic write cap');
    assert.equal(nightlyPolicy.NIGHTLY_ACTIONS.play.limit, 'play');
    assert.equal(nightlyPolicy.NIGHTLY_ACTIONS.enter.limit, 'write', 'paying to enter keeps the generic write cap');

    // The page sends exactly the calls the budget counts.
    const page = read('pages/hub/trivia/tournaments.js');
    const playActions = new Set([...page.matchAll(/action: '(open|question|answer|finish|view)'/g)].map(m => m[1]));
    assert.deepEqual([...playActions].sort(), ['answer', 'finish', 'open', 'question', 'view']);
    assert.match(page, /const retryDelays = NIGHTLY_ANSWER_RETRY_DELAYS_MS;/);
});

async function loadNightlyApi() {
    const module = await loadRoute('src/lib/trivia/nightlyTournamentApiHandler.js', {
        imports: {
            serverAuth: { getServerUserWithFallback: async () => ({ user: null, error: null }) },
            apiRateLimit: limiter,
            requestBudget: budget,
            apiErrorHandler: { reportApiError() {} },
            tournamentReleaseControl: tournamentRelease,
            nightlyTournamentPolicy: nightlyPolicy,
            realtimeBroadcast: { emitTriviaRealtimeBroadcast: async () => {} },
            authCookieHelper,
        },
    });
    return module.createNightlyTournamentApi({
        serviceClient: () => ({ rpc: async () => ({ data: null, error: null }) }),
        env: { [tournamentRelease.TRIVIA_TOURNAMENT_RELEASE_ENV]: 'true' },
    });
}

test('the real Nightly route accepts two fast rounds of play calls and still refuses one more', async () => {
    const api = await loadNightlyApi();
    const play = caller('/api/trivia/nightly/play', { method: 'POST', query: { action: 'play' } });
    for (let i = 1; i <= budget.NIGHTLY_PLAY_LIMIT.max; i++) {
        const res = fakeRes();
        await api(play, res);
        assert.equal(res.statusCode, 401, `play call ${i} of ${budget.NIGHTLY_PLAY_LIMIT.max} must pass the cap`);
    }
    const over = fakeRes();
    await api(play, over);
    assert.equal(over.statusCode, 429, 'one play call over the computed cap is refused');
    assert.equal(over.body.error, 'Too many requests');

    const enter = caller('/api/trivia/nightly/enter', { method: 'POST', query: { action: 'enter' } });
    for (let i = 1; i <= LIMITS.write.max; i++) {
        const res = fakeRes();
        await api(enter, res);
        assert.equal(res.statusCode, 401, `entry call ${i}`);
    }
    const overEnter = fakeRes();
    await api(enter, overEnter);
    assert.equal(overEnter.statusCode, 429, 'entry is still held to the generic write cap');
});

// ── 4. Nightly live reloads share one gate ──────────────────────────────────
function fakeClock() {
    let now = 0;
    let seq = 0;
    const timers = new Map();
    return {
        now: () => now,
        setTimer: (fn, ms) => { const id = ++seq; timers.set(id, { at: now + Math.max(0, ms), fn }); return id; },
        clearTimer: id => { timers.delete(id); },
        advanceTo(target) {
            for (;;) {
                const due = [...timers.entries()].filter(([, timer]) => timer.at <= target).sort((x, y) => x[1].at - y[1].at)[0];
                if (!due) break;
                timers.delete(due[0]);
                now = due[1].at;
                due[1].fn();
            }
            now = target;
        },
    };
}

test('a storm of pushes on top of the fastest poll stays under the bracket read cap, and the cap still refuses', () => {
    assert.equal(budget.NIGHTLY_LIVE_RELOAD_MIN_INTERVAL_MS, Math.round(budget.NIGHTLY_FASTEST_POLL_MS * (1 - DEFAULT_POLL_JITTER_RATIO)));
    // The gap is the shortest delay the page's own poll can ever wait.
    const states = [null, 'registration', 'held', 'live', 'settling', 'settled', 'cancelled'];
    for (const state of states) for (const activeRun of [true, false]) for (const startsAt of [null, new Date(60_000).toISOString()]) {
        for (const delay of [tournamentPollDelay, tournamentConnectedPollDelay]) {
            const base = delay({ state, activeRun, startsAt, nowMs: 0 });
            assert.ok(base >= budget.NIGHTLY_FASTEST_POLL_MS, `${state}/${activeRun}: poll ${base} ms is faster than the budget assumes`);
            assert.ok(computeJitteredPollDelay(base, { randomFn: () => 0 }) >= budget.NIGHTLY_LIVE_RELOAD_MIN_INTERVAL_MS);
        }
    }

    const clock = fakeClock();
    const gate = budget.createReloadGate({ minIntervalMs: budget.NIGHTLY_LIVE_RELOAD_MIN_INTERVAL_MS, ...clock });
    const reloads = [];
    const pollGap = computeJitteredPollDelay(budget.NIGHTLY_FASTEST_POLL_MS, { randomFn: () => 0 });
    let nextPoll = pollGap;
    let pushes = 0;
    // A push every 500 ms (each one past the 450 ms debounce) for a minute,
    // while the poll runs at its fastest. Without the gate: 120 push reloads.
    for (let at = 0; at < WINDOW; at += 100) {
        clock.advanceTo(at);
        if (at % 500 === 0) { pushes += 1; gate.request(() => reloads.push({ at: clock.now(), by: 'push' })); }
        if (at >= nextPoll) {
            if (gate.claim()) { reloads.push({ at: clock.now(), by: 'poll' }); nextPoll = at + pollGap; }
            else nextPoll = at + gate.msUntilAllowed();
        }
    }
    assert.equal(pushes, 120);
    assert.ok(reloads.length <= budget.NIGHTLY_LIVE_RELOADS_PER_WINDOW, `${reloads.length} reloads, ceiling ${budget.NIGHTLY_LIVE_RELOADS_PER_WINDOW}`);
    for (let i = 1; i < reloads.length; i++) {
        assert.ok(reloads[i].at - reloads[i - 1].at >= budget.NIGHTLY_LIVE_RELOAD_MIN_INTERVAL_MS, 'two reloads are never closer than the gate allows');
    }
    assert.ok(reloads.some(r => r.by === 'push'), 'pushes still reload the page');
    clock.advanceTo(WINDOW + budget.NIGHTLY_LIVE_RELOAD_MIN_INTERVAL_MS);
    assert.equal(gate.hasPending(), false, 'the last push is not dropped: its reload runs once the gap has passed');

    assert.equal(budget.NIGHTLY_BRACKET_AUTOMATIC_CEILING, budget.NIGHTLY_LIVE_RELOADS_PER_WINDOW * budget.NIGHTLY_BRACKET_GETS_PER_RELOAD);
    const total = budget.NIGHTLY_BRACKET_AUTOMATIC_CEILING + budget.NIGHTLY_BRACKET_DIRECT_READ_ALLOWANCE;
    assert.ok(total <= LIMITS.read.max, `${total} bracket reads a minute must fit the ${LIMITS.read.max} read cap`);
    assert.equal(nightlyPolicy.NIGHTLY_ACTIONS.bracket.limit, 'read');

    // The same reads against the real limiter: every one passes, and the cap is still there.
    const req = caller('/api/trivia/nightly/bracket', { method: 'GET' });
    for (let i = 0; i < total; i++) assert.equal(limiter.rateLimit(req, { ...LIMITS.read, scope: 'trivia-nightly-read' }).ok, true, `bracket read ${i + 1}`);
    for (let i = total; i < LIMITS.read.max; i++) limiter.rateLimit(req, { ...LIMITS.read, scope: 'trivia-nightly-read' });
    assert.equal(limiter.rateLimit(req, { ...LIMITS.read, scope: 'trivia-nightly-read' }).ok, false, 'one read over the cap is refused');
});

test('the Nightly page sends its poll and its push reloads through the one gate', () => {
    const page = read('pages/hub/trivia/tournaments.js');
    assert.match(page, /createReloadGate\(\{ minIntervalMs: NIGHTLY_LIVE_RELOAD_MIN_INTERVAL_MS \}\)/);
    const push = page.slice(page.indexOf('const handleRealtimePush = useCallback('), page.indexOf('const realtimeSync = useTriviaRealtimeSync('));
    assert.match(push, /liveReloadGateRef\.current\.request\(\(\) => runPushReloadRef\.current\(\)\);/);
    assert.doesNotMatch(push, /load(Core|Bracket|Field|SpectatorMatchups)\(/, 'a push must not reload on its own, outside the gate');
    const poll = page.slice(page.indexOf('const poll = async () => {'), page.indexOf('timer = window.setTimeout(poll, computeJitteredPollDelay(delay));'));
    assert.ok(poll.indexOf('liveReloadGateRef.current.claim()') > 0 && poll.indexOf('liveReloadGateRef.current.claim()') < poll.indexOf('await loadCore('),
        'the poll claims the gate before it reads anything');
    // Three bracket reads per reload at most: the page on screen and two featured rounds.
    assert.equal(page.match(/nightlyRequest\('bracket'/g).length, 3, 'a new bracket read needs a place in the budget (the third is Find Me, a direct read)');
    assert.match(page, /new Set\(\[finalRound, semiRound\]/);
    assert.match(read('src/components/trivia/tournaments/tournamentModel.mjs'), /if \(activeRun\) return NIGHTLY_FASTEST_POLL_MS;/);
});
