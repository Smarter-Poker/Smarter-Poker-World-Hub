/**
 * Trivia Wave E — Attribution, SEO Hub, Dynamic OG, Speed/Audio, Coaching & Ops Polish
 * Permanent Anti-Regression Suite (2026-12-02)
 *
 * Covers:
 *   E1: Referral attribution (referralAttribution.mjs + solo/competitive analytics),
 *       /hub/trivia/quiz SSR index hub + sitemap registration, FAQPage + dynamic OG on
 *       tournaments & [mode], Server-Timing + Vary on pvp/ratings & championship,
 *       expanded 8-check pre-flight CLI & --suite=8pm burst benchmark.
 *   E2: Code-split secondary panels + pre-8-PM idle warmup on tournaments.js,
 *       iOS Safari unlockTriviaAudio + visibilitychange resync on useTriviaTimer,
 *       TimeAttackGame & StrategyTrivia, keyboard shortcuts ('m' mute, '?' help modal),
 *       and Phase9RunReview study bookmark + spoiler-free spot sharing.
 *   E3: Achievements filters, Next Closest Unlock spotlight, sequential Claim All Ready
 *       (preserving exact JSON.stringify({ achievementId }) contract), Lobby Today's
 *       Trivia Checklist, PvP Double Stakes rivalry button, Study 5Q Nightly Warmup
 *       Sprint + Markdown/CSV export + offline pill + Share Spot, Stats 7d vs 30d
 *       Biggest Improvement spotlight, and actionable Leaderboard empty states.
 *   E4: Admin Pool Mobile-Compact filter + badge, 1-click Quarantine A/B on near-duplicate
 *       pairs, secret-free Copy Ops Snapshot, and expanded Playwright Wave B smoke spec.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

import {
    ALLOWED_TRIVIA_REFS,
    buildSpoilerFreeSpotShareText,
    captureTriviaReferral,
    getStoredTriviaReferral,
    normalizeTriviaRef,
} from '../src/lib/trivia/referralAttribution.mjs';
import { buildSoloJourneyEvent } from '../src/lib/trivia/soloJourneyAnalytics.mjs';
import { buildCompetitiveJourneyEvent } from '../src/lib/trivia/competitiveJourneyAnalytics.mjs';
import { resolveTriviaKeyAction } from '../src/lib/trivia/keyboardControlsModel.mjs';
import { computeWeeklyAccuracyImprovement } from '../src/lib/trivia/progressAccount.mjs';
import {
    buildNightlyWarmupSprintDeck,
    formatStudyDeckExport,
} from '../src/lib/trivia/studySpacedRepetition.mjs';
import {
    EIGHT_PM_SUITE_ENDPOINTS,
    parseBenchmarkArgs,
} from '../scripts/trivia/benchmark-round-open-load.mjs';
import { summarySchema } from '../src/lib/seo/summarySchema.js';

const ROOT = process.cwd();
const readText = (rel) => readFileSync(join(ROOT, rel), 'utf8');

test('E1: Referral attribution, /hub/trivia/quiz hub, sitemap, dynamic OG, FAQPage & API Server-Timing', () => {
    assert.ok(ALLOWED_TRIVIA_REFS.includes('trivia_seo_quiz'));
    assert.ok(ALLOWED_TRIVIA_REFS.includes('trivia_invite'));
    assert.equal(normalizeTriviaRef('TRIVIA_SEO_QUIZ'), 'trivia_seo_quiz');
    assert.equal(normalizeTriviaRef('evil_xss_payload'), null);

    const mem = new Map();
    const fakeStorage = {
        getItem: (k) => (mem.has(k) ? mem.get(k) : null),
        setItem: (k, v) => { mem.set(k, String(v)); },
    };
    assert.equal(captureTriviaReferral({ ref: 'trivia_invite' }, fakeStorage), 'trivia_invite');
    assert.equal(getStoredTriviaReferral(fakeStorage), 'trivia_invite');
    assert.equal(captureTriviaReferral({}, fakeStorage), 'trivia_invite');

    const spotShare = buildSpoilerFreeSpotShareText({
        question: 'BTN opens 2.5BB; BB defends. Best flop strategy on Ks 7d 2c?',
        options: ['Range Bet Small', 'Check Always', 'Overbet Pot', 'Open Fold'],
        categoryLabel: 'GTO Scenarios',
        topicSlug: 'gto-3bet-pots',
    });
    assert.match(spotShare, /Smarter\.Poker Spot Check \| GTO Scenarios/);
    assert.match(spotShare, /A\) Range Bet Small/);
    assert.match(spotShare, /\/hub\/trivia\/quiz\/gto-3bet-pots\?ref=trivia_spot/);

    const soloEv = buildSoloJourneyEvent('daily', 'completion', { surface: 'daily', ref: 'trivia_seo_quiz' });
    assert.equal(soloEv.properties.ref, 'trivia_seo_quiz');
    const compEv = buildCompetitiveJourneyEvent('nightly_tournament', 'impression', { source: 'nightly_tournament', ref: 'trivia_invite' });
    assert.equal(compEv.properties.ref, 'trivia_invite');

    // Public quiz index hub & sitemap registration
    const quizIndexSrc = readText('pages/hub/trivia/quiz/index.js');
    assert.match(quizIndexSrc, /CollectionPage/);
    assert.match(quizIndexSrc, /ItemList/);
    assert.match(quizIndexSrc, /setPublicSeoHtmlCache/);
    assert.match(quizIndexSrc, /data-public-quiz-index="true"/);
    assert.doesNotMatch(quizIndexSrc, /[—–]/);

    const sitemapBuilders = readText('src/lib/seo/sitemapBuilders.mjs');
    const sitemapPage = readText('pages/sitemap.xml.js');
    assert.match(sitemapBuilders, /path:\s*'\/hub\/trivia\/quiz'/);
    assert.match(sitemapPage, /path:\s*'\/hub\/trivia\/quiz'/);

    // Unified summarySchema FAQPage node on trivia-tournaments (single graph, no duplicate jsonLd)
    const tournGraph = summarySchema('trivia-tournaments', {
        heading: 'About Nightly Trivia Tournaments',
        lead: 'Nightly 8 PM Central poker trivia brackets.',
    });
    const faqNode = tournGraph['@graph'].find((n) => n && n['@type'] === 'FAQPage');
    assert.ok(faqNode, 'trivia-tournaments summarySchema must emit unified FAQPage node');
    assert.equal(faqNode.mainEntity.length, 4);
    const tournSrc = readText('pages/hub/trivia/tournaments.js');
    assert.doesNotMatch(tournSrc, /jsonLd=\{/, 'tournaments.js must not emit a duplicate jsonLd alongside HubPageSummarySchema');

    // Server-Timing & Vary on pvp/ratings and championship
    const ratingsApi = readText('pages/api/trivia/pvp/ratings.js');
    assert.match(ratingsApi, /res\.setHeader\('Vary', 'Authorization, Cookie'\)/);
    assert.match(ratingsApi, /Server-Timing/);
    const champApi = readText('pages/api/trivia/championship.js');
    assert.match(champApi, /res\.setHeader\('Vary', 'Authorization, Cookie'\)/);
    assert.match(champApi, /Server-Timing/);

    // --suite=8pm burst benchmark
    const suiteOpts = parseBenchmarkArgs(['--suite=8pm', '--requests=20', '--concurrency=8']);
    assert.equal(suiteOpts.suite, '8pm');
    assert.equal(EIGHT_PM_SUITE_ENDPOINTS.length, 4);
});

test('E2: Audio unlock, visibilitychange clock resync, desktop shortcuts modal, code-split panels & Phase9 review', () => {
    const audioSrc = readText('src/lib/trivia/triviaAudio.js');
    assert.match(audioSrc, /export function unlockTriviaAudio/);

    assert.deepEqual(resolveTriviaKeyAction({ key: 'm' }), { type: 'mute' });
    assert.deepEqual(resolveTriviaKeyAction({ key: '?' }), { type: 'help' });

    const kbHookSrc = readText('src/hooks/useTriviaKeyboardControls.js');
    assert.match(kbHookSrc, /unlockTriviaAudio/);
    assert.match(kbHookSrc, /TRIVIA_SHORTCUTS_EVENT/);

    const modalSrc = readText('src/components/trivia/TriviaKeyboardShortcutsModal.jsx');
    assert.match(modalSrc, /data-trivia-shortcuts-modal="true"/);
    assert.doesNotMatch(modalSrc, /[—–]/);

    for (const rel of [
        'src/hooks/useTriviaTimer.js',
        'src/components/trivia/TimeAttackGame.jsx',
        'src/components/trivia/StrategyTrivia.jsx',
    ]) {
        assert.match(readText(rel), /visibilitychange/, `${rel} must resync wall-clock timer on visibilitychange`);
    }

    const tourneySrc = readText('pages/hub/trivia/tournaments.js');
    assert.match(tourneySrc, /HubPageSummarySchema page="trivia-tournaments"/);
    assert.match(tourneySrc, /requestIdleCallback/);
    assert.match(tourneySrc, /TriviaKeyboardShortcutsModal/);
    assert.match(tourneySrc, /captureTriviaReferral/);

    const phase9Src = readText('src/components/trivia/phase9/Phase9RunReview.jsx');
    assert.match(phase9Src, /data-bookmark-question="true"/);
    assert.match(phase9Src, /data-share-poker-spot="true"/);
});

test('E3: Achievements Claim All & filters, Lobby Checklist, PvP Double Stakes, Study Sprint/Export & Stats improvement', () => {
    // Pure weekly accuracy improvement calculation
    const scores = [
        { mode: 'daily', server_verified: true, play_date: '2026-11-15', correct_count: 6, total_questions: 10 },
        { mode: 'daily', server_verified: true, play_date: '2026-12-01', correct_count: 9, total_questions: 10 },
        { mode: 'gto', server_verified: true, play_date: '2026-11-12', correct_count: 8, total_questions: 10 },
        { mode: 'gto', server_verified: true, play_date: '2026-12-02', correct_count: 9, total_questions: 10 },
    ];
    const improvement = computeWeeklyAccuracyImprovement(scores, '2026-12-02');
    assert.equal(improvement.mode, 'daily');
    assert.equal(improvement.priorPct, 60);
    assert.equal(improvement.recentPct, 90);
    assert.equal(improvement.deltaPct, 30);

    // Pure Pre-Nightly 5Q Warmup Sprint & Study Export
    const deck = [
        {
            questionId: 'q-h1',
            question: 'Who won 2003 WSOP?',
            options: ['Moneymaker', 'Farha', 'Ivey', 'Hellmuth'],
            correctIndex: 0,
            category: 'poker_history',
            categoryLabel: 'Poker History',
            difficulty: 'easy',
            missCount: 4,
            explanation: 'Chris Moneymaker won in 2003.',
        },
        {
            questionId: 'q-icm1',
            question: 'ICM bubble risk premium favors which stack?',
            options: ['Chip Leader', 'Medium Stack', 'Short Stack', 'All Equal'],
            correctIndex: 0,
            category: 'icm_chip_ev',
            categoryLabel: 'ICM & Chip EV',
            difficulty: 'hard',
            missCount: 1,
            explanation: 'Chip leaders exert maximum bubble pressure.',
        },
    ];
    const sprint = buildNightlyWarmupSprintDeck(deck, {}, 5, Date.now());
    assert.equal(sprint[0].questionId, 'q-icm1', 'Strategy/ICM misses must lead the Pre-Nightly Warmup Sprint');
    const md = formatStudyDeckExport(deck, 'markdown');
    assert.match(md, /# Smarter\.Poker Personal Trivia Study Deck/);
    const csv = formatStudyDeckExport(deck, 'csv');
    assert.match(csv, /QuestionId,Category,Difficulty,Question,CorrectAnswer,Explanation/);

    const achSrc = readText('pages/hub/trivia/achievements.js');
    assert.match(achSrc, /data-achievement-filters="true"/);
    assert.match(achSrc, /data-achievement-next-unlock="true"/);
    assert.match(achSrc, /data-claim-all-achievements="true"/);
    assert.match(achSrc, /data-achievement-empty-cta="true"/);

    const lobbySrc = readText('pages/hub/trivia/index.js');
    assert.match(lobbySrc, /data-trivia-daily-checklist="true"/);
    assert.match(lobbySrc, /data-quiz-library-link="true"/);
    assert.match(lobbySrc, /href="\/hub\/trivia\/quiz"\s+prefetch=\{false\}/, '/hub/trivia quiz links must set prefetch={false} to preserve the Phase 11 cold mobile query budget');
    assert.match(lobbySrc, /href=\{`\/hub\/trivia\/quiz\/\$\{topic\.slug\}`\}\s+prefetch=\{false\}/);

    const pvpSrc = readText('src/components/trivia/pvp/PvpCompetitiveExperience.jsx');
    assert.match(pvpSrc, /data-pvp-rivalry-double-stakes="true"/);

    const studySrc = readText('pages/hub/trivia/study.js');
    assert.match(studySrc, /data-nightly-warmup-sprint="true"/);
    assert.match(studySrc, /data-study-export="true"/);
    assert.match(studySrc, /data-share-poker-spot="true"/);

    const statsSrc = readText('pages/hub/trivia/stats.js');
    assert.match(statsSrc, /data-weekly-improvement-spotlight="true"/);

    const lbSrc = readText('pages/hub/trivia/leaderboard.js');
    assert.match(lbSrc, /data-leaderboard-empty-cta="true"/);
});

test('E4: Admin Pool Mobile-Compact filter, duplicate quarantine buttons, Copy Ops Snapshot & expanded Playwright smoke', () => {
    const adminSrc = readText('pages/admin/trivia-pool.js');
    assert.match(adminSrc, /data-mobile-compact-filter="true"/);
    assert.match(adminSrc, /data-mobile-readability-badge="true"/);
    assert.match(adminSrc, /data-copy-ops-snapshot="true"/);
    assert.match(adminSrc, /data-quarantine-duplicate="true"/);
    assert.doesNotMatch(adminSrc, /[—–]/);

    const smokeSrc = readText('e2e/trivia-wave-b-smoke.spec.ts');
    assert.match(smokeSrc, /\/hub\/trivia\/quiz'/);
    assert.match(smokeSrc, /data-nightly-season-board="true"/);
    assert.match(smokeSrc, /#trivia-setting-shot-clock-ticks/);
    assert.match(smokeSrc, /\/hub\/trivia\/tournaments\?round=2&tab=bracket/);
});
