import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { computeJitteredPollDelay } from '../src/lib/trivia/realtimeJitter.mjs';
import { triviaTournamentPageReleaseResult } from '../src/lib/trivia/tournamentReleaseControl.mjs';
import { triviaPvpPageReleaseResult } from '../src/lib/trivia/pvpReleaseControl.mjs';
import { listPublicQuizTopics, getPublicQuizTopic } from '../src/lib/trivia/publicQuizTopics.mjs';
import { buildQuizFeedJson, buildQuizFeedRssXml } from '../src/lib/trivia/quizFeedBuilders.mjs';
import { extractPokerMathBreakdown } from '../src/lib/trivia/pokerMathBreakdown.mjs';
import { buildDailyEmojiGrid, buildDailyWordleShareBlock, buildDailyGhostChallengeUrl } from '../src/lib/trivia/dailyGridShare.mjs';
import { buildTriviaLeakProfile } from '../src/lib/trivia/leakProfileModel.mjs';
import {
    clearOfflineStudyCache,
    loadOfflineStudyDeck,
    loadOfflineStudyQueue,
    queueOfflineStudyReview,
    saveOfflineStudyDeck,
} from '../src/lib/trivia/offlineStudyCache.mjs';
import { lintTriviaQuestion, lintTriviaQuestionBatch } from '../src/lib/trivia/questionQualityLinter.mjs';
import { scoreIntegrityAnomalies, scoreSessionIntegrityAnomaly } from '../src/lib/trivia/integrityAnomalyModel.mjs';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function createMockRes() {
    const headers = {};
    let statusCode = 200;
    let body = null;
    return {
        setHeader(k, v) { headers[k.toLowerCase()] = v; },
        getHeader(k) { return headers[k.toLowerCase()]; },
        status(code) { statusCode = code; return this; },
        json(payload) { body = payload; return this; },
        send(payload) { body = payload; return this; },
        end(payload) { if (payload !== undefined) body = payload; return this; },
        get result() { return { statusCode, headers, body }; },
    };
}

function createMemoryStorage() {
    const map = new Map();
    return {
        getItem(k) { return map.has(k) ? map.get(k) : null; },
        setItem(k, v) { map.set(k, String(v)); },
        removeItem(k) { map.delete(k); },
    };
}

test('WAVE G LAW 1: Edge-caching SSR headers + polling jitter + shared solo session shell wiring', () => {
    const tRes = createMockRes();
    const tOut = triviaTournamentPageReleaseResult({ TRIVIA_TOURNAMENTS_ENABLED: 'true' }, tRes);
    assert.deepEqual(tOut, { props: {} });
    assert.match(tRes.getHeader('cache-control') || '', /s-maxage=60/);

    const tDisabledRes = createMockRes();
    const tDisabledOut = triviaTournamentPageReleaseResult({}, tDisabledRes);
    assert.equal(tDisabledOut.redirect.destination, '/hub/trivia');
    assert.match(tDisabledRes.getHeader('cache-control') || '', /private, no-store/);

    const pRes = createMockRes();
    triviaPvpPageReleaseResult({ TRIVIA_PVP_ENABLED: 'true' }, pRes);
    assert.match(pRes.getHeader('cache-control') || '', /s-maxage=60/);

    // Polling jitter bounds [0.8 * base, 1.2 * base]
    assert.equal(computeJitteredPollDelay(10_000, { randomFn: () => 0 }), 8_000);
    assert.equal(computeJitteredPollDelay(10_000, { randomFn: () => 0.5 }), 10_000);
    assert.equal(computeJitteredPollDelay(10_000, { randomFn: () => 1 }), 12_000);

    // Tournaments, PvP, and Solo modes wire jitter & session shell
    assert.match(read('pages/hub/trivia/tournaments.js'), /computeJitteredPollDelay/);
    assert.match(read('src/components/trivia/pvp/PvpCompetitiveExperience.jsx'), /computeJitteredPollDelay/);
    assert.match(read('pages/hub/trivia/endless.js'), /useTriviaSessionShell/);
    assert.match(read('pages/hub/trivia/survival-game.js'), /useTriviaSessionShell/);
    assert.match(read('pages/hub/trivia/mixed.js'), /useTriviaSessionShell/);
});

test('WAVE G LAW 2: 30 SEO quizzes (150 balanced questions), embed widget, and RSS/JSON syndication feeds', async () => {
    const topics = listPublicQuizTopics();
    assert.equal(topics.length, 30);
    const allQuestions = topics.flatMap((t) => t.questions);
    assert.equal(allQuestions.length, 150);
    const batchLint = lintTriviaQuestionBatch(allQuestions);
    assert.equal(batchLint.errorCount, 0, 'all 150 public SEO quiz questions must have zero hard linter errors');
    assert.deepEqual(batchLint.slotCounts, [38, 38, 37, 37]);
    assert.equal(getPublicQuizTopic('icm-bubble-basics').questions[0].correctIndex, 0);

    // JSON & RSS feed builders produce valid payloads and routes enforce rate-limit & edge cache headers
    const jsonFeed = buildQuizFeedJson(topics);
    assert.equal(jsonFeed.totalTopics, 30);
    assert.ok(jsonFeed.featuredToday?.slug);
    assert.equal(jsonFeed.items.length, 30);
    assert.match(jsonFeed.items[0].embedUrl, /^https:\/\/smarter\.poker\/embed\/trivia-quiz\//);

    const rssXml = buildQuizFeedRssXml(topics);
    assert.match(rssXml, /<rss version="2\.0"/);
    assert.match(rssXml, /https:\/\/smarter\.poker\/hub\/trivia\/quiz\/big-blind-defense-ranges/);

    const jsonRoute = read('pages/api/trivia/quiz-feed.json.js');
    assert.match(jsonRoute, /applyRateLimit/);
    assert.match(jsonRoute, /s-maxage=3600/);
    const xmlRoute = read('pages/api/trivia/quiz-feed.xml.js');
    assert.match(xmlRoute, /applyRateLimit/);
    assert.match(xmlRoute, /application\/rss\+xml/);
    assert.match(xmlRoute, /s-maxage=3600/);

    // Embed widget and quiz page embed panel exist
    assert.match(read('pages/embed/trivia-quiz/[topic].js'), /data-trivia-embed-widget="true"/);
    assert.match(read('pages/hub/trivia/quiz/[topic].js'), /data-embed-quiz-panel="true"/);
});

test('WAVE G LAW 3: Daily Wordle share grid, real Friend Ghost replay, and Nightly Finalist Recap OG contract', () => {
    const validUuid = '11111111-2222-4333-8444-555555555555';
    const grid = buildDailyEmojiGrid({ grid: 'CCWCS' });
    assert.equal(grid.emojiRow, '🟩🟩🟥🟩⬜');

    const block = buildDailyWordleShareBlock({
        correctCount: 8,
        totalQuestions: 10,
        elapsedSeconds: 41,
        streak: 5,
        grid: 'CCCCCCCCWW',
        sessionId: validUuid,
    });
    assert.match(block.text, /8\/10 \(41s\)/);
    assert.match(block.text, /5-Day Streak/);
    assert.match(block.text, new RegExp(`beat=${validUuid}`));
    assert.match(buildDailyGhostChallengeUrl({ sessionId: validUuid }), /ref=trivia_share/);

    // Invalid sessionId falls back cleanly without leaking malformed beat param
    assert.doesNotMatch(buildDailyGhostChallengeUrl({ sessionId: 'not-a-uuid' }), /beat=/);

    assert.match(read('pages/api/trivia/daily-ghost.js'), /trivia_sessions/);
    assert.match(read('pages/api/trivia/og-result-card.js'), /rawTournamentId && rawEntryId/);
    assert.match(read('src/components/trivia/GhostOpponent.jsx'), /friendGhost/);
    assert.match(read('src/components/trivia/ShareResultCardModal.jsx'), /data-copy-ghost-challenge="true"/);
});

test('WAVE G LAW 4: 4-Color Deck toggle, StrategyTrivia SVG unification, and Poker Math Formula Breakdown', () => {
    assert.match(read('src/services/triviaPreferences.js'), /fourColorDeck:\s*true/);
    assert.match(read('src/hooks/useTriviaPreferenceRuntime.js'), /triviaFourColorDeck/);
    assert.match(read('src/components/trivia/PokerCardSvg.jsx'), /SUIT_STYLES_TWO_COLOR/);
    assert.match(read('src/components/trivia/StrategyTrivia.jsx'), /<PokerCardSvg/);
    assert.match(read('pages/hub/trivia/settings.js'), /trivia-setting-four-color-deck/);

    const potOdds = extractPokerMathBreakdown({
        question: 'You face a $50 bet into a $100 pot and must call $50 into a $150 pot. What equity do you need?',
        explanation: 'Calling $50 into $150 gives 25% pot odds.',
    });
    assert.equal(potOdds?.kind, 'pot_odds');
    assert.match(potOdds?.formula || '', /25%/);

    const outs = extractPokerMathBreakdown({
        question: 'You flop a flush draw with 9 outs on the flop.',
        explanation: 'With 9 outs you hit roughly 35% by the river.',
    });
    assert.equal(outs?.kind, 'outs_equity');
    assert.match(outs?.formula || '', /9 Outs/);

    const qualitative = extractPokerMathBreakdown({
        question: 'Who won the 2003 WSOP Main Event?',
        explanation: 'Chris Moneymaker won the 2003 World Series of Poker Main Event.',
    });
    assert.equal(qualitative, null);
});

test('WAVE G LAW 5: Personal Leak Profile, account-isolated Offline Study Cache, and iOS push reminder hint', () => {
    const profile = buildTriviaLeakProfile({
        categoryStats: [
            { category: 'gto_theory', answered: 20, correct: 18, avgResponseMs: 5200 },
            { category: 'icm_chip_ev', answered: 15, correct: 8, avgResponseMs: 14300 },
            { category: 'cash_game_situations', answered: 10, correct: 7, avgResponseMs: 8000 },
        ],
    });
    assert.equal(profile.hasData, true);
    assert.equal(profile.strongest.category, 'gto_theory');
    assert.equal(profile.biggestLeak.category, 'icm_chip_ev');
    assert.equal(profile.slowest.category, 'icm_chip_ev');
    assert.match(profile.trainingHref, /^\/hub\/training\/icm-simulator\?source=trivia_leak_profile/);

    // Account-isolated offline study cache
    const store = createMemoryStorage();
    const sampleItem = {
        id: 'q1',
        question: 'What is MDF against a full pot bet?',
        options: ['33%', '50%', '67%', '75%'],
        correct_index: 1,
        explanation: 'MDF against a full pot bet is 1 / (1 + 1) = 50%.',
        category: 'gto_theory',
    };
    saveOfflineStudyDeck('user-alpha-111111', [sampleItem], { storage: store, now: 1_700_000_000_000 });
    assert.equal(loadOfflineStudyDeck('user-alpha-111111', { storage: store }).items.length, 1);
    assert.equal(loadOfflineStudyDeck('user-beta-222222', { storage: store }).items.length, 0);
    queueOfflineStudyReview('user-alpha-111111', { questionId: 'q1', mastered: true }, { storage: store });
    assert.equal(loadOfflineStudyQueue('user-alpha-111111', { storage: store }).length, 1);
    clearOfflineStudyCache('user-alpha-111111', { storage: store });
    assert.equal(loadOfflineStudyDeck('user-alpha-111111', { storage: store }).items.length, 0);

    assert.match(read('src/components/trivia/NightlyReminderButton.jsx'), /data-ios-pwa-push-hint="true"/);
    assert.match(read('pages/hub/trivia/index.js'), /data-lobby-nightly-reminder="true"/);
    assert.match(read('pages/hub/trivia/stats.js'), /TriviaLeakProfileCard/);
});

test('WAVE G LAW 6: Admin Reports Workbench, 7:50 PM Preflight, Fair-Play Anomaly Scorer, Linter, & Runbook', () => {
    const suspicious = scoreSessionIntegrityAnomaly({
        session_id: 's1',
        user_id: 'u1',
        mode: 'nightly',
        total_questions: 10,
        correct_count: 10,
        median_response_ms: 420,
        paste_count: 2,
        blur_count: 4,
    });
    assert.equal(suspicious.tier, 'critical');
    assert.ok(suspicious.riskScore >= 75);

    const summary = scoreIntegrityAnomalies({
        flaggedSessions: [suspicious],
        userAggregates: [{ user_id: 'u1', flagged_sessions: 5, max_risk_score: 90 }],
    });
    assert.equal(summary.criticalCount, 1);
    assert.equal(summary.velocityAlertCount, 1);

    // Question linter flags longest-option-correct bias & near-duplicates
    const biased = lintTriviaQuestion(
        {
            question: 'Which adjustment is best when facing a three-bet out of position with suited connectors at 100bb?',
            options: [
                'Fold',
                'Call',
                'Raise',
                'Defend selectively by calling suited connectors with strong implied odds and folding dominated weak offsuit hands consistently',
            ],
            correctIndex: 3,
            explanation: 'Suited connectors realize equity well while dominated offsuit hands bleed EV.',
        },
        ['Which adjustment is best when facing a three-bet out of position with suited connectors at 100bb?'],
    );
    assert.ok(biased.warnings.includes('longest_option_is_correct_bias'));
    assert.ok(biased.warnings.includes('near_duplicate_prompt'));

    // Admin workbench lazy panels, APIs, runbook, pending SQL artifact, and mobile perf budget routes exist
    assert.match(read('pages/admin/trivia-pool.js'), /AdminPlayerReportsPanel/);
    assert.match(read('pages/admin/trivia-pool.js'), /AdminPreflightAndLinterPanel/);
    assert.match(read('pages/api/admin/trivia-reports-workbench.js'), /requireMfaEnrolled/);
    assert.match(read('pages/api/admin/trivia-preflight.js'), /scoreIntegrityAnomalies/);
    assert.match(read('docs/trivia/NIGHTLY-OPERATOR-RUNBOOK.md'), /7:50 PM CT Go\/No-Go Preflight/);
    assert.match(read('docs/trivia/pending-migrations/trivia_pool_batch_curate_v1_admin_precedence.sql'), /COALESCE\(v_is_admin, false\)\s+OR\s+\(/);

    const budget = JSON.parse(read('scripts/ci/mobile-budget.json'));
    assert.ok('/hub/trivia/study' in budget.trivia.routes);
    assert.ok('/hub/trivia/quiz' in budget.trivia.routes);
    assert.ok('/hub/trivia/quiz/icm-bubble-basics' in budget.trivia.routes);
});
