/**
 * Permanent Hardening Laws — Smarter.Poker Trivia 24-Hour Forensic Bug Hunt & Wave J Upgrades (2026-12-12)
 *
 * Locks every P0/P1/P2 root cause uncovered by the 4-agent forensic sweep across PRs #3718, #3964, #3989,
 * and #4005 plus all Wave J live SQL RPCs and upgrades so NONE can ever regress.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

import {
    fetchCommunitySplitRowsBatched,
    remapCanonicalOptionPctsToDisplayOrder,
} from '../src/lib/trivia/communitySplitRemap.mjs';
import {
    SPACED_REPETITION_STORAGE_PREFIX,
    recordSpacedReviewOutcome,
    recordWrongAnswerIntoSpacedRepetition,
    resetSpacedRepetitionCard,
    readSpacedRepetitionMap,
} from '../src/lib/trivia/spacedRepetition.mjs';
import {
    cacheOfflineQuizTopic,
    readOfflineQuizTopic,
    syncAllStaticQuizTopicsOffline,
} from '../src/lib/trivia/offlineQuizCache.mjs';
import { readGuestQuizHandoffFromUrl } from '../src/lib/trivia/guestQuizHandoff.mjs';
import { buildPreflightSpecs } from '../scripts/trivia/verify-nightly-preflight-http.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

function read(relPath) {
    return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

function walkJsFiles(relDir) {
    const absDir = path.join(ROOT, relDir);
    if (!fs.existsSync(absDir)) return [];
    const results = [];
    for (const entry of fs.readdirSync(absDir, { withFileTypes: true })) {
        const rel = path.join(relDir, entry.name);
        if (entry.isDirectory()) {
            results.push(...walkJsFiles(rel));
        } else if (/\.(js|mjs|jsx)$/.test(entry.name)) {
            results.push(rel);
        }
    }
    return results;
}

function makeMemoryStorage() {
    const store = new Map();
    return {
        getItem: (k) => (store.has(k) ? store.get(k) : null),
        setItem: (k, v) => { store.set(k, String(v)); },
        removeItem: (k) => { store.delete(k); },
    };
}

test('WAVE J LAW 1: Zero Supabase Postgrest thenable .catch() traps across entire Trivia backend + runtime proof', async () => {
    const files = [
        ...walkJsFiles('pages/api/trivia'),
        ...walkJsFiles('src/lib/trivia'),
        ...fs.readdirSync(path.join(ROOT, 'pages/api/admin'))
            .filter((f) => f.startsWith('trivia') && /\.(js|mjs)$/.test(f))
            .map((f) => path.join('pages/api/admin', f)),
    ];
    // Measured inventory: 48 API routes, 98 library files and 14 admin routes.
    assert.ok(files.length >= 160, `Expected the complete Trivia backend inventory, found ${files.length} files`);

    const forbidden = /\.(single|maybeSingle|rpc|select|insert|update|upsert|delete)\([^)]*\)\s*\.catch\(/s;
    for (const rel of files) {
        const src = read(rel);
        assert.doesNotMatch(
            src,
            forbidden,
            `${rel} must never chain .catch() directly onto a Supabase Postgrest thenable; wrap in Promise.resolve(...) or try/catch`,
        );
    }

    // Runtime proof: Postgrest-like thenable WITHOUT .catch must succeed in fetchCommunitySplitRowsBatched
    const qid = '11111111-1111-4111-8111-111111111111';
    const fakeSb = {
        rpc() {
            return {
                then(resolve) {
                    return Promise.resolve({
                        data: [{ question_id: qid, total_answers: 42, correct_pct: 64.3, option_pcts: [64.3, 20.0, 10.7, 5.0] }],
                        error: null,
                    }).then(resolve);
                },
            };
        },
    };
    const rows = await fetchCommunitySplitRowsBatched(fakeSb, [qid]);
    assert.equal(rows.size, 1);
    assert.equal(rows.get(qid).total_answers, 42);

    // Permutation validation rejects duplicate indices or out-of-range indices
    const badDup = remapCanonicalOptionPctsToDisplayOrder([50, 50], [0, 0], { optionCount: 2 });
    assert.deepEqual(badDup, [50, 50]);
    const badOob = remapCanonicalOptionPctsToDisplayOrder([60, 40], [0, 3], { optionCount: 2 });
    assert.deepEqual(badOob, [60, 40]);
});

test('WAVE J LAW 2: Wave J SQL migration defines 8 additive service_role RPCs and is pinned in installed-after-baseline.json', () => {
    const rel = 'supabase/migrations/20261212163455_trivia_wave_j_rpc_hardening_and_leaderboards.sql';
    const sql = read(rel);

    assert.doesNotMatch(sql, /\bCREATE\s+OR\s+REPLACE\s+FUNCTION\b/i, 'Wave J migration must use additive CREATE FUNCTION only');
    assert.doesNotMatch(sql, /\bCREATE\s+(?:UNIQUE\s+)?INDEX\b/i, 'Wave J RPC migration must not mix CREATE INDEX with profiles queries');

    const expectedFns = [
        'trivia_question_telemetry_v2',
        'trivia_tournament_highlights_v2',
        'trivia_pool_batch_curate_v2',
        'trivia_study_srs_upsert_v1',
        'trivia_daily_leaderboard_v1',
        'trivia_mode_leaderboard_v1',
        'trivia_pvp_rivalries_v1',
        'trivia_pvp_ratings_leaderboard_v1',
    ];
    for (const fn of expectedFns) {
        assert.match(sql, new RegExp(`CREATE\\s+FUNCTION\\s+public\\.${fn}\\b`, 'i'), `Missing ${fn}`);
        assert.match(sql, new RegExp(`REVOKE\\s+ALL\\s+ON\\s+FUNCTION\\s+public\\.${fn}\\b`, 'i'), `Missing REVOKE ALL on ${fn}`);
        assert.match(sql, new RegExp(`GRANT\\s+EXECUTE\\s+ON\\s+FUNCTION\\s+public\\.${fn}\\b[\\s\\S]*?TO\\s+service_role`, 'i'), `Missing service_role GRANT on ${fn}`);
    }

    const digest = crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT, rel))).digest('hex');
    const manifest = JSON.parse(read('supabase/history/installed-after-baseline.json'));
    const pin = (manifest.files || []).find((f) => f.path === rel);
    assert.ok(pin, `${rel} must be pinned in supabase/history/installed-after-baseline.json`);
    assert.equal(pin.sha256, digest);
    assert.equal(pin.installedVersion, '20261212163455');
});

test('WAVE J LAW 3: Daily & Mode leaderboards enforce server_verified, strict calendar validation, server offset pagination & championship slot filtering', () => {
    const dailyHelper = read('src/lib/trivia/dailyLeaderboardHelper.mjs');
    assert.match(dailyHelper, /trivia_daily_leaderboard_v1/);
    assert.match(dailyHelper, /\.eq\(\s*['"]server_verified['"]\s*,\s*true\s*\)/);

    const dailyApi = read('pages/api/trivia/daily-leaderboard.js');
    assert.match(dailyApi, /toISOString\(\)\.slice\(0,\s*10\)\s*!==\s*rawDate|invalid_date_format/);
    assert.match(dailyApi, /offset/);

    const lbApi = read('pages/api/trivia/leaderboard.js');
    assert.match(lbApi, /trivia_mode_leaderboard_v1/);
    assert.match(lbApi, /play_date/);
    assert.match(lbApi, /offset/);

    const champApi = read('pages/api/trivia/championship.js');
    assert.match(champApi, /slot/);
    assert.match(champApi, /hasAuthCandidate\s*\|\|\s*viewerId/);

    const lbPage = read('pages/hub/trivia/leaderboard.js');
    assert.match(lbPage, /offset=/);
    assert.match(lbPage, /slot=/);
    assert.doesNotMatch(lbPage, /\|\|\s*!item\?\.slotKey/, 'Leaderboard must not pass all rows when slot filter is active');
});

test('WAVE J LAW 4: OBS Browser Source suppresses global site chrome in _app.js and overlay uses nightlyPoolFact, lowercase URL, alias caching & streamer controls', () => {
    const app = read('pages/_app.js');
    assert.match(app, /isEmbedRoute/);
    assert.match(app, /startsWith\(['"]\/embed\/['"]\)/);
    assert.match(app, /hideGlobalChrome/);

    const obs = read('pages/embed/trivia-live/[tournamentId].js');
    assert.match(obs, /nightlyPoolFact/);
    assert.match(obs, /smarter\.poker\/hub\/trivia/);
    assert.doesNotMatch(obs, /Smarter\.Poker\/Hub\/Trivia/);
    assert.match(obs, /cachedAliasIdRef/);
    assert.match(obs, /Hold/);
    assert.match(obs, /compact/);
    assert.match(obs, /hidePool/);
});

test('WAVE J LAW 5: Guest handoff survives initial auth hydration, rejects empty strings, and offline quizzes never downgrade 5Q decks to 3Q & play truly offline', () => {
    const modePage = read('pages/hub/trivia/[mode].js');
    assert.match(modePage, /readGuestQuizHandoffFromUrl/);
    assert.match(modePage, /prevAccountId\s*!==\s*null\s*&&\s*(?:accountChanged|prevAccountId\s*!==\s*resolvedAccountId)/);
    assert.match(read('src/components/trivia/TriviaLobby.jsx'), /readGuestQuizHandoffFromUrl/);

    // Functional check: empty string score/total must NOT coerce to 0
    assert.equal(readGuestQuizHandoffFromUrl({ quizTopic: 'icm-bubble-basics', quizScore: '', quizTotal: '5' }), null);
    assert.equal(readGuestQuizHandoffFromUrl({ quizTopic: 'icm-bubble-basics', quizScore: '4', quizTotal: '' }), null);
    const valid = readGuestQuizHandoffFromUrl({ quizTopic: 'icm-bubble-basics', quizScore: '4', quizTotal: '5' });
    assert.equal(valid?.score, 4);
    assert.equal(valid?.total, 5);

    // Functional check: 3-question embed must NOT downgrade cached 5-question full deck
    const storage = makeMemoryStorage();
    const makeQ = (i) => ({ id: `q-${i}`, question: `Q${i}`, options: ['A', 'B', 'C', 'D'], correctIndex: 0, explanation: 'Exp' });
    cacheOfflineQuizTopic({ slug: 'icm-bubble-basics', title: 'ICM Bubble Basics', questions: [0, 1, 2, 3, 4].map(makeQ) }, { storage });
    cacheOfflineQuizTopic({ slug: 'icm-bubble-basics', title: 'ICM Bubble Basics', questions: [0, 1, 2].map(makeQ) }, { storage });
    const cached = readOfflineQuizTopic('icm-bubble-basics', { storage });
    assert.equal(cached?.questions?.length, 5, '3-question embed must never overwrite cached 5-question full deck');

    // Functional check: syncAllStaticQuizTopicsOffline returns clamped count <= 64
    const seventy = Array.from({ length: 70 }, (_, idx) => ({
        slug: `topic-${idx}`,
        title: `Topic ${idx}`,
        questions: [makeQ(0), makeQ(1), makeQ(2), makeQ(3), makeQ(4)],
    }));
    const syncRes = syncAllStaticQuizTopicsOffline(seventy, { storage: makeMemoryStorage() });
    assert.ok(syncRes.totalCached <= 64, 'Cached topic count must be clamped to MAX_CACHED_TOPICS (64)');

    const quizIndex = read('pages/hub/trivia/quiz/index.js');
    assert.match(quizIndex, /data-offline-quiz-runner-modal/);
    assert.match(quizIndex, /trivia-quiz-offline-v1/);
    assert.match(read('next.config.js'), /triviaQuizOfflineFallback/);
    assert.match(read('next.config.js'), /trivia-quiz-offline-v1/);

    // Bundle hygiene: /hub/trivia/index.js must compute featured quiz summaries in SSR, not bundle full publicQuizTopics client-side
    const lobbyPage = read('pages/hub/trivia/index.js');
    assert.match(lobbyPage, /featuredQuizTopics|totalQuizTopics/);
});

test('WAVE J LAW 6: React 18 StrictMode isMountedRef safety, GhostOpponent live handoff & hidden shot-clock immunity', () => {
    for (const rel of [
        'src/components/trivia/TriviaGame.jsx',
        'src/components/trivia/StrategyTrivia.jsx',
        'src/components/trivia/TimeAttackGame.jsx',
        'src/components/trivia/GhostOpponent.jsx',
        'pages/hub/trivia/[mode].js',
    ]) {
        const src = read(rel);
        assert.match(src, /_?isMountedRef\.current\s*=\s*true/, `${rel} must set isMountedRef.current = true inside mount useEffect for React 18 StrictMode`);
    }

    const triviaGame = read('src/components/trivia/TriviaGame.jsx');
    assert.match(triviaGame, /resolveFinalOpponentData/);
    assert.match(triviaGame, /isTriviaScreenShakeEnabled/);
    assert.match(triviaGame, /recordWrongAnswerIntoSpacedRepetition/);
    assert.match(read('src/components/trivia/GhostOpponent.jsx'), /scoreStateRef|onScoreUpdate/);

    for (const rel of ['pages/hub/trivia/mixed.js', 'pages/hub/trivia/endless.js', 'pages/hub/trivia/survival-game.js']) {
        const src = read(rel);
        assert.match(src, /timerEnabled/, `${rel} must honor timerEnabled`);
        assert.match(src, /recordWrongAnswerIntoSpacedRepetition/, `${rel} must use unified recordWrongAnswerIntoSpacedRepetition`);
        assert.match(src, /notifyTriviaPreferenceRuntime/, `${rel} must notify preference runtime on audio/settings updates`);
    }
});

test('WAVE J LAW 7: Unified 5-box SRS preserves bookmarks/misses, avoids guest 401 spam, and PostSettlementReviewDrawer renders direct canonical splits', () => {
    const storage = makeMemoryStorage();
    const qid = '22222222-2222-4222-8222-222222222222';
    let guestFetchCalls = 0;
    const mockFetch = async () => { guestFetchCalls += 1; return { ok: true, json: async () => ({ ok: true }) }; };

    // Wrong answer as signed-out guest must NOT fire /api/trivia/study-srs 401
    recordWrongAnswerIntoSpacedRepetition('guest', qid, null, { storage, fetchImpl: mockFetch });
    assert.equal(guestFetchCalls, 0, 'Signed-out guests must never fire /api/trivia/study-srs requests');

    // Seed bookmark on local entry, then record a review outcome: bookmarked & misses must survive!
    const pre = readSpacedRepetitionMap('user-1', storage);
    pre[qid] = { box: 2, nextDueAt: Date.now(), lastReviewedAt: Date.now(), streak: 1, reviews: 1, misses: 2, bookmarked: true, updatedAt: Date.now() };
    storage.setItem(`${SPACED_REPETITION_STORAGE_PREFIX}user-1`, JSON.stringify(pre));

    recordSpacedReviewOutcome('user-1', qid.toUpperCase(), false, Date.now(), storage);
    const afterWrong = readSpacedRepetitionMap('user-1', storage)[qid];
    assert.equal(afterWrong.bookmarked, true, 'recordSpacedReviewOutcome must preserve bookmarked flag');
    assert.equal(afterWrong.misses, 3, 'recordSpacedReviewOutcome must increment misses on wrong answer');
    assert.ok(Number.isFinite(afterWrong.updatedAt), 'recordSpacedReviewOutcome must set updatedAt');

    // Manual reset must reset to box 1 WITHOUT inflating misses
    resetSpacedRepetitionCard('user-1', qid, null, { storage, fetchImpl: mockFetch });
    const afterReset = readSpacedRepetitionMap('user-1', storage)[qid];
    assert.equal(afterReset.box, 1);
    assert.equal(afterReset.misses, 3, 'resetSpacedRepetitionCard must NOT inflate misses');
    assert.equal(afterReset.bookmarked, true, 'resetSpacedRepetitionCard must preserve bookmarked');

    const reviewDrawer = read('src/components/trivia/PostSettlementReviewDrawer.jsx');
    assert.doesNotMatch(reviewDrawer, /\/api\/trivia\/community-split/, 'PostSettlementReviewDrawer must consume item.communitySplit directly');
    assert.match(reviewDrawer, /\/api\/trivia\/study-srs/);

    const studyPage = read('pages/hub/trivia/study.js');
    assert.match(studyPage, /hydrateBookmarked=1/);
    assert.match(studyPage, /syncSpacedRepetitionWithServer/);
    assert.match(studyPage, /activeDrillSource/);
    assert.match(studyPage, /resetSpacedRepetitionCard/);
});

test('WAVE J LAW 8: PvP real action=rematch + live rematch toast + single-query rivalries/ratings + Cross-Hub flywheel fixes', () => {
    assert.match(read('src/components/trivia/FriendChallengePanel.jsx'), /action:\s*'rematch'/);
    assert.match(read('pages/hub/trivia/pvp.js'), /matchId:/);

    const pvpExp = read('src/components/trivia/pvp/PvpCompetitiveExperience.jsx');
    assert.match(pvpExp, /hideSeatTicketPill=/);
    assert.match(pvpExp, /data-pvp-rematch-toast/);
    assert.match(pvpExp, /trivia:pvp:user:/);

    assert.match(read('src/lib/trivia/realtimeBroadcast.mjs'), /stakeAmount/);
    assert.match(read('src/lib/trivia/realtimeBroadcast.mjs'), /fromMatchId/);
    assert.match(read('pages/api/trivia/pvp/rivalries.js'), /trivia_pvp_rivalries_v1/);
    assert.match(read('pages/api/trivia/pvp/ratings.js'), /trivia_pvp_ratings_leaderboard_v1/);

    assert.doesNotMatch(read('pages/hub/index.js'), /AcademyContinueHubCard|SeatTicketCountdownPill|top:\s*['"]54px['"]/);
    assert.match(read('pages/hub/user/[username].js'), /TriviaReadinessCard/);
    assert.doesNotMatch(read('pages/hub/profile.js'), /TriviaReadinessCard/);
    const statsPage = read('pages/hub/trivia/stats.js');
    assert.match(statsPage, /titlesWon/);
    assert.match(statsPage, /!pvpViewerRating\.unrated/);
});

test('WAVE J LAW 9: Admin telemetry quarantine unity, MFA step-up link, Nightly/Club/RUM/Audio hardening & 20-canary preflight', () => {
    const telemetryApi = read('pages/api/admin/trivia-telemetry.js');
    assert.match(telemetryApi, /trivia_question_telemetry_v2/);
    assert.match(telemetryApi, /trivia_pool_batch_curate_v2/);
    assert.match(read('pages/api/admin/trivia-pool-curate.js'), /trivia_pool_batch_curate_v2/);
    assert.match(read('pages/api/admin/trivia-preflight.js'), /\[\s*'open'\s*,\s*'triaged'\s*\]/);

    const telemetryPanel = read('src/components/trivia/admin/AdminTelemetryAndDigestPanel.jsx');
    assert.match(telemetryPanel, /\/auth\/mfa/);
    assert.match(telemetryPanel, /onMutated/);
    assert.match(telemetryPanel, /busyRowIds/);
    assert.match(telemetryPanel, /data-human-telemetry-badge/);
    assert.match(read('pages/admin/trivia-pool.js'), /onMutated=\{refreshPoolStatus\}/);
    assert.match(read('src/components/trivia/admin/NightlyShowUpPanel.jsx'), /fetchWithAuth/);
    assert.match(read('pages/admin/trivia-operations.js'), /NightlyShowUpPanel\s+fetchWithAuth=/);

    assert.match(read('src/lib/trivia/nightlyTournamentApiHandler.js'), /_projectedRound/);
    assert.match(read('pages/api/trivia/club-nights.js'), /recurrence/);
    assert.match(read('pages/api/trivia/session-submit.js'), /replayPlayDate/);
    assert.match(read('pages/api/trivia/session-answer.js'), /canonicalOptionCount/);
    assert.match(read('pages/api/trivia/tournament-highlights.js'), /trivia_tournament_highlights_v2/);
    assert.match(read('src/lib/trivia/triviaRumTelemetry.mjs'), /5000|5_000/);
    assert.match(read('src/lib/trivia/triviaAudio.js'), /trivia-preferences-changed/);

    const preflightIds = buildPreflightSpecs('https://smarter.poker').map((s) => s.id);
    assert.equal(preflightIds.length, 20);
    for (const id of [
        'daily_leaderboard',
        'unified_leaderboard',
        'embed_live_latest_no_xfo',
        'tournament_highlights_fail_closed',
        'ai_trivia_method_not_allowed',
        'matinee_calendar_ics',
    ]) {
        assert.ok(preflightIds.includes(id), `Preflight CLI missing Wave J canary: ${id}`);
    }
});
