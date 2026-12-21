/**
 * Trivia Wave D — Scale, UX Polish, Personalized Coaching & Ops Automation
 * Permanent Anti-Regression Suite (2026-12-02)
 *
 * Covers:
 *   D1: Edge micro-caching & Server-Timing on Nightly GETs, CI Playwright Wave B smoke wiring,
 *       independent Shot-Clock Ticks setting & audio guard, Mobile Shot-Clock readability audit.
 *   D2: Nightly URL deep-links (?event= / ?round=), Copy Bracket Link, Invite A Friend CTA,
 *       color-blind safe BracketPathStrip text markers, Post-Elimination "Why You Busted" card,
 *       and Street/Format spot context chip extraction.
 *   D3: Weak-Spot Smart Practice (computeCategoryWeaknessWeights + buildWeakSpotSmartPracticeDeck),
 *       4th Leaderboard board (Nightly Season via /api/trivia/championship, zero profiles read),
 *       and referral attribution (?ref=trivia_share / ?ref=trivia_seo_quiz).
 *   D4: One-click High-Confidence Re-Tiers (shown_count >= 100), Smarter Horse Realism & 7-Day
 *       Conversion Funnel Scorecard in /api/admin/trivia-ops-watchdog + /admin/trivia-pool,
 *       and 7:50 PM CT Live HTTP Pre-Flight verification CLI.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

import {
    MAX_MOBILE_OPTION_LENGTH,
    MAX_MOBILE_QUESTION_LENGTH,
    auditMobileShotClockReadability,
    rankCurationCandidates,
} from '../src/lib/trivia/questionQualityAudit.mjs';
import {
    buildSpoilerFreeShareGrid,
    buildWeakSpotSmartPracticeDeck,
    computeCategoryWeaknessWeights,
} from '../src/lib/trivia/studySpacedRepetition.mjs';
import {
    summarizeHorseRealismAndFunnel,
} from '../src/lib/trivia/opsWatchdogModel.mjs';
import {
    buildPreflightSpecs,
    parsePreflightArgs,
    runPreflightChecks,
} from '../scripts/trivia/verify-nightly-preflight-http.mjs';

const ROOT = process.cwd();
const readText = (rel) => readFileSync(join(ROOT, rel), 'utf8');

test('D1: Nightly Edge micro-caching, Server-Timing, CI Wave B smoke gate, Shot-Clock Ticks toggle & mobile readability', () => {
    const handlerSrc = readText('src/lib/trivia/nightlyTournamentApiHandler.js');
    assert.match(handlerSrc, /res\.setHeader\('Cache-Control', 'private, no-store, max-age=0'\)/);
    assert.match(handlerSrc, /s-maxage=3, stale-while-revalidate=10/);
    assert.match(handlerSrc, /Vary.*Authorization.*Cookie/);
    assert.match(handlerSrc, /Server-Timing/);

    const workflowSrc = readText('.github/workflows/global-footer-e2e.yml');
    assert.match(workflowSrc, /trivia-wave-b-smoke\.spec\.ts --project=trivia-wave-b-smoke/);
    assert.match(workflowSrc, /trivia-performance-budget\.spec\.ts --project=trivia-performance/);

    const prefsSrc = readText('src/services/triviaPreferences.js');
    assert.match(prefsSrc, /shotClockTicks:\s*true/);
    assert.match(prefsSrc, /'shotClockTicks'/);

    const audioSrc = readText('src/lib/trivia/triviaAudio.js');
    assert.match(audioSrc, /export function isShotClockTicksEnabled/);
    assert.match(audioSrc, /export function setShotClockTicksEnabled/);
    assert.match(audioSrc, /!isShotClockTicksEnabled\(\)/);

    const settingsSrc = readText('pages/hub/trivia/settings.js');
    assert.match(settingsSrc, /trivia-setting-shot-clock-ticks/);
    assert.match(settingsSrc, /label="Shot-Clock Ticks"/);

    // Pure unit check on auditMobileShotClockReadability
    assert.equal(MAX_MOBILE_QUESTION_LENGTH, 220);
    assert.equal(MAX_MOBILE_OPTION_LENGTH, 95);
    const cleanCheck = auditMobileShotClockReadability({
        question: 'CO opens 2.5BB at 30BB effective; BTN 3-bets to 7.5BB. What is CO optimal response with AQs?',
        options: ['4-Bet All-In', 'Call In Position', 'Fold To Pressure', 'Min-Click 4-Bet'],
    });
    assert.equal(cleanCheck.compact, true);
    assert.deepEqual(cleanCheck.warnings, []);

    const bloatedCheck = auditMobileShotClockReadability({
        question: 'X'.repeat(245),
        options: ['Short', 'Y'.repeat(110), 'Option C', 'Option D'],
    });
    assert.equal(bloatedCheck.compact, false);
    assert.ok(bloatedCheck.warnings.includes('verbose_mobile_stem'));
    assert.ok(bloatedCheck.warnings.includes('verbose_mobile_option'));

    const ranked = rankCurationCandidates([
        {
            id: 'q-mobile-1',
            category: 'gto_scenarios',
            difficulty: 'medium',
            question: 'CO opens 2.5BB at 30BB effective; BTN 3-bets to 7.5BB. Best response with AQs?',
            options: ['4-Bet Jam', 'Call 3-Bet', 'Fold Hand', 'Min 4-Bet'],
            correct_index: 1,
            explanation: 'AQs plays strongly as a call vs BTN 3-bet at 30BB effective depth.',
        },
    ]);
    assert.equal(ranked[0].mobileReadability?.compact, true);
});

test('D2: Nightly deep-links, Invite A Friend, Why You Busted, color-blind path markers & spot context chips', () => {
    const tourneySrc = readText('pages/hub/trivia/tournaments.js');
    assert.match(tourneySrc, /router\.query\?\.event/);
    assert.match(tourneySrc, /router\.query\?\.round/);
    assert.match(tourneySrc, /eliminationLeak/);
    assert.match(tourneySrc, /tournamentId=\{tournamentId\}/);
    assert.doesNotMatch(tourneySrc, /\bsupabase\b/, 'tournaments.js must keep zero supabase client references');

    const sectionsSrc = readText('src/components/trivia/tournaments/TournamentSections.jsx');
    assert.match(sectionsSrc, /data-status-marker=\{statusMarker\}/);
    assert.match(sectionsSrc, /data-nightly-invite-friend="true"/);
    assert.match(sectionsSrc, /ref=trivia_invite/);
    assert.match(sectionsSrc, /data-why-you-busted="true"/);
    assert.match(sectionsSrc, /Why You Busted/);
    assert.match(sectionsSrc, /data-copy-bracket-link="true"/);
    assert.match(sectionsSrc, /Copy Bracket Link/);
    assert.doesNotMatch(sectionsSrc, /[—–]/, 'TournamentSections.jsx must contain zero em/en-dashes');

    const spotBarSrc = readText('src/components/trivia/TriviaSpotContextBar.jsx');
    assert.match(spotBarSrc, /extractStreetOrFormatChip/);
    assert.match(spotBarSrc, /ICM Bubble/);
    assert.match(spotBarSrc, /Final Table/);
});

test('D3: Weak-Spot Smart Practice, Nightly Season leaderboard board & referral attribution', () => {
    const masteryRows = [
        { category: 'icm_chip_ev', total_answered: 20, correct_count: 8, mastery_level: 1 },
        { category: 'poker_history', total_answered: 20, correct_count: 19, mastery_level: 4 },
    ];
    const items = [
        {
            questionId: 'q-hist',
            question: 'Who won the 2003 WSOP Main Event?',
            options: ['Chris Moneymaker', 'Sam Farha', 'Phil Ivey', 'Dan Harrington'],
            correctIndex: 0,
            category: 'poker_history',
            missCount: 1,
        },
        {
            questionId: 'q-icm',
            question: 'On the money bubble at 12BB effective, what does ICM reward most?',
            options: ['Survival Equity', 'Thin Marginal Calls', 'Limping Every Hand', 'Open Folding AA'],
            correctIndex: 0,
            category: 'icm_chip_ev',
            missCount: 3,
        },
    ];

    const weights = computeCategoryWeaknessWeights(masteryRows, items);
    assert.equal(weights[0].category, 'icm_chip_ev');
    assert.equal(weights[0].accuracyPct, 40);

    const smartDeck = buildWeakSpotSmartPracticeDeck(items, masteryRows, {}, 10, Date.now());
    assert.equal(smartDeck.questions.length, 2);
    assert.equal(smartDeck.questions[0].questionId, 'q-icm');
    assert.equal(smartDeck.topWeakCategories[0].category, 'icm_chip_ev');

    // Referral attribution on Daily share grid
    const shareText = buildSpoilerFreeShareGrid({
        grid: 'CCWC',
        mode: 'daily',
        modeTitle: 'Daily Trivia',
        correct: 3,
        total: 4,
    });
    assert.match(shareText, /targetScore=3&ref=trivia_share/);

    // Study UI & Leaderboard UI wiring
    const studySrc = readText('pages/hub/trivia/study.js');
    assert.match(studySrc, /trivia_category_mastery/);
    assert.match(studySrc, /data-smart-weak-spot-practice="true"/);
    assert.match(studySrc, /Smart Weak-Spot Practice/);

    const lbSrc = readText('pages/hub/trivia/leaderboard.js');
    assert.match(lbSrc, /const SEASON_BOARD = 'nightly_season'/);
    assert.match(lbSrc, /\/api\/trivia\/championship\?limit=/);
    assert.doesNotMatch(lbSrc, /includeHorses/);
    assert.match(lbSrc, /data-nightly-season-board="true"/);
    assert.match(lbSrc, /data-nightly-season-table="true"/);
    assert.doesNotMatch(lbSrc, /\.from\(['"]profiles['"]\)/, 'leaderboard.js must never query profiles directly');

    const seoQuizSrc = readText('pages/hub/trivia/quiz/[topic].js');
    assert.match(seoQuizSrc, /\/hub\/trivia\/tournaments\?ref=trivia_seo_quiz/);
    assert.match(seoQuizSrc, /\/hub\/trivia\/daily\?ref=trivia_seo_quiz/);
});

test('D4: High-confidence bulk re-tiers, Smarter Horse realism & 7-day funnel scorecard, and 7:50 PM CT HTTP pre-flight CLI', async () => {
    const profileMap = new Map([
        ['h1', { id: 'h1', is_horse: false }],
        ['h2', { id: 'h2', is_horse: false }],
        ['b1', { id: 'b1', is_horse: true }],
    ]);
    const summary = summarizeHorseRealismAndFunnel({
        pvpRatings: [
            { user_id: 'h1', elo: 1400 },
            { user_id: 'h2', elo: 1200 },
            { user_id: 'b1', elo: 1250 },
        ],
        profileMap,
        pvpMatches7d: [
            { id: 'm1', player1_id: 'h1', player2_id: 'b1', winner_id: 'h1', status: 'completed' },
            { id: 'm2', player1_id: 'h2', player2_id: 'b1', winner_id: 'b1', status: 'completed' },
            { id: 'm3', player1_id: 'h1', player2_id: 'h2', winner_id: 'h1', status: 'completed' },
        ],
        dailyScores7d: [
            { user_id: 'h1', play_date: '2026-12-01' },
            { user_id: 'h2', play_date: '2026-12-01' },
            { user_id: 'b1', play_date: '2026-12-01' }, // horse excluded from human funnel
        ],
        nightlyEntrants7d: [
            { participant_id: 'h1', participant_kind: 'human', entry_state: 'entered' },
            { participant_id: 'b1', participant_kind: 'horse', entry_state: 'entered' },
            { participant_id: 'h2', participant_kind: 'human', entry_state: 'refunded' },
        ],
    });
    assert.equal(summary.horseRealism.humanAvgElo, 1300);
    assert.equal(summary.horseRealism.horseAvgElo, 1250);
    assert.equal(summary.horseRealism.eloGap, 50);
    assert.equal(summary.horseRealism.humanVsHorseSettled7d, 2);
    assert.equal(summary.horseRealism.humanWinRateVsHorsesPct, 50);
    assert.equal(summary.horseRealism.status, 'healthy');
    assert.equal(summary.funnel7d.dailyHumanPlayers, 2);
    assert.equal(summary.funnel7d.pvpHumanPlayers, 2);
    assert.equal(summary.funnel7d.nightlyHumanPlayers, 1);
    assert.equal(summary.funnel7d.dailyToNightlyPct, 50);
    assert.equal(summary.funnel7d.dailyToPvpPct, 100);

    const watchdogApiSrc = readText('pages/api/admin/trivia-ops-watchdog.js');
    assert.match(watchdogApiSrc, /summarizeHorseRealismAndFunnel/);
    assert.match(watchdogApiSrc, /trivia_pvp_ratings/);
    assert.match(watchdogApiSrc, /trivia_tournament_entrants/);
    assert.match(watchdogApiSrc, /horseAndFunnel/);

    const adminPoolSrc = readText('pages/admin/trivia-pool.js');
    assert.match(adminPoolSrc, /data-approve-high-confidence-retiers="true"/);
    assert.match(adminPoolSrc, /runHighConfidenceReTiers/);
    assert.match(adminPoolSrc, /data-ops-horse-funnel="true"/);
    assert.doesNotMatch(adminPoolSrc, /[—–]/, 'pages/admin/trivia-pool.js must contain zero em/en-dashes');

    // Verify 7:50 PM CT Pre-Flight CLI argument parsing and validation logic
    const opts = parsePreflightArgs(['--base=https://smarter.poker/', '--timeoutMs=8000']);
    assert.equal(opts.base, 'https://smarter.poker');
    assert.equal(opts.timeoutMs, 8000);
    assert.throws(() => parsePreflightArgs(['--base=javascript:alert(1)']));
    const specs = buildPreflightSpecs('https://smarter.poker');
    assert.equal(specs.length, 20);

    const mockFetch = async (url, init = {}) => {
        const method = String(init?.method || 'GET').toUpperCase();
        if (url.includes('/api/health')) {
            return new Response(JSON.stringify({ commitSha: 'abc123456789' }), { status: 200 });
        }
        if (url.includes('/api/trivia/nightly/schedule')) {
            return new Response(JSON.stringify({ success: true, instances: [{ tournamentId: '11111111-1111-4111-8111-111111111111', state: 'open', entryFee: 100 }] }), {
                status: 200,
                headers: { 'server-timing': 'rpc;dur=12.4, total;dur=18.2', 'cache-control': 'public, s-maxage=3' },
            });
        }
        if (url.includes('/api/trivia/pvp/ratings')) {
            return new Response(JSON.stringify({ success: true, leaderboard: [{ userId: 'u1', elo: 1200 }] }), {
                status: 200,
                headers: { 'server-timing': 'total;dur=14', 'cache-control': 'public, s-maxage=30' },
            });
        }
        if (url.includes('/api/trivia/championship')) {
            return new Response(JSON.stringify({ success: true, items: [{ rank: 1, points: 100 }] }), {
                status: 200,
                headers: { 'server-timing': 'rpc;dur=10, total;dur=12', 'cache-control': 'public, s-maxage=30' },
            });
        }
        if (url.includes('/api/trivia/daily-leaderboard')) {
            return new Response(JSON.stringify({ ok: true, success: true, entries: [] }), {
                status: 200,
                headers: { 'server-timing': 'total;dur=9', 'cache-control': 'public, s-maxage=20, stale-while-revalidate=40' },
            });
        }
        if (url.includes('/api/trivia/leaderboard')) {
            return new Response(JSON.stringify({ ok: true, success: true, entries: [] }), {
                status: 200,
                headers: { 'server-timing': 'total;dur=11', 'cache-control': 'public, s-maxage=30' },
            });
        }
        if (url.includes('/api/trivia/tournament-highlights')) {
            if (url.includes('not-a-uuid')) {
                return new Response(JSON.stringify({ ok: false, error: 'invalid_tournament_id' }), { status: 400 });
            }
            return new Response(JSON.stringify({ ok: false, error: 'tournament_not_settled' }), { status: 409 });
        }
        if (url.includes('/api/trivia/nightly-calendar.ics')) {
            const filename = url.includes('slot=matinee') ? 'smarter-poker-matinee-trivia.ics' : 'smarter-poker-nightly-trivia.ics';
            return new Response('BEGIN:VCALENDAR\r\nRRULE:FREQ=DAILY\r\nEND:VCALENDAR', {
                status: 200,
                headers: {
                    'content-type': 'text/calendar; charset=utf-8',
                    'content-disposition': `attachment; filename="${filename}"`,
                },
            });
        }
        if (url.includes('/api/og/tool-card')) {
            return new Response('PNG', {
                status: 200,
                headers: { 'content-type': 'image/png' },
            });
        }
        if (url.endsWith('/sitemap.xml')) {
            return new Response('<urlset><loc>https://smarter.poker/hub/trivia/quiz</loc><loc>https://smarter.poker/hub/trivia/quiz/icm-bubble-basics</loc></urlset>', {
                status: 200,
                headers: { 'content-type': 'application/xml' },
            });
        }
        if (url.includes('/embed/trivia-quiz/')) {
            return new Response('<div data-trivia-embed-widget="true"></div>', {
                status: 200,
                headers: { 'content-security-policy': "frame-ancestors *" },
            });
        }
        if (url.includes('/embed/trivia-live/')) {
            return new Response('<div data-trivia-live-embed="true"></div>', {
                status: 200,
                headers: { 'content-security-policy': "frame-ancestors *" },
            });
        }
        if (url.includes('/api/ai/trivia')) {
            if (method === 'POST') {
                return new Response(JSON.stringify({ ok: false, error: 'method_not_allowed' }), {
                    status: 405,
                    headers: { allow: 'GET, HEAD, OPTIONS' },
                });
            }
            return new Response(JSON.stringify({ ok: true, sample: 'A♠ K♠ on Q♠ J♠ 2♣ 7♦' }), { status: 200 });
        }
        if (url.includes('/api/trivia/quiz-feed.json')) {
            return new Response(JSON.stringify({
                items: Array.from({ length: 32 }, (_, idx) => ({ id: `t-${idx}`, summary: 'Summary' })),
            }), { status: 200 });
        }
        if (url.endsWith('/hub/trivia/quiz')) {
            return new Response('<html><script type="application/ld+json">{"@type":"CollectionPage","ItemList":true}</script></html>', { status: 200 });
        }
        if (url.includes('/hub/trivia/quiz/')) {
            return new Response('<html><script type="application/ld+json">{}</script></html>', { status: 200 });
        }
        return new Response('<html><h1>Nightly Trivia Tournament</h1></html>', { status: 200 });
    };
    const report = await runPreflightChecks({ base: 'https://smarter.poker', fetchImpl: mockFetch });
    assert.equal(report.ok, true);
    assert.equal(report.passedCount, 20);
});
