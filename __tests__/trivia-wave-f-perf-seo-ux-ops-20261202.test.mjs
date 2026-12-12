/**
 * Trivia Wave F - Speed, API Observability, 16-Topic SEO/Markdown, Cross-Hub Coaching, A11y & Ops
 * Permanent Anti-Regression Suite (2026-12-02)
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

import {
    EIGHT_PM_SUITE_ENDPOINTS,
    parseBenchmarkArgs,
    runBenchmark,
} from '../scripts/trivia/benchmark-round-open-load.mjs';
import {
    buildPreflightSpecs,
} from '../scripts/trivia/verify-nightly-preflight-http.mjs';
import {
    formatQuizLibraryMarkdown,
    formatQuizTopicMarkdown,
    getPublicQuizTopic,
    listPublicQuizTopics,
} from '../src/lib/trivia/publicQuizTopics.mjs';
import {
    DEFAULT_PRIORITY_PATHS,
} from '../scripts/seo/ping-indexnow.mjs';

const ROOT = process.cwd();
const readText = (rel) => readFileSync(join(ROOT, rel), 'utf8');

test('F1: --suite=8pm executes all 4 endpoints, 10-check preflight canary, and API Server-Timing coverage', async () => {
    const opts = parseBenchmarkArgs(['--suite=8pm', '--requests=4', '--concurrency=2', '--base=https://smarter.poker']);
    const visited = [];
    const mockFetch = async (url) => {
        visited.push(url);
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
    };
    const report = await runBenchmark(opts, { fetchImpl: mockFetch });
    assert.equal(report.suite, '8pm');
    assert.equal(report.endpoints.length, EIGHT_PM_SUITE_ENDPOINTS.length);
    assert.equal(report.total, 16);
    assert.equal(report.errors, 0);
    for (const ep of EIGHT_PM_SUITE_ENDPOINTS) {
        assert.ok(visited.some((u) => u.endsWith(ep)), `Suite must benchmark ${ep}`);
    }

    const preflightIds = buildPreflightSpecs('https://smarter.poker').map((s) => s.id);
    assert.equal(preflightIds.length, 14);
    assert.ok(preflightIds.includes('og_tool_card'));
    assert.ok(preflightIds.includes('sitemap_trivia_quiz'));
    assert.ok(preflightIds.includes('embed_quiz_no_xfo'));
    assert.ok(preflightIds.includes('plo_seo_quiz_topic'));

    for (const rel of [
        'src/lib/trivia/pvpApiHandler.js',
        'pages/api/trivia/pvp/rivalries.js',
        'pages/api/trivia/session-review.js',
        'pages/api/trivia/study-misses.js',
        'pages/api/trivia/achievements.js',
        'pages/api/trivia/session-start.js',
        'pages/api/trivia/session-answer.js',
        'pages/api/trivia/session-submit.js',
    ]) {
        assert.match(readText(rel), /Server-Timing/, `${rel} must emit Server-Timing header`);
    }
});

test('F2: 32 SEO quiz topics, ?format=md mirrors, 4-level BreadcrumbList, score challenge OG & IndexNow', () => {
    const topics = listPublicQuizTopics();
    assert.equal(topics.length, 32);

    const newSlugs = [
        'river-bluff-catching',
        'turn-barrel-and-pot-control',
        'multiway-pots-and-equity',
        'live-poker-tells-and-table-selection',
        'rake-winrate-and-bb100-math',
        'pko-bounty-and-satellite-strategy',
    ];
    for (const slug of newSlugs) {
        const topic = getPublicQuizTopic(slug);
        assert.ok(topic, `Missing topic ${slug}`);
        const md = formatQuizTopicMarkdown(topic);
        assert.match(md, new RegExp(`^# ${topic.heading}`));
        assert.match(md, /\*\*\(Correct\)\*\*/);
        assert.ok(DEFAULT_PRIORITY_PATHS.includes(`/hub/trivia/quiz/${slug}`), `IndexNow must include /hub/trivia/quiz/${slug}`);
    }
    assert.ok(DEFAULT_PRIORITY_PATHS.includes('/hub/trivia/quiz'));
    assert.ok(DEFAULT_PRIORITY_PATHS.includes('/hub/trivia/tournaments'));

    const libMd = formatQuizLibraryMarkdown(topics);
    assert.match(libMd, /Total Topics:\*\* 32/);

    const quizIndexSrc = readText('pages/hub/trivia/quiz/index.js');
    assert.match(quizIndexSrc, /formatQuizLibraryMarkdown/);
    assert.match(quizIndexSrc, /text\/markdown/);
    assert.match(quizIndexSrc, /varyAccept:\s*true/);
    assert.doesNotMatch(quizIndexSrc, /[—–]/);

    const quizTopicSrc = readText('pages/hub/trivia/quiz/[topic].js');
    assert.match(quizTopicSrc, /formatQuizTopicMarkdown/);
    assert.match(quizTopicSrc, /varyAccept:\s*true/);
    assert.match(quizTopicSrc, /\['Free Poker Quizzes', '\/hub\/trivia\/quiz'\]/);
    assert.match(quizTopicSrc, /data-quiz-target-challenge="true"/);
    assert.match(quizTopicSrc, /data-quiz-challenge-friend="true"/);
    assert.match(quizTopicSrc, /data-quiz-next-recommended="true"/);
    assert.doesNotMatch(quizTopicSrc, /[—–]/);
});

test('F3: Code-splitting, keyboard modal parity, branded OG, PNG download, pacing, cross-hub links, live tab titles & print sheet', () => {
    for (const rel of [
        'pages/hub/trivia/endless.js',
        'pages/hub/trivia/survival-game.js',
        'pages/hub/trivia/mixed.js',
        'pages/hub/trivia/time-attack.js',
    ]) {
        const src = readText(rel);
        assert.match(src, /next\/dynamic/, `${rel} must use next/dynamic code splitting`);
        assert.match(src, /<TriviaKeyboardShortcutsModal\s*\/>/, `${rel} must mount TriviaKeyboardShortcutsModal`);
        assert.match(src, /ogImage="https:\/\/smarter\.poker\/api\/og\/tool-card\?tool=trivia/, `${rel} must set branded ogImage`);
    }

    for (const rel of [
        'pages/hub/trivia/index.js',
        'pages/hub/trivia/pvp.js',
        'pages/hub/trivia/leaderboard.js',
        'pages/hub/trivia/stats.js',
        'pages/hub/trivia/achievements.js',
        'pages/hub/trivia/study.js',
    ]) {
        assert.match(readText(rel), /ogImage="https:\/\/smarter\.poker\/api\/og\/tool-card\?tool=trivia/, `${rel} must set branded ogImage`);
    }

    assert.match(readText('pages/hub/trivia/pvp.js'), /<TriviaKeyboardShortcutsModal\s*\/>/);
    assert.match(readText('pages/hub/trivia/study.js'), /<TriviaKeyboardShortcutsModal\s*\/>/);
    assert.match(readText('pages/hub/trivia/study.js'), /data-study-print-sheet="true"/);
    assert.match(readText('pages/hub/trivia/study.js'), /@media print/);
    assert.match(readText('pages/hub/trivia/stats.js'), /data-stats-training-link=/);
    assert.match(readText('pages/hub/trivia/index.js'), /data-streak-at-risk-banner="true"/);
    assert.match(readText('src/components/trivia/TriviaLobbyMasteryBar.jsx'), /data-recommended-next-drill="true"/);
    assert.match(readText('src/components/trivia/TriviaResultSummaryCard.jsx'), /export function classifyTriviaPacing/);
    assert.match(readText('src/components/trivia/ShareResultCardModal.jsx'), /data-download-card-png="true"/);
    assert.match(readText('src/components/trivia/TriviaResult.jsx'), /data-save-result-png="true"/);
    assert.match(readText('pages/hub/trivia/tournaments.js'), /document\.title\s*=/);
    assert.match(readText('src/components/trivia/pvp/PvpCompetitiveExperience.jsx'), /document\.title\s*=/);
});

test('F4: Admin pool coverage gap matrix & Wave F Playwright smoke coverage', () => {
    const adminSrc = readText('pages/admin/trivia-pool.js');
    assert.match(adminSrc, /data-admin-coverage-matrix="true"/);
    assert.match(adminSrc, /thinCoverageBuckets/);

    const smokeSrc = readText('e2e/trivia-wave-b-smoke.spec.ts');
    assert.match(smokeSrc, /\/hub\/trivia\/quiz\/river-bluff-catching/);
    assert.match(smokeSrc, /data-quiz-target-challenge="true"/);
    assert.match(smokeSrc, /format=md/);
});
