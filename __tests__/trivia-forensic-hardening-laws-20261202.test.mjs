/**
 * Trivia Forensic Hardening Laws (2026-12-02)
 *
 * Permanent anti-regression suite locking in every root-cause fix discovered
 * during the full-stack forensic sweep across Trivia APIs, Ops Watchdog,
 * Gameplay/Audio/Keyboard/Timers, Account Isolation, SEO Quizzes, and Admin Pool.
 *
 * Executed in CI via __tests__/_test-guards-exist.test.mjs.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
    buildPostNightlyScorecard,
    evaluateNightlyPreflight,
    summarizeHorseRealismAndFunnel,
} from '../src/lib/trivia/opsWatchdogModel.mjs';
import {
    buildTriviaResultCardUrl,
    sanitizeCardFilenameBase,
} from '../src/lib/trivia/resultCardDownload.mjs';
import { listPublicQuizTopics, getPublicQuizTopic } from '../src/lib/trivia/publicQuizTopics.mjs';
import { nightlyErrorStatus } from '../src/lib/trivia/nightlyTournamentPolicy.mjs';
import { buildRoundQuestionRows } from '../src/components/trivia/tournaments/roundQuestionRecapModel.mjs';
import { buildTriviaIndexNowPaths } from '../scripts/seo/ping-indexnow.mjs';

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8');

test('FORENSIC LAW 1: Ops Watchdog unwraps real schedule/poolHealth/treasury DTOs and counts PvP complete as settled', () => {
    // 1. Real RPC shape: scheduleData.instances + poolHealthData.metrics + tournament_256 object { supports: false }
    const failCard = buildPostNightlyScorecard(
        {
            instances: [
                {
                    tournamentId: '11111111-1111-4111-8111-111111111111',
                    localDate: '2026-12-02',
                    state: 'settled',
                    startsAt: '2026-12-02T02:00:00.000Z',
                    estimatedPrizePool: 23040,
                },
            ],
        },
        {
            metrics: {
                repeat_rate_7d: null, // missing must stay null (never coerced to 0)
                tournament_256: { supports: false, shortfall: 12 },
            },
        },
    );
    assert.equal(failCard.latestSettled.id, '11111111-1111-4111-8111-111111111111');
    assert.equal(failCard.latestSettled.prizePool, 23040);
    assert.equal(failCard.poolHealth.tournament256Ready, false, 'object { supports: false } must evaluate to false, never Boolean(obj)===true');
    assert.equal(failCard.poolHealth.repeatRate7d, null, 'null repeat_rate_7d must stay null');

    // 2. Healthy RPC shape
    const okCard = buildPostNightlyScorecard(
        {
            instances: [{ tournamentId: '22222222-2222-4222-8222-222222222222', localDate: '2026-12-02', state: 'settled', estimatedPrizePool: 23040 }],
        },
        {
            metrics: {
                repeat_rate_7d: 0.005,
                tournament_256: { supports: true },
            },
        },
    );
    assert.equal(okCard.poolHealth.tournament256Ready, true);
    assert.equal(okCard.poolHealth.repeatRate7d, 0.005);

    // 3. Preflight must fail closed on null treasury_balance (never Number(null) === 0)
    const preflightNull = evaluateNightlyPreflight({
        scorecard: failCard,
        ledgerHealthData: { treasury_balance: null, treasury_floor: 14000 },
        pushOutbox: { status: 'healthy', failed: 0, stalePending: 0 },
    });
    assert.equal(preflightNull.ready, false);
    assert.equal(preflightNull.treasuryBalance, null);
    const treasuryCheck = preflightNull.checks.find((c) => c.id === 'treasury_healthy');
    assert.equal(treasuryCheck?.passed, false);

    // 4. PvP 'complete' terminal status counts as settled in horse realism & funnel
    const funnel = summarizeHorseRealismAndFunnel({
        pvpMatches7d: [
            { status: 'complete', player1_id: 'u1', player2_id: 'h1', winner_id: 'u1' },
            { status: 'settled', player1_id: 'u1', player2_id: 'h1', winner_id: 'h1' },
            { status: 'in_progress', player1_id: 'u1', player2_id: 'h1' },
        ],
        profileMap: new Map([['u1', { is_horse: false }], ['h1', { is_horse: true }]]),
    });
    assert.equal(funnel.horseRealism.humanVsHorseSettled7d, 2, 'both complete and settled count as settled PvP matches');
    assert.equal(funnel.horseRealism.humanWinsVsHorse7d, 1);

    // 5. trivia-ops-watchdog.js: 503 on opErr, Daily horse classification, no 200-user cap, degraded telemetry
    const watchdogApi = read('pages/api/admin/trivia-ops-watchdog.js');
    assert.match(watchdogApi, /return 'unavailable'/, 'resolveAdminAccess must return unavailable on opErr');
    assert.match(watchdogApi, /access === 'unavailable'[\s\S]{0,120}status\(503\)/);
    assert.match(watchdogApi, /dailyScores7dRes[\s\S]{0,400}profileIdsSet\.add/, 'Daily scores user_ids must enter horse profile lookup');
    assert.doesNotMatch(watchdogApi, /slice\(0,\s*200\)/, 'must not truncate profile horse classification at 200 users');
    assert.match(watchdogApi, /sourceErrors/);
    assert.match(watchdogApi, /degraded:\s*sourceErrors\.length > 0/);
});

test('FORENSIC LAW 2: integrity-signal enforces session existence/ownership and pvp/ratings never caches 5xx', () => {
    const integrity = read('pages/api/trivia/integrity-signal.js');
    assert.match(integrity, /from\('trivia_sessions'\)/);
    assert.match(integrity, /session_not_found/);
    assert.match(integrity, /session_owner_mismatch/);
    const lookupIdx = integrity.indexOf("from('trivia_sessions')");
    const rpcIdx = integrity.indexOf("rpc('trivia_record_integrity_signal_v1'");
    assert.ok(lookupIdx > 0 && rpcIdx > lookupIdx, 'session ownership check must run before recording integrity signal');

    const ratings = read('pages/api/trivia/pvp/ratings.js');
    const privateCacheIdx = ratings.indexOf("'private, no-store, max-age=0'");
    const publicCacheIdx = ratings.indexOf("'public, s-maxage=30, stale-while-revalidate=60'");
    const profilesErrIdx = ratings.indexOf('if (profilesErr)');
    assert.ok(privateCacheIdx > 0 && publicCacheIdx > privateCacheIdx, 'default Cache-Control must be private no-store; public s-maxage only on verified 200');
    assert.ok(profilesErrIdx > 0 && publicCacheIdx > profilesErrIdx, 'profilesErr must be checked and return 503 before setting public Cache-Control');
});

test('FORENSIC LAW 3: All 8 Trivia/Admin routes wrap auth/operator checks in try/catch and guard headersSent', () => {
    const routes = [
        { file: 'pages/api/trivia/achievements.js', call: 'getServerUserWithFallback' },
        { file: 'pages/api/trivia/streak-freeze.js', call: 'getServerUserWithFallback' },
        { file: 'pages/api/trivia/study-misses.js', call: 'getServerUserWithFallback' },
        { file: 'pages/api/trivia/session-review.js', call: 'getServerUserWithFallback' },
        { file: 'pages/api/trivia/club-nights.js', call: 'getServerUserWithFallback' },
        { file: 'pages/api/admin/trivia-integrity.js', call: 'requireTriviaOperator' },
        { file: 'pages/api/admin/trivia-operations.js', call: 'requireTriviaOperator' },
        { file: 'pages/api/admin/trivia-pool-curate.js', call: 'requireTriviaOperator' },
    ];
    for (const { file, call } of routes) {
        const src = read(file);
        // Admin routes are exported through withAdminSecondFactor (2026-12-08), so the
        // handler is a named function there; the body checks below are unchanged.
        const handlerIdx = src.search(/(?:export default )?async function handler\b/);
        assert.ok(handlerIdx > 0, `${file} must export handler`);
        const body = src.slice(handlerIdx);
        const tryIdx = body.indexOf('try {');
        const callIdx = body.indexOf(`await ${call}(`);
        assert.ok(tryIdx >= 0 && callIdx > tryIdx, `${file}: await ${call}(...) must execute inside try { ... }`);
        assert.match(body, /!res\.headersSent/, `${file}: catch must guard !res.headersSent`);
    }
    assert.doesNotMatch(read('pages/api/trivia/club-nights.js'), /MAX_ELAPSED_MS/, 'unused MAX_ELAPSED_MS removed');
});

test('FORENSIC LAW 4: Admin bootstrap/pool-status enforce HTTP methods, zero hardcoded Supabase URLs, and fail-closed counts', () => {
    for (const file of ['pages/api/admin/trivia-bootstrap.js', 'pages/api/admin/trivia-bootstrap-strategy.js']) {
        const src = read(file);
        assert.doesNotMatch(src, /kuklfnapbkmacvwxktbh\.supabase\.co/, `${file} must never hardcode production Supabase URL`);
        assert.match(src, /req\.method !== 'POST'[\s\S]{0,120}status\(405\)/, `${file} must enforce POST (405)`);
        assert.match(src, /res\.setHeader\('Allow',\s*'POST'\)/);
    }
    const poolStatus = read('pages/api/admin/trivia-pool-status.js');
    assert.doesNotMatch(poolStatus, /kuklfnapbkmacvwxktbh\.supabase\.co/);
    assert.match(poolStatus, /req\.method !== 'GET' && req\.method !== 'POST'[\s\S]{0,120}status\(405\)/);
    const post410Idx = poolStatus.indexOf("if (req.method === 'POST')");
    const sixtyQueriesIdx = poolStatus.indexOf('CATEGORIES.map(async');
    assert.ok(post410Idx > 0 && sixtyQueriesIdx > post410Idx, 'POST 410 must short-circuit BEFORE running 60 count queries');
    assert.match(poolStatus, /pool_status_query_failed/, 'null count errors must return 503 instead of coercing to 0');
});

test('FORENSIC LAW 5: Session/OG/ICS/PvP APIs enforce early Cache-Control, ownership-first, Trivia OG preset, RFC 5545 folding, and 403 not_your_session', () => {
    for (const file of [
        'pages/api/trivia/session-start.js',
        'pages/api/trivia/session-answer.js',
        'pages/api/trivia/session-submit.js',
        'pages/api/trivia/session-paid-skip.js',
        'pages/api/trivia/prize-wheel-spin.js',
    ]) {
        const src = read(file);
        const handlerBody = src.slice(src.indexOf('export default async function handler'));
        const cacheIdx = handlerBody.indexOf("setHeader('Cache-Control'");
        const methodIdx = handlerBody.indexOf('req.method');
        assert.ok(cacheIdx > 0 && cacheIdx < methodIdx, `${file} must set private no-store Cache-Control at top of handler`);
    }

    const sessionStart = read('pages/api/trivia/session-start.js');
    const existingBlock = sessionStart.slice(sessionStart.indexOf('if (existing) {'));
    assert.ok(
        existingBlock.indexOf('existing.user_id !== userId') < existingBlock.indexOf('existing.mode !== mode'),
        'session-start must verify session ownership before reporting mode conflict',
    );

    // The run clock moved into the shared solo formula module (ledger row 182).
    const sessionSubmit = read('pages/api/trivia/session-submit.js') + read('src/lib/trivia/soloRunSettlement.js');
    assert.match(sessionSubmit, /Math\.max\(0,\s*Math\.floor\(ageMs \/ 1000\)\)/, 'elapsedSec must clamp negative clock skew to 0');

    const gtoPanel = read('pages/api/trivia/render-gto-panel.js');
    assert.match(gtoPanel, /method:\s*'HEAD',\s*signal:\s*AbortSignal\.timeout\(5_000\)/);

    const pvpSettle = read('pages/api/trivia/pvp-settle-match.js');
    assert.doesNotMatch(pvpSettle, /handler_v1/, 'duplicate updatePvpEloRating call after settlePvpMatch must stay removed');

    assert.equal(nightlyErrorStatus('not_your_session'), 403, 'not_your_session must map to 403 Forbidden');

    const toolCard = read('pages/api/og/tool-card.js');
    assert.match(toolCard, /tool === 'trivia'/);
    assert.match(toolCard, /Smarter\.Poker\/Hub\/Trivia/);
    assert.match(toolCard, /\[\^[^\]]*\|[^\]]*\]/, 'stripUnsafeText must preserve pipe separator |');

    const ogResult = read('pages/api/trivia/og-result-card.js');
    assert.match(ogResult, /Array\.isArray\(req\.query\?\.sessionId\)/);
    assert.match(ogResult, /'expired'/);
    assert.match(ogResult, /sr\?\.gradedTotal/);

    const ics = read('pages/api/trivia/nightly-calendar.ics.js');
    assert.match(ics, /function foldIcsLine/);
    assert.match(ics, /Buffer\.byteLength/);
    assert.match(ics, /Cache-Control', 'no-store'/);
});

test('FORENSIC LAW 6: Result card download rasterizes SVG to real PNG and gates sessionId on settled UUIDs', () => {
    const validUuid = '11111111-1111-4111-8111-111111111111';
    assert.equal(
        buildTriviaResultCardUrl({ mode: 'daily', sessionId: validUuid, settled: true }),
        `/api/trivia/og-result-card?sessionId=${validUuid}`,
    );
    const unsettledUrl = buildTriviaResultCardUrl({
        mode: 'daily',
        score: 8,
        total: 10,
        diamonds: 15,
        streak: 3,
        sessionId: validUuid,
        settled: false,
    });
    assert.doesNotMatch(unsettledUrl, /sessionId=/, 'unsettled session must never pass sessionId');
    assert.match(unsettledUrl, /diamonds=15/);

    const nonUuidUrl = buildTriviaResultCardUrl({ mode: 'daily', score: 9, total: 10, sessionId: 'not-a-uuid' });
    assert.doesNotMatch(nonUuidUrl, /sessionId=/, 'non-UUID sessionId must never be sent to og-result-card');
    assert.equal(sanitizeCardFilenameBase('time-attack'), 'smarter-poker-trivia-time-attack');

    const helperSrc = read('src/lib/trivia/resultCardDownload.mjs');
    assert.match(helperSrc, /rasterizeSvgBlobToPng/);
    assert.match(helperSrc, /canvas\.toBlob\([\s\S]{0,80}'image\/png'/);

    const shareModal = read('src/components/trivia/ShareResultCardModal.jsx');
    assert.match(shareModal, /downloadResultCardAsPng/);
    assert.doesNotMatch(shareModal, /window\.location\?\.origin.*cardUrl/, 'origin must hydrate inside useEffect, not synchronous render');

    const triviaResult = read('src/components/trivia/TriviaResult.jsx');
    assert.match(triviaResult, /downloadResultCardAsPng/);
    assert.match(triviaResult, /data-save-result-png="true"/);
    assert.doesNotMatch(triviaResult, /<a[\s\S]{0,400}download=\{[^}]*\.png/, 'must never use raw <a download="...png"> on SVG endpoint');
    assert.doesNotMatch(triviaResult, /navigator\.vibrate/, 'TriviaResult must route haptics through triggerTriviaHaptic');
});

test('FORENSIC LAW 7: Auto-advance, keyboard shortcuts, pause lock, single heartbeat, unified Time Attack clock, PvP win-only fanfare, and mixed.js safety', () => {
    const dialogSrc = read('src/components/trivia/console/TriviaConsoleDialog.jsx');
    assert.match(dialogSrc, /data-reveal-dialog=\{isRevealDialog \? 'true' : undefined\}/);

    const gameSrc = read('src/components/trivia/TriviaGame.jsx');
    assert.match(gameSrc, /:not\(\[data-reveal-dialog="true"\]\)/, 'autoAdvanceOnCorrect must ignore the reveal dialog itself');
    assert.match(gameSrc, /isRevealDialog=\{true\}/);

    const strategySrc = read('src/components/trivia/StrategyTrivia.jsx');
    assert.match(strategySrc, /TriviaKeyboardShortcutsModal/);

    const kbHook = read('src/hooks/useTriviaKeyboardControls.js');
    assert.doesNotMatch(kbHook, /if \(!enabled \|\| typeof window === 'undefined'\)/, 'M and ? must remain active even when gameplay selection is disabled');

    const kbModal = read('src/components/trivia/TriviaKeyboardShortcutsModal.jsx');
    assert.match(kbModal, /event\.key !== '\?'[\s\S]{0,360}setOpen\(false\)/, 'pressing ? while shortcuts modal is open must toggle it closed');

    for (const file of ['pages/hub/trivia/endless.js', 'pages/hub/trivia/survival-game.js']) {
        const src = read(file);
        assert.doesNotMatch(src, /heartbeatAudio/, `${file} must not run duplicate legacy heartbeatAudio`);
        assert.doesNotMatch(src, /navigator\.vibrate/, `${file} must route haptics through triggerTriviaHaptic`);
        assert.match(src, /!isPaused && !showSettingsPanel/, `${file} must lock keyboard selection while paused or in settings`);
    }

    const timeAttack = read('pages/hub/trivia/time-attack.js');
    assert.doesNotMatch(timeAttack, /Date\.now\(\) \+ 30_000/, 'time-attack.js must not run a duplicate 30s clock interval');
    assert.match(timeAttack, /onTimeLeftChange=\{handleTimeAttackClockTick\}/);

    const pvpExp = read('src/components/trivia/pvp/PvpCompetitiveExperience.jsx');
    assert.match(pvpExp, /resultOutcome === 'win'[\s\S]{0,120}victoryFanfare\(\)/);
    assert.match(pvpExp, /resultOutcome === 'loss'[\s\S]{0,120}dramaticRevealWrong\(\)/);
    assert.doesNotMatch(pvpExp, /return \(\) => \{\s*document\.title = baseTitle;\s*\}/, 'PvP title effect must not clobber destination route title on unmount');

    const tournaments = read('pages/hub/trivia/tournaments.js');
    assert.doesNotMatch(tournaments, /return \(\) => \{\s*document\.title = baseTitle;\s*\}/, 'Nightly title effect must not flicker or clobber destination route title');

    const mixed = read('pages/hub/trivia/mixed.js');
    assert.match(mixed, /pendingAnswerRef/);
    assert.match(mixed, /advanceTimeoutRef/);
    assert.match(mixed, /v\?\.storedDisplayIndex/);
    assert.match(mixed, /<TriviaNetworkBanner \/>/);
});

test('FORENSIC LAW 8: Account-switch isolation across PvP, [mode], Phase9RunReview, Study, and TriviaLobbyMasteryBar', () => {
    const pvp = read('pages/hub/trivia/pvp.js');
    assert.match(pvp, /setActiveChallenge\(null\)/);
    assert.match(pvp, /setMatchActive\(false\)/);
    assert.match(pvp, /setViewerRating\(null\)/);
    assert.match(pvp, /<FriendChallengePanel[\s\S]{0,120}key=\{`/);

    const modePage = read('pages/hub/trivia/[mode].js');
    assert.match(modePage, /setWheelSpun\(false\)/);
    assert.match(modePage, /setShowPrizeWheel\(false\)/);
    assert.match(modePage, /setIsPerfectScore\(false\)/);
    assert.match(modePage, /setDailyResumeSeed\(null\)/);

    const review = read('src/components/trivia/phase9/Phase9RunReview.jsx');
    assert.match(review, /useAvatar/);
    assert.match(review, /\[activeUserId\]/);

    const study = read('pages/hub/trivia/study.js');
    assert.match(study, /setCategoryMastery\(\[\]\)[\s\S]{0,300}setDrillActive\(false\)/);
    assert.match(study, /if \(tabId === 'mastered'\) return mergedMasteredItems\.length;/);

    const masteryBar = read('src/components/trivia/TriviaLobbyMasteryBar.jsx');
    assert.doesNotMatch(masteryBar, /if \(userId && parsed\[userId\][\s\S]{0,80}return parsed;/, 'must return {} rather than root parsed map when userId missing');
});

test('FORENSIC LAW 9: All 160 SEO quiz questions have balanced option slots (40/40/40/40), topic state resets, no 0-Diamond text, America/Chicago streak warning, Admin Pool & tap targets', () => {
    const topics = listPublicQuizTopics();
    assert.equal(topics.length, 32);
    const dist = [0, 0, 0, 0];
    for (const topic of topics) {
        const topicSlots = new Set();
        for (const q of topic.questions) {
            assert.ok(q.correctIndex >= 0 && q.correctIndex <= 3);
            dist[q.correctIndex] += 1;
            topicSlots.add(q.correctIndex);
        }
        assert.ok(topicSlots.size >= 3, `topic ${topic.slug} must distribute correctIndex across at least 3 slots`);
    }
    assert.deepEqual(dist, [40, 40, 40, 40], 'all 160 quiz questions must distribute evenly across A/B/C/D');
    assert.equal(getPublicQuizTopic('icm-bubble-basics').questions[0].correctIndex, 0, 'icm-q1 stays at index 0 for E2E');

    const quizPage = read('pages/hub/trivia/quiz/[topic].js');
    assert.match(quizPage, /useEffect\(\(\) => \{\s*setAnswers\(\{\}\);\s*setShareMessage\(''\);[\s\S]{0,60}\},\s*\[topic\?\.slug\]\)/);
    assert.match(quizPage, /topic\.questions\.filter\(\(q\) => answers\[q\.id\] !== undefined\)\.length/);

    const ach = read('pages/hub/trivia/achievements.js');
    assert.doesNotMatch(ach, /Toward .*diamondReward.*Diamonds/);

    const hubIndex = read('pages/hub/trivia/index.js');
    assert.match(hubIndex, /timeZone:\s*'America\/Chicago'/);
    assert.doesNotMatch(hubIndex, /new Date\(\)\.getHours\(\) >= 18/);
    assert.match(hubIndex, /tournamentsEnabled=\{modeAvailability\?\.tournaments === true\}/);

    const guestCard = read('src/components/trivia/GuestSampleQuizCard.jsx');
    assert.match(guestCard, /tournamentsEnabled/);
    assert.match(guestCard, /\/auth\/login\?redirect=\/hub\/trivia\/daily/);

    // IndexNow honors release flags
    const disabledPaths = buildTriviaIndexNowPaths({
        NEXT_PUBLIC_TRIVIA_TOURNAMENTS_RELEASED: 'false',
        NEXT_PUBLIC_TRIVIA_PVP_RELEASED: 'false',
    });
    assert.ok(!disabledPaths.includes('/hub/trivia/tournaments'));
    assert.ok(!disabledPaths.includes('/hub/trivia/pvp'));
    assert.ok(disabledPaths.includes('/hub/trivia/quiz'));

    // Hydration-safe hooks & components
    assert.match(read('src/components/trivia/phase9/usePhase9ReducedMotion.js'), /hooks\/usePrefersReducedMotion/);
    assert.match(read('src/hooks/usePrefersReducedMotion.js'), /useSyncExternalStore\(.*, \(\) => false\);/, 'the server and the first paint agree');
    assert.match(read('src/components/trivia/TriviaNetworkBanner.jsx'), /useState\(false\)/);

    // En-dash removed from recap model
    const recapRows = buildRoundQuestionRows([
        { position: 1, questionId: 's', question: 'Q', options: ['A', 'B'], correctIndex: 0, selectedIndex: null, wasCorrect: false, wasSkipped: true },
    ]);
    assert.equal(recapRows[0].mark, '-', 'skipped mark must be ASCII hyphen, never en-dash');

    // Settings copy no longer contradicts live 7:57 PM CT reminder
    const settingsSrc = read('pages/hub/trivia/settings.js');
    assert.doesNotMatch(settingsSrc, /No Trivia-Specific Notification Subscription Is Active/);
    assert.match(settingsSrc, /\/hub\/trivia\/tournaments/);

    // Admin pool fixes
    const adminPool = read('pages/admin/trivia-pool.js');
    assert.match(adminPool, /payload\.affectedCount \?\? payload\.updatedCount/);
    assert.match(adminPool, /const visibleQueueItems = useMemo/);
    assert.doesNotMatch(adminPool, /byCat\?\.\[cat\]/);
    assert.match(adminPool, /refreshPoolStatus\(\)/);
    assert.match(adminPool, /watchdogData \? loadWatchdog\(\) : Promise\.resolve\(\)/);

    // 44px tap targets on stats & index
    assert.match(read('pages/hub/trivia/stats.js'), /data-stats-training-link=\{row\?\.category\}[\s\S]{0,600}minHeight:\s*44/);
    assert.match(hubIndex, /data-quiz-library-link="true"[\s\S]{0,600}minHeight:\s*44/);
});
