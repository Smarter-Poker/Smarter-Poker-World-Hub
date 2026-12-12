/**
 * Permanent Forensic Hardening & UI Craft Regression Laws (2026-12-05)
 *
 * Locks down every single P0/P1/P2 root cause and UI upgrade uncovered during
 * the 4-agent post-Wave-G forensic audit so none of them can ever regress:
 *   LAW 1: React Rules-of-Hooks order + Friend Ghost banner & autostart gating in [mode].js
 *   LAW 2: Server-side MFA + canCurate enforcement + question hydration + memoized admin fetch
 *   LAW 3: Leak Profile DB column parity (`total_answered`/`correct_count`), exact Elo & lifetime stats
 *   LAW 4: Offline Study Deck camelCase parity, 5xx fallback, account-switch wipe & `?tab=` parsing
 *   LAW 5: Nightly Finalist Recap OG DTO parity (`tournamentId`/`entrantId`), settled gate & answer locks
 *   LAW 6: Real DB-schema Fair-Play anomaly detection & real Friend Ghost splits/pacing
 *   LAW 7: `fourColorDeck` end-to-end propagation, `StrategyTrivia` auto-advance & Share Modal polish
 *   LAW 8: JSON Feed 1.1 `id` spec, `trivia_embed` ref, SEO `educationalLevel`, XFO `/embed` & UI craft
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { buildTriviaLeakProfile } from '../src/lib/trivia/leakProfileModel.mjs';
import {
    loadOfflineStudyDeck,
    saveOfflineStudyDeck,
} from '../src/lib/trivia/offlineStudyCache.mjs';
import {
    isDrillableStudyItem,
    partitionStudyDeck,
    resolveStudyQueryParams,
} from '../src/lib/trivia/studySpacedRepetition.mjs';
import { scoreSessionIntegrityAnomaly } from '../src/lib/trivia/integrityAnomalyModel.mjs';
import { buildQuizFeedJson } from '../src/lib/trivia/quizFeedBuilders.mjs';
import { ALLOWED_TRIVIA_REFS, normalizeTriviaRef } from '../src/lib/trivia/referralAttribution.mjs';
import { buildQuizSchema } from '../src/lib/seo/quizStructuredData.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

function read(rel) {
    return fs.readFileSync(path.join(ROOT, rel), 'utf8');
}

function createMemoryStorage() {
    const map = new Map();
    return {
        getItem: (k) => (map.has(k) ? map.get(k) : null),
        setItem: (k, v) => { map.set(k, String(v)); },
        removeItem: (k) => { map.delete(k); },
    };
}

test('FORENSIC 2026-12-05 LAW 1: [mode].js obeys React Rules of Hooks (zero hooks after early returns) and surfaces friend ghost state', () => {
    const modeSrc = read('pages/hub/trivia/[mode].js');
    const firstEarlyReturnIdx = modeSrc.indexOf('if (isSurvivalSlug) return null;');
    assert.ok(firstEarlyReturnIdx > 0, '[mode].js must keep survival early return anchor');

    const afterEarlyReturn = modeSrc.slice(firstEarlyReturnIdx);
    const forbiddenHooksAfterReturn = [
        /\buseState\s*\(/,
        /\buseEffect\s*\(/,
        /\buseMemo\s*\(/,
        /\buseCallback\s*\(/,
        /\buseRef\s*\(/,
    ];
    for (const re of forbiddenHooksAfterReturn) {
        assert.equal(
            re.test(afterEarlyReturn),
            false,
            `[mode].js MUST NOT call ${re} after conditional early return 'if (isSurvivalSlug) return null;'`,
        );
    }

    assert.match(modeSrc, /friendGhostStatus === 'loading'/, '?autostart=1 must wait while friend ghost is loading');
    assert.match(modeSrc, /data-friend-ghost-banner="true"/, 'Ready screen must surface Friend Ghost status banner');
});

test('FORENSIC 2026-12-05 LAW 2: /api/admin/trivia-reports-workbench enforces canCurate, valid MFA (client + mfaGate.ok), question hydration & memoized admin fetch', () => {
    const apiSrc = read('pages/api/admin/trivia-reports-workbench.js');
    assert.match(apiSrc, /if\s*\(\s*!operator\.canCurate\s*\)/, 'POST must enforce operator.canCurate');
    assert.match(
        apiSrc,
        /requireMfaEnrolled\s*\(\s*req\s*,\s*client\s*,\s*operator\.user\s*\)/,
        'POST must pass Supabase client (never res) as 2nd arg to requireMfaEnrolled',
    );
    assert.doesNotMatch(
        apiSrc,
        /requireMfaEnrolled\s*\(\s*req\s*,\s*res\b/,
        'Passing res to requireMfaEnrolled causes TypeError and silently bypasses MFA',
    );
    assert.match(apiSrc, /if\s*\(\s*!mfaGate\?\.ok\s*\)/, 'POST must inspect mfaGate.ok (never truthy object !mfa)');
    assert.match(apiSrc, /requiresMfa:\s*true/, 'Failed MFA check must return requiresMfa: true');
    assert.match(apiSrc, /\.from\('trivia_questions'\)/, 'GET must hydrate reported question prompt/options from trivia_questions');

    const panelSrc = read('src/components/trivia/admin/AdminPlayerReportsPanel.jsx');
    assert.match(panelSrc, /payload\?\.requiresMfa === true/, 'AdminPlayerReportsPanel must surface MFA step-up challenge');
    assert.match(panelSrc, /\/auth\/mfa/, 'AdminPlayerReportsPanel must link operators to /auth/mfa');

    const poolSrc = read('pages/admin/trivia-pool.js');
    assert.match(poolSrc, /const adminPanelFetchWithAuth = useCallback\(/, 'trivia-pool.js must memoize fetchWithAuth passed to lazy admin panels');
});

test('FORENSIC 2026-12-05 LAW 3: Leak Profile consumes real trivia_category_mastery columns (`total_answered`, `correct_count`) and stats.js formats exact integer Elo', () => {
    const profile = buildTriviaLeakProfile({
        categoryStats: [
            { category: 'icm_chip_ev', total_answered: 10, correct_count: 4 },
            { category: 'gto_scenarios', total_answered: 12, correct_count: 11 },
        ],
    });
    assert.equal(profile.hasData, true);
    assert.equal(profile.biggestLeak?.category, 'icm_chip_ev');
    assert.equal(profile.strongest?.category, 'gto_scenarios');
    assert.match(profile.studyHref, /tab=weakest_category/);
    assert.match(profile.studyHref, /drill=1/);
    assert.doesNotMatch(profile.trainingHref, /\?.*\?/, 'trainingHref must never emit double query-string ?');

    const cardSrc = read('src/components/trivia/TriviaLeakProfileCard.jsx');
    assert.match(cardSrc, /row\.total_answered/, 'TriviaLeakProfileCard must read trivia_category_mastery.total_answered');
    assert.match(cardSrc, /row\.correct_count/, 'TriviaLeakProfileCard must read trivia_category_mastery.correct_count');
    assert.match(cardSrc, /role="progressbar"/, 'TriviaLeakProfileCard must render accessible readiness progress meter');

    const statsSrc = read('pages/hub/trivia/stats.js');
    assert.match(
        statsSrc,
        /Math\.round\(Number\(pvpViewerRating\.elo\)\)\.toLocaleString\('en-US'\)/,
        'stats.js must format PvP Elo as exact integer (never compact 1.2K)',
    );
    assert.match(statsSrc, /setUpheldReportCount\(0\)/, 'stats.js must clear upheldReportCount on direct account switch');
});

test('FORENSIC 2026-12-05 LAW 4: Offline Study Deck emits canonical camelCase fields accepted by partitionStudyDeck & isDrillableStudyItem, and study.js supports ?tab=', () => {
    const store = createMemoryStorage();
    const uid = 'user-offline-camel-12345';
    const sample = [
        {
            questionId: 'q-camel-1',
            question: 'What Is Pot Odds?',
            options: ['25%', '33%', '40%', '50%'],
            correctIndex: 1,
            explanation: 'Calling 50 into 150 total pot requires 33% equity.',
            category: 'icm_chip_ev',
            categoryLabel: 'ICM & Chip EV',
            difficulty: 'medium',
            missCount: 3,
        },
    ];
    const saved = saveOfflineStudyDeck(uid, sample, { storage: store });
    assert.equal(saved.saved, 1);

    const loaded = loadOfflineStudyDeck(uid, { storage: store });
    assert.equal(loaded.items.length, 1);
    assert.equal(loaded.items[0].questionId, 'q-camel-1');
    assert.equal(loaded.items[0].correctIndex, 1);
    assert.equal(loaded.items[0].missCount, 3);
    assert.equal(isDrillableStudyItem(loaded.items[0]), true);

    const partition = partitionStudyDeck(loaded.items, {}, Date.now());
    assert.equal(partition.counts.all, 1);
    assert.equal(partition.counts.dueToday, 1);

    const parsed = resolveStudyQueryParams({ tab: 'weakest_category', category: 'icm_chip_ev', drill: '1' });
    assert.equal(parsed.tab, 'weakest_category');
    assert.equal(parsed.category, 'icm_chip_ev');
    assert.equal(parsed.autoDrill, true);

    const studySrc = read('pages/hub/trivia/study.js');
    assert.match(studySrc, /resp\.status >= 500 && hydrateFromOfflineCache/, 'study.js must fall back to offline cache on 5xx responses');
    assert.match(studySrc, /prevUserIdRef\.current !== resolved\.id/, 'study.js must wipe previous user offline cache on direct account switch');
});

test('FORENSIC 2026-12-05 LAW 5: Nightly Finalist Recap passes projected tournamentId/entrantId, verifies settled status, and locks same-frame answer double-submits', () => {
    const tournSrc = read('pages/hub/trivia/tournaments.js');
    assert.match(tournSrc, /tournamentId=\{tournament\?\.tournamentId \|\| tournamentId \|\| null\}/);
    assert.match(tournSrc, /entryId=\{myRun\?\.entrant\?\.entrantId \|\| tournament\?\.viewer\?\.entrantId \|\| null\}/);
    assert.doesNotMatch(tournSrc, /entryId=\{myRun\?\.entrant\?\.id\b/, 'Nightly DTO exposes entrantId, never id');
    assert.match(tournSrc, /answerInFlightRef\.current/, 'tournaments.js submitAnswer must enforce synchronous ref lock');

    const ogSrc = read('pages/api/trivia/og-result-card.js');
    assert.match(ogSrc, /entry\.entry_state === 'entered'/, 'Nightly OG recap must require entered state');
    assert.match(ogSrc, /tourney\.lifecycle_state === 'settled'/, 'Nightly OG recap must require settled or eliminated finish');

    const pvpSrc = read('src/components/trivia/pvp/PvpCompetitiveExperience.jsx');
    assert.match(pvpSrc, /answerInFlightRef\.current/, 'PvpCompetitiveExperience handleAnswer must enforce synchronous ref lock');
    assert.match(pvpSrc, /eloTier=\{settledEloDelta\?\.tierAfter \|\| postMatchRating\?\.tier \|\| null\}/);
});

test('FORENSIC 2026-12-05 LAW 6: Integrity anomaly scorer reads real RPC columns and Daily Ghost queries trivia_session_results + honors friend pacing', () => {
    const rpcRow = {
        session_id: '11111111-1111-4111-8111-111111111111',
        user_id: '22222222-2222-4222-8222-222222222222',
        mode: 'tournaments',
        accuracy_pct: 95,
        avg_answer_ms: 480,
        min_answer_ms: 320,
        fast_correct_count: 6,
        copy_attempt_count: 2,
        paste_attempt_count: 1,
        tab_blur_count: 4,
        risk_score: 0,
    };
    const scored = scoreSessionIntegrityAnomaly(rpcRow);
    assert.equal(scored.tier, 'critical');
    assert.ok(scored.reasons.some((r) => /Sub-600ms/.test(r)), 'Must detect sub-600ms avg_answer_ms on real RPC row');
    assert.ok(scored.reasons.some((r) => /Clipboard Signal \(3\)/.test(r)), 'Must detect copy_attempt_count + paste_attempt_count');

    const ghostApiSrc = read('pages/api/trivia/daily-ghost.js');
    assert.match(ghostApiSrc, /\.from\('trivia_session_results'\)/, 'daily-ghost.js must query trivia_session_results for real Engine v3 splits');
    assert.match(ghostApiSrc, /api_response_v1\?\.perQuestion/, 'daily-ghost.js must read legacy api_response_v1.perQuestion fallback');
    assert.match(ghostApiSrc, /entry\?\.wasCorrect/, 'daily-ghost.js must read wasCorrect field');

    const ghostCompSrc = read('src/components/trivia/GhostOpponent.jsx');
    assert.match(ghostCompSrc, /friendGhostRef\.current\?\.perQuestionOutcomes\?\.\[currentQuestionIndex\]\?\.elapsedMs/);
    assert.match(ghostCompSrc, /data-friend-ghost=\{friendGhost \? 'true' : undefined\}/);
});

test('FORENSIC 2026-12-05 LAW 7: fourColorDeck propagates cleanly across mount, storage, pills, quiz/embed & canvas; StrategyTrivia auto-advances; ShareResultCardModal is leak-free', () => {
    const cardSvgSrc = read('src/components/trivia/PokerCardSvg.jsx');
    assert.match(cardSvgSrc, /isFourColorDeckEnabled\(\)/);
    assert.match(cardSvgSrc, /addEventListener\('storage'/);

    const consoleCss = read('src/styles/worlds/trivia-console.css');
    assert.match(consoleCss, /html\[data-trivia-four-color-deck='false'\] \.trivia-card-pill--diamonds/);
    assert.match(consoleCss, /html\[data-trivia-four-color-deck='false'\] \.trivia-card-pill--clubs/);

    const canvasSrc = read('src/components/trivia/DeterministicGtoVisualCard.jsx');
    assert.match(canvasSrc, /suitCanvasColor\(card\.suit, isFourColorDeckEnabled\(\)\)/);

    const strategySrc = read('src/components/trivia/StrategyTrivia.jsx');
    assert.match(strategySrc, /isRevealDialog=\{true\}/);
    assert.match(strategySrc, /:not\(\[data-reveal-dialog="true"\]\)/);

    const endlessSrc = read('pages/hub/trivia/endless.js');
    assert.doesNotMatch(endlessSrc, /heartbeatIntervalRef/, 'Dead heartbeatIntervalRef removed from endless.js');
    assert.match(endlessSrc, /ownedPersistable/, 'endless.js must persist only locally owned settings keys');

    const survivalSrc = read('pages/hub/trivia/survival-game.js');
    assert.doesNotMatch(survivalSrc, /heartbeatIntervalRef/, 'Dead heartbeatIntervalRef removed from survival-game.js');
    assert.match(survivalSrc, /ownedPersistable/, 'survival-game.js must persist only locally owned settings keys');

    const resultSrc = read('src/components/trivia/TriviaResult.jsx');
    assert.match(resultSrc, /elapsedSeconds=/, 'TriviaResult must forward elapsedSeconds to ShareResultCardModal');

    const shareSrc = read('src/components/trivia/ShareResultCardModal.jsx');
    assert.match(shareSrc, /resetTimersRef/, 'ShareResultCardModal must track per-action reset timers');
    assert.match(shareSrc, /aspectRatio:\s*'1200 \/ 630'/, 'ShareResultCardModal must reserve 1200/630 box to prevent CLS');
});

test('FORENSIC 2026-12-05 LAW 8: JSON Feed 1.1 id contract, trivia_embed referral attribution, SEO educationalLevel, XFO /embed scoping & UI craft', () => {
    const feed = buildQuizFeedJson();
    assert.ok(feed.items.length >= 30);
    for (const item of feed.items) {
        assert.equal(typeof item.id, 'string');
        assert.ok(item.id.startsWith('https://smarter.poker/hub/trivia/quiz/'));
        assert.equal(typeof item.summary, 'string');
        assert.equal(typeof item.content_text, 'string');
    }

    assert.ok(ALLOWED_TRIVIA_REFS.includes('trivia_embed'));
    assert.equal(normalizeTriviaRef('trivia_embed'), 'trivia_embed');

    const schema = buildQuizSchema({ path: '/hub/trivia/quiz/icm-bubble-basics', educationalLevel: 'Advanced' });
    const quizNode = schema['@graph'].find((n) => n['@type'] === 'Quiz');
    assert.equal(quizNode?.educationalLevel, 'Advanced');

    const nextCfg = read('next.config.js');
    assert.match(nextCfg, /source:\s*'\/\(\(\?!embed\(\?:\/\|\$\)\)\.\*\)'/);
    const vercelCfg = read('vercel.json');
    assert.match(vercelCfg, /"source":\s*"\/\(\(\?!embed\(\?:\/\|\$\)\)\.\*\)"/);

    const quizIndexSrc = read('pages/hub/trivia/quiz/index.js');
    assert.match(quizIndexSrc, /data-quiz-empty-state="true"/);

    const quizTopicSrc = read('pages/hub/trivia/quiz/[topic].js');
    assert.match(quizTopicSrc, /useTriviaPreferenceRuntime\(\)/);
    assert.match(quizTopicSrc, /educationalLevel:\s*topic\.educationalLevel/);
    assert.match(quizTopicSrc, /escapeHtmlAttr\(topic\.title\)/);

    const embedSrc = read('pages/embed/trivia-quiz/[topic].js');
    assert.match(embedSrc, /useTriviaPreferenceRuntime\(\)/);
    assert.match(embedSrc, /role="progressbar"/);

    const reviewSrc = read('src/components/trivia/PostSettlementReviewDrawer.jsx');
    assert.match(reviewSrc, /<TriviaCardText/);
    assert.match(reviewSrc, /copiedSpotTimerRef/);
    assert.match(reviewSrc, /Missed Only/);

    const gameSrc = read('src/components/trivia/TriviaGame.jsx');
    assert.match(gameSrc, /mtt_situations:/);
    assert.match(gameSrc, /gto_scenarios:/);
});
