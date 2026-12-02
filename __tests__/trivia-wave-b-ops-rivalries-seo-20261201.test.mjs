/**
 * Wave B Master Trivia Roadmap Hardening & Contract Tests (2026-12-01)
 *
 * Permanent behavioral and source-contract guards covering:
 *  B1. Server-backed all-time PvP Rivalries (/api/trivia/pvp/rivalries + client wiring)
 *  B2. Ops Watchdog, Push Outbox Monitor, Empirical Outlier Detector & Post-Nightly Scorecard
 *  B3. Public SEO/AEO Poker Quiz Landing Pages (/hub/trivia/quiz/[topic])
 *  B4. Playwright Mobile + Desktop Trivia E2E Smoke Spec & Project Registration
 *  B5. 8 PM CT Thundering-Herd Load Benchmark CLI (read-only allowlist & latency percentiles)
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
    ACTIVE_TRIVIA_CRONS,
    buildPostNightlyScorecard,
    detectEmpiricalOutliers,
    evaluateCronWatchdog,
    summarizePushOutboxHealth,
} from '../src/lib/trivia/opsWatchdogModel.mjs';
import {
    getPublicQuizTopic,
    listPublicQuizTopics,
} from '../src/lib/trivia/publicQuizTopics.mjs';
import {
    parseBenchmarkArgs,
    percentile,
    summarizeLatencySamples,
} from '../scripts/trivia/benchmark-round-open-load.mjs';

const ROOT = process.cwd();

function readText(relPath) {
    return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

test('B1: /api/trivia/pvp/rivalries preserves Fortress API invariants and is wired into PvpCompetitiveExperience', () => {
    const routeSrc = readText('pages/api/trivia/pvp/rivalries.js');
    assert.match(routeSrc, /req\.method !== 'GET'/);
    assert.match(routeSrc, /isTriviaPvpReleased/);
    assert.match(routeSrc, /applyRateLimit/);
    assert.match(routeSrc, /Cache-Control.*private, no-store, max-age=0/);
    assert.match(routeSrc, /getServerUserWithFallback/);
    assert.match(routeSrc, /trivia_pvp_history_v1/);
    assert.match(routeSrc, /toPvpHistoryDto/);
    assert.match(routeSrc, /buildPvpRivalryCards/);
    assert.doesNotMatch(routeSrc, /\.from\(/, 'rivalries route must read via authoritative trivia_pvp_history_v1 RPC, not direct table reads');

    const handlerSrc = readText('src/lib/trivia/pvpApiHandler.js');
    assert.doesNotMatch(handlerSrc, /\.from\(/, 'pvpApiHandler.js must never contain direct .from() calls');

    const uiSrc = readText('src/components/trivia/pvp/PvpCompetitiveExperience.jsx');
    assert.match(uiSrc, /\/api\/trivia\/pvp\/rivalries\?limit=8/);
    assert.match(uiSrc, /data-pvp-rivalries-source=/);
    assert.match(uiSrc, /data-pvp-scouting-source=/);
});

test('B2: opsWatchdogModel accurately evaluates crons, push outbox, empirical outliers, and post-nightly scorecard', () => {
    const nowMs = Date.parse('2026-12-02T06:00:00Z');

    // Empty cron_health_log yields no_telemetry (never false-alarming)
    const emptyCron = evaluateCronWatchdog([], nowMs);
    assert.equal(emptyCron.status, 'no_telemetry');
    assert.equal(emptyCron.alertCount, 0);

    // Retired trivia-tournament-tick is ignored; overdue & error are flagged
    const cronEval = evaluateCronWatchdog([
        { cron_name: 'trivia-tournament-tick', last_run_at: '2026-11-01T00:00:00Z', last_status: 'error', error_message: 'retired' },
        { cron_name: 'generate-trivia', last_run_at: '2026-12-02T04:30:00Z', last_status: 'ok', last_duration_ms: 4200 },
        { cron_name: 'trivia-pool-guard', last_run_at: '2026-12-02T05:00:00Z', last_status: 'ok', last_duration_ms: 850 },
        { cron_name: 'trivia-economy-audit', last_run_at: '2026-12-02T05:30:00Z', last_status: 'ok', last_duration_ms: 900 },
        { cron_name: 'push-dispatch', last_run_at: '2026-12-02T05:15:00Z', last_status: 'ok', last_duration_ms: 300 },
    ], nowMs);
    assert.equal(cronEval.jobs.length, ACTIVE_TRIVIA_CRONS.length);
    assert.equal(cronEval.healthyCount, 3);
    assert.equal(cronEval.alertCount, 1);
    assert.equal(cronEval.status, 'degraded');
    assert.equal(cronEval.jobs.find((j) => j.name === 'push-dispatch')?.status, 'overdue');

    // Push outbox health detects failed & stale pending rows
    const pushHealth = summarizePushOutboxHealth([
        { event: 'trivia_nightly_reminder', status: 'sent', attempts: 1, created_at: '2026-12-02T01:57:00Z' },
        { event: 'trivia_round_open', status: 'failed', attempts: 3, failure_reason: '410 Gone', created_at: '2026-12-02T02:00:00Z' },
        { event: 'trivia_round_open', status: 'pending', attempts: 0, created_at: '2026-12-02T05:30:00Z' },
    ], [
        { job: 'push-dispatch', started_at: '2026-12-02T05:55:00Z', finished_at: '2026-12-02T05:55:04Z', claimed: 5, sent: 4, failed: 1, skipped: 0 },
    ], nowMs);
    assert.equal(pushHealth.status, 'alert');
    assert.equal(pushHealth.sent, 1);
    assert.equal(pushHealth.failed, 1);
    assert.equal(pushHealth.stalePending, 1);
    assert.equal(pushHealth.recentFailures.length, 1);

    // Empirical outlier detector flags < 15% and > 96% with >= 30 human answers only
    const lookup = new Map([
        ['q-hard', { category: 'icm_chip_ev', difficulty: 'hard', question: 'Hard ICM Spot' }],
        ['q-easy', { category: 'poker_history', difficulty: 'easy', question: 'Easy History Spot' }],
    ]);
    const outlierReport = detectEmpiricalOutliers([
        { question_id: 'q-small', human_answers: 10, human_correct: 0 },
        { question_id: 'q-ok', human_answers: 50, human_correct: 30 },
        { question_id: 'q-hard', human_answers: 40, human_correct: 4 },
        { question_id: 'q-easy', human_answers: 50, human_correct: 49 },
    ], lookup, { minAnswers: 30 });
    assert.equal(outlierReport.totalEvaluated, 3);
    assert.equal(outlierReport.outlierCount, 2);
    assert.equal(outlierReport.tooHardCount, 1);
    assert.equal(outlierReport.tooEasyCount, 1);
    assert.equal(outlierReport.outliers[0].questionPreview, 'Hard ICM Spot');

    // Post-Nightly scorecard summarizes settled + next scheduled + pool alerts
    const scorecard = buildPostNightlyScorecard({
        events: [
            { id: 't1', local_date: '2026-12-01', state: 'settled', entry_fee: 100, human_entrants: 12, horse_entrants: 244, prize_pool: 23040 },
            { id: 't2', local_date: '2026-12-02', state: 'scheduled', entry_fee: 100, human_entrants: 4, horse_entrants: 0, prize_pool: 23040 },
        ],
    }, {
        eligible_pool: 1950,
        tournament_256: true,
        review_queue: 12,
        reports_open_valid: 0,
        sessions_stale_open: 0,
        repeat_rate_7d: 0.01,
        invalid_question_voids_24h: 0,
    });
    assert.equal(scorecard.latestSettled?.localDate, '2026-12-01');
    assert.equal(scorecard.nextScheduled?.entryFee, 100);
    assert.equal(scorecard.alerts.length, 0);
});

test('B2: /api/admin/trivia-ops-watchdog and /admin/trivia-pool watchdog tab obey Fortress Admin & #SMARTERDESIGN laws', () => {
    const apiSrc = readText('pages/api/admin/trivia-ops-watchdog.js');
    assert.match(apiSrc, /req\.method !== 'GET'/);
    assert.match(apiSrc, /applyRateLimit/);
    assert.match(apiSrc, /Cache-Control.*private, no-store, max-age=0/);
    assert.match(apiSrc, /trivia_operator_context_v1/);
    assert.match(apiSrc, /requireAdminSecret/);
    assert.match(apiSrc, /trivia_question_answer_stats/);
    assert.match(apiSrc, /trivia_tournament_schedule_v1/);
    assert.match(apiSrc, /trivia_question_health_v1/);

    const pageSrc = readText('pages/admin/trivia-pool.js');
    assert.match(pageSrc, /id: 'watchdog'/);
    assert.match(pageSrc, /\/api\/admin\/trivia-ops-watchdog/);
    assert.match(pageSrc, /data-trivia-ops-watchdog="true"/);
    assert.doesNotMatch(pageSrc, /[—–]/, 'admin trivia-pool page must contain zero em/en-dashes');
    assert.doesNotMatch(pageSrc, /#22c55e/i, 'admin trivia-pool page must never use retired green #22c55e');
});

test('B3: Public SEO/AEO poker quiz landing pages obey title, description, schema, and cache laws', () => {
    const topics = listPublicQuizTopics();
    assert.ok(topics.length >= 4, 'Expected at least 4 curated public SEO quiz topics');

    const seenTitles = new Set();
    for (const topic of topics) {
        assert.ok(getPublicQuizTopic(topic.slug), `Topic lookup failed for ${topic.slug}`);
        assert.ok(topic.title.length <= 44, `Raw title too long (${topic.title.length} > 44): ${topic.title}`);
        assert.ok((`${topic.title} | Smarter.Poker`).length <= 60, `Shipped title > 60 chars: ${topic.title}`);
        assert.ok(topic.description.length >= 110, `Description too short (${topic.description.length} < 110): ${topic.slug}`);
        assert.doesNotMatch(topic.title, /[—–&]/, `Title must not include em/en-dashes or ampersands: ${topic.title}`);
        assert.doesNotMatch(topic.title, /smarter\.poker/i, `Raw title must not double-brand: ${topic.title}`);
        assert.ok(!seenTitles.has(topic.title), `Duplicate topic title: ${topic.title}`);
        seenTitles.add(topic.title);

        assert.equal(topic.questions.length, 5, `Topic ${topic.slug} should have 5 questions`);
        for (const q of topic.questions) {
            assert.equal(q.options.length, 4);
            assert.ok(q.correctIndex >= 0 && q.correctIndex < 4);
            assert.ok(q.explanation.length >= 25);
        }
    }

    const pageSrc = readText('pages/hub/trivia/quiz/[topic].js');
    assert.match(pageSrc, /SEOHead/);
    assert.match(pageSrc, /buildQuizSchema/);
    assert.match(pageSrc, /setPublicSeoHtmlCache/);
    assert.match(pageSrc, /getServerSideProps/);
    assert.doesNotMatch(pageSrc, /[—–]/);
});

test('B4 & B5: Playwright Wave B smoke spec and 8 PM CT read-only load benchmark CLI are registered and accurate', () => {
    const pwConfig = readText('playwright.config.ts');
    assert.match(pwConfig, /name:\s*'trivia-wave-b-smoke'/);
    assert.match(pwConfig, /trivia-wave-b-smoke\\\.spec\\\.ts/);

    const smokeSpec = readText('e2e/trivia-wave-b-smoke.spec.ts');
    assert.match(smokeSpec, /390/);
    assert.match(smokeSpec, /1440/);
    assert.match(smokeSpec, /\/hub\/trivia\/quiz\/icm-bubble-basics/);

    const defaults = parseBenchmarkArgs([]);
    assert.equal(defaults.endpoint, '/api/trivia/nightly/schedule');
    assert.throws(() => parseBenchmarkArgs(['--endpoint=/api/trivia/nightly/enter']));

    assert.equal(percentile([10, 20, 30, 40, 100], 50), 30);
    assert.equal(percentile([10, 20, 30, 40, 100], 95), 100);

    const summary = summarizeLatencySamples([
        { status: 200, ms: 42 },
        { status: 200, ms: 58 },
        { status: 503, ms: 120 },
    ]);
    assert.equal(summary.total, 3);
    assert.equal(summary.errors, 1);
    assert.equal(summary.p50Ms, 58);
});
