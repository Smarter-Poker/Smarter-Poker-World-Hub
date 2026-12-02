/**
 * Wave C Master Trivia Roadmap Hardening & Contract Tests (2026-12-02)
 *
 * Permanent behavioral and source-contract guards covering:
 *  C1. 10-topic Public SEO/AEO Poker Quiz expansion, Sitemap wiring, Recurring 8 PM CT .ics feed, OG card & Lobby LCP slimming
 *  C2. Nightly 3-step Walkthrough, Watch Final Table jump, Pre-8-PM JWT warmup, Idempotent Answer Retry, & Self-Service Player Ledger
 *  C3. 7:45 PM CT Nightly Pre-Flight Readiness, 90-Day Burn-Rate Forecast, Fair Play Review Queue & Annual Staleness/Near-Duplicate Audit
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
    getPublicQuizTopic,
    listPublicQuizTopics,
} from '../src/lib/trivia/publicQuizTopics.mjs';
import {
    buildNightlyCareerScorecard,
    buildUnifiedTriviaLedger,
    formatLedgerSummaryForCopy,
} from '../src/lib/trivia/playerLedgerModel.mjs';
import {
    buildCategoryBurnRateForecast,
    detectStaleAndDuplicateQuestions,
    evaluateNightlyPreflight,
    summarizeFairPlayQueue,
} from '../src/lib/trivia/opsWatchdogModel.mjs';

const ROOT = process.cwd();

function readText(relPath) {
    return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

test('C1: 10 curated SEO poker quiz topics obey title, description, schema, sitemap, OG, ICS, and lobby laws', () => {
    const topics = listPublicQuizTopics();
    assert.equal(topics.length, 10, 'Expected 10 curated public SEO poker quiz topics');

    const titles = new Set();
    for (const topic of topics) {
        assert.ok(getPublicQuizTopic(topic.slug), `Missing lookup for ${topic.slug}`);
        assert.ok(topic.title.length <= 44, `Raw title exceeds 44 chars: ${topic.title}`);
        assert.ok((`${topic.title} | Smarter.Poker`).length <= 60, `Shipped title exceeds 60 chars: ${topic.title}`);
        assert.ok(topic.description.length >= 110, `Description under 110 chars: ${topic.slug}`);
        assert.doesNotMatch(topic.title, /[—–&]/, `Forbidden punctuation in title: ${topic.title}`);
        assert.doesNotMatch(topic.description, /[—–]/, `Em/en-dash in description: ${topic.slug}`);
        assert.ok(!titles.has(topic.title), `Duplicate topic title: ${topic.title}`);
        titles.add(topic.title);
        assert.equal(topic.questions.length, 5, `Topic ${topic.slug} must have 5 questions`);
        for (const q of topic.questions) {
            assert.doesNotMatch(q.question, /[—–]/);
            assert.doesNotMatch(q.explanation, /[—–]/);
            assert.equal(q.options.length, 4);
            assert.ok(q.correctIndex >= 0 && q.correctIndex < 4);
        }
    }

    // Both sitemaps wire listPublicQuizTopics dynamically
    const rootSitemap = readText('pages/sitemap.xml.js');
    const builders = readText('src/lib/seo/sitemapBuilders.mjs');
    assert.match(rootSitemap, /listPublicQuizTopics/);
    assert.match(builders, /listPublicQuizTopics/);

    // Recurring 8 PM CT .ics calendar feed obeys RFC 5545 and rate limiting
    const icsRoute = readText('pages/api/trivia/nightly-calendar.ics.js');
    assert.match(icsRoute, /applyRateLimit/);
    assert.match(icsRoute, /text\/calendar; charset=utf-8/);
    assert.match(icsRoute, /TZID=America\/Chicago/);
    assert.match(icsRoute, /RRULE:FREQ=DAILY/);
    assert.match(icsRoute, /TRIGGER:-PT3M/);

    // Topic quiz page wires PNG OG card; lobby slimming & discovery strip wired
    const quizPage = readText('pages/hub/trivia/quiz/[topic].js');
    assert.match(quizPage, /\/api\/og\/tool-card\?tool=trivia/);
    assert.match(quizPage, /ogImage=\{ogImageUrl\}/);

    const lobbyIndex = readText('pages/hub/trivia/index.js');
    assert.match(lobbyIndex, /dynamic\(/);
    assert.match(lobbyIndex, /data-trivia-public-quiz-strip="true"/);
    assert.match(lobbyIndex, /listPublicQuizTopics/);
});

test('C2: playerLedgerModel computes Nightly career scorecard, unified chronological ledger, and secret-free summary', () => {
    const nightlyItems = [
        { tournamentId: 't1-abcdef12', name: 'Nightly Trivia', localDate: '2026-12-01', state: 'settled', rank: 1, payout: 9216 },
        { tournamentId: 't2-abcdef34', name: 'Nightly Trivia', localDate: '2026-11-30', state: 'settled', rank: 5, payout: 1152 },
        { tournamentId: 't3-abcdef56', name: 'Nightly Trivia', localDate: '2026-11-29', state: 'settled', rank: 42, payout: 0 },
    ];
    const pvpItems = [
        {
            settledAt: '2026-12-01T21:15:00Z',
            opponent: { isHorse: false, displayName: 'PokerPro' },
            outcome: 'win',
            stake: 50,
            payout: 95,
            net: 45,
            settlementReference: 'pvp_settle_abc123',
        },
        {
            settledAt: '2026-11-28T19:00:00Z',
            opponent: { isHorse: true, displayName: 'Horse99' },
            outcome: 'loss',
            stake: 25,
            payout: 0,
            net: -25,
            settlementReference: 'pvp_settle_def456',
        },
    ];

    const career = buildNightlyCareerScorecard(nightlyItems);
    assert.equal(career.eventsPlayed, 3);
    assert.equal(career.titlesWon, 1);
    assert.equal(career.finalTables, 1);
    assert.equal(career.itmFinishes, 2);
    assert.equal(career.itmRatePct, 67);
    assert.equal(career.totalPayout, 10368);
    assert.equal(career.bestRank, 1);

    const ledger = buildUnifiedTriviaLedger(nightlyItems, pvpItems, { limit: 10 });
    assert.equal(ledger.length, 5);
    assert.equal(ledger[0].kind, 'pvp');
    assert.equal(ledger[0].net, 45);
    assert.equal(ledger[1].kind, 'nightly');
    assert.equal(ledger[1].outcomeLabel, 'Champion (1st)');
    assert.equal(ledger[4].outcomeLabel, 'Lost Vs Smarter Horse');

    const copyText = formatLedgerSummaryForCopy(ledger, career);
    assert.match(copyText, /Nightly Career: 3 Events \| 1 Titles \| 2 Cashes/);
    assert.match(copyText, /pvp_settle_abc123/);
});

test('C2: Nightly UX walkthrough, Final Table jump, pre-8PM warmup, answer retry, and stats ledger are wired cleanly', () => {
    const tournamentsSrc = readText('pages/hub/trivia/tournaments.js');
    assert.match(tournamentsSrc, /calendarUrl="https:\/\/smarter\.poker\/api\/trivia\/nightly-calendar\.ics"/);
    assert.match(tournamentsSrc, /data-nightly-walkthrough="true"/);
    assert.match(tournamentsSrc, /authWarmupRef/);
    assert.match(tournamentsSrc, /getFreshAccessToken/);
    assert.match(tournamentsSrc, /setAnswerSyncing\(true\)/);
    assert.match(tournamentsSrc, /onWatchFinalTable=/);

    const sectionsSrc = readText('src/components/trivia/tournaments/TournamentSections.jsx');
    assert.match(sectionsSrc, /data-nightly-calendar-feed="true"/);
    assert.match(sectionsSrc, /data-watch-final-table="true"/);
    assert.match(sectionsSrc, /data-answer-syncing="true"/);
    assert.match(sectionsSrc, /data-thumb-zone="true"/);

    const statsSrc = readText('pages/hub/trivia/stats.js');
    assert.match(statsSrc, /data-trivia-player-ledger="true"/);
    assert.match(statsSrc, /data-copy-trivia-ledger="true"/);
    assert.match(statsSrc, /\/api\/trivia\/nightly\/history\?offset=0&limit=50/);
    assert.match(statsSrc, /\/api\/trivia\/pvp\/history\?offset=0&limit=20/);
});

test('C3: Ops Pre-Flight, 90-day burn-rate forecast, Fair Play queue, and staleness/duplicate detector work accurately', () => {
    const preflight = evaluateNightlyPreflight({
        scorecard: {
            nextScheduled: { entryFee: 100 },
            poolHealth: { tournament256Ready: true, eligiblePool: 2200 },
        },
        ledgerHealthData: { healthy: true, metrics: { treasury_balance: 100000, treasury_floor: 25000 } },
        pushOutbox: { stalePending: 0, failed: 0, lastDispatchRun: { finishedAt: '2026-12-02T01:40:00Z', sent: 12 } },
    });
    assert.equal(preflight.ready, true);
    assert.equal(preflight.passCount, 4);

    const failingPreflight = evaluateNightlyPreflight({
        scorecard: { nextScheduled: { entryFee: 10 }, poolHealth: { tournament256Ready: false, eligiblePool: 100 } },
        ledgerHealthData: { healthy: false, metrics: { treasury_balance: 20000 } },
        pushOutbox: { stalePending: 3, failed: 2 },
    });
    assert.equal(failingPreflight.ready, false);
    assert.equal(failingPreflight.passCount, 0);

    const burn = buildCategoryBurnRateForecast([
        { category: 'rule_knowledge', eligible_count: 900 },
        { category: 'icm_chip_ev', eligible_count: 1500 },
        { category: 'poker_history', eligible_count: 2000 },
    ]);
    assert.equal(burn.criticalCount, 1);
    assert.equal(burn.warningCount, 1);
    assert.equal(burn.categories[0].category, 'rule_knowledge');
    assert.equal(burn.categories[0].daysUntilExhaustion, 45);

    const fairPlay = summarizeFairPlayQueue({
        summary: { total_signals: 120, flagged_signals: 2, high_risk_signals: 1 },
        flagged_sessions: [
            { session_id: 's1', display_name: 'FastClick', mode: 'pvp', risk_score: 84, risk_flags: ['inhuman_answer_speed'] },
        ],
        user_aggregates: [
            { display_name: 'FastClick', flagged_sessions: 2, high_risk_sessions: 1, max_risk_score: 84 },
        ],
    });
    assert.equal(fairPlay.highRiskSignals, 1);
    assert.equal(fairPlay.flaggedSessions[0].riskScore, 84);

    const nowMs = Date.parse('2026-12-02T00:00:00Z');
    const freshness = detectStaleAndDuplicateQuestions([
        { id: 'q1', category: 'poker_history', question: 'Who currently holds the most WSOP bracelets of all time?', created_at: '2025-01-01T00:00:00Z' },
        { id: 'q2', category: 'poker_history', question: 'In what year did Chris Moneymaker win the WSOP Main Event championship?', created_at: '2026-10-01T00:00:00Z' },
        { id: 'q3', category: 'poker_history', question: 'In what year did Chris Moneymaker win the WSOP Main Event championship?!', created_at: '2026-10-02T00:00:00Z' },
    ], nowMs);
    assert.equal(freshness.staleCount, 1);
    assert.equal(freshness.nearDuplicateCount, 1);

    // Verify API & Admin dashboard wiring
    const apiSrc = readText('pages/api/admin/trivia-ops-watchdog.js');
    assert.match(apiSrc, /trivia_ledger_health_v1/);
    assert.match(apiSrc, /trivia_integrity_review_queue_v1/);
    assert.match(apiSrc, /trivia_question_calibration_report_v1/);

    const adminPageSrc = readText('pages/admin/trivia-pool.js');
    assert.match(adminPageSrc, /data-ops-preflight="true"/);
    assert.match(adminPageSrc, /data-ops-burn-rate="true"/);
    assert.match(adminPageSrc, /data-ops-fair-play="true"/);
    assert.match(adminPageSrc, /data-ops-freshness="true"/);
    assert.doesNotMatch(adminPageSrc, /[—–]/);
});
