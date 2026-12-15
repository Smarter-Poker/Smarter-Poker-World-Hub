import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('WAVE I LAW 1: Community split strips canonical optionPcts pre-answer, remaps display order post-answer, and tournament-highlights fails closed on unsettled events', () => {
    const splitApi = read('pages/api/trivia/community-split.js');
    assert.match(splitApi, /scope:\s*'trivia-community-split'/);
    assert.doesNotMatch(splitApi, /optionPcts\s*:/, 'public community-split API must never emit canonical optionPcts (prevents pre-answer oracle and shuffled mismatch)');

    const remapLib = read('src/lib/trivia/communitySplitRemap.mjs');
    assert.match(remapLib, /export function remapCanonicalOptionPctsToDisplayOrder/);
    assert.match(remapLib, /displayOptionPcts/);

    const sessionAnswer = read('pages/api/trivia/session-answer.js');
    assert.match(sessionAnswer, /communitySplitRemap/);
    assert.match(sessionAnswer, /communitySplit/);

    const triviaGame = read('src/components/trivia/TriviaGame.jsx');
    assert.doesNotMatch(triviaGame, /\/api\/trivia\/community-split\?ids=/, 'TriviaGame must not prefetch community-split on mount before answering');
    assert.match(triviaGame, /communitySplit/);

    const highlightsApi = read('pages/api/trivia/tournament-highlights.js');
    assert.match(highlightsApi, /lifecycle_state/);
    assert.match(highlightsApi, /409/);
    assert.match(highlightsApi, /tournament_not_settled/);
    assert.match(highlightsApi, /private,\s*no-store/);
});

test('WAVE I LAW 2: Admin telemetry grants trivia operators handler auth, fixes 2-option dead distractors, adds POST actions, and ai/trivia enforces method/rate-limit/allowlist', () => {
    const telemetryApi = read('pages/api/admin/trivia-telemetry.js');
    assert.match(telemetryApi, /withAdminSecondFactor\(\s*handler\s*,\s*\{\s*adminSession:\s*'handler'\s*\}\s*\)/);
    assert.match(telemetryApi, /Promise\.all/);
    assert.match(telemetryApi, /apply_empirical_difficulty/);
    assert.match(telemetryApi, /quarantine_question/);
    assert.doesNotMatch(telemetryApi, /\bfull_name\b/, 'admin telemetry must never read profiles.full_name');

    const aiApi = read('pages/api/ai/trivia.js');
    assert.match(aiApi, /405/);
    assert.match(aiApi, /applyRateLimit/);
    assert.match(aiApi, /scope:\s*'ai-trivia'/);

    const adminWrapperLaw = read('__tests__/admin-wrapper-requires-the-admin-role.law.test.mjs');
    assert.match(adminWrapperLaw, /pages\/api\/admin\/trivia-telemetry\.js/);

    const adminOps = read('pages/api/admin/trivia-operations.js');
    assert.doesNotMatch(adminOps, /p_start_date:\s*'2026-11-24'/, 'burn-in scorecard start date must roll dynamically rather than staying frozen at 2026-11-24');
});

test('WAVE I LAW 3: Cross-device Study SRS migration + APIs (study-srs, daily-leaderboard, leaderboard, study-leak-drill) and PvP/caching hardening obey strict service-role and no-full_name contracts', () => {
    const migrationRel = 'supabase/migrations/20261212054443_trivia_wave_i_study_srs_table_and_indexes.sql';
    const migrationSql = read(migrationRel);
    assert.match(migrationSql, /CREATE TABLE IF NOT EXISTS public\.trivia_user_study_srs/);
    assert.match(migrationSql, /idx_trivia_user_study_srs_user_due/);
    assert.match(migrationSql, /idx_trivia_scores_mode_created_user/);
    assert.match(migrationSql, /idx_trivia_scores_daily_play_date/);
    assert.match(migrationSql, /ENABLE ROW LEVEL SECURITY/);

    const installed = JSON.parse(read('supabase/history/installed-after-baseline.json'));
    assert.ok(
        installed.files.some((entry) => entry.path === migrationRel && entry.installedVersion === '20261212054443'),
        'Wave I migration must be pinned in installed-after-baseline.json',
    );

    for (const rel of [
        'pages/api/trivia/study-srs.js',
        'pages/api/trivia/daily-leaderboard.js',
        'pages/api/trivia/leaderboard.js',
        'pages/api/trivia/study-leak-drill.js',
    ]) {
        const src = read(rel);
        const codeOnly = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
        assert.doesNotMatch(codeOnly, /NEXT_PUBLIC_SUPABASE_ANON_KEY/, `${rel} must never fall back to anon key`);
        assert.doesNotMatch(codeOnly, /\bfull_name\b/, `${rel} must never read profiles.full_name`);
        assert.match(src, /applyRateLimit/, `${rel} must apply rate limiting`);
    }

    assert.match(read('pages/api/trivia/pvp-settle-match.js'), /emitTriviaRealtimeBroadcasts/);
    assert.match(read('pages/api/trivia/challenges.js'), /action\s*===\s*'rematch'|'rematch'/);
    assert.match(read('pages/api/trivia/pvp/rivalries.js'), /pvpRivalriesModel/);
    assert.match(read('pages/api/cron/trivia-economy-audit.js'), /Cache-Control/);
    assert.match(read('pages/api/trivia/nightly-calendar\.ics\.js'), /smarter-poker-matinee-trivia\.ics/);
    assert.match(read('src/lib/trivia/quizFeedBuilders.mjs'), /<pubDate>/);
    assert.match(read('src/lib/trivia/quizFeedBuilders.mjs'), /<lastBuildDate>/);
    assert.match(read('src/lib/trivia/groupQuizCodec.mjs'), /1024/);
    assert.match(read('src/lib/trivia/authCookieHelper.mjs'), /hasAuthCredentialHeader/);
});

test('WAVE I LAW 4: Cross-Hub readiness/countdown mounting, unified SRS + Leak Drill, Daily Leaderboard, screen-shake gating, and zero 1s aria-live flooding', () => {
    const readiness = read('src/components/trivia/TriviaReadinessCard.jsx');
    assert.match(readiness, /viewer\?\.entered\s*!==\s*true/);
    assert.match(read('pages/hub/trivia/stats.js'), /TriviaReadinessCard/);
    assert.match(read('pages/hub/user/\[username\]\.js'), /TriviaReadinessCard/);
    assert.doesNotMatch(read('pages/hub/profile.js'), /TriviaReadinessCard/);

    const seatPill = read('src/components/trivia/SeatTicketCountdownPill.jsx');
    assert.match(seatPill, /sessionStorage/);
    assert.match(seatPill, /role="timer"/);
    assert.match(seatPill, /aria-live="off"/);
    assert.doesNotMatch(read('pages/hub/index.js'), /SeatTicketCountdownPill/);
    assert.match(read('src/components/trivia/console/TriviaConsole.jsx'), /SeatTicketCountdownPill/);
    assert.match(read('src/components/trivia/console/TriviaConsole.jsx'), /initTriviaRumTelemetry/);

    const nightlyBanner = read('src/components/trivia/NightlyCountdownBanner.jsx');
    assert.match(nightlyBanner, /aria-live="off"/);
    assert.match(nightlyBanner, /minmax\(44px,\s*auto\)/);
    assert.match(read('src/components/trivia/nightlyBannerContent.mjs'), /1 PM Matinee/);

    const prefRuntime = read('src/hooks/useTriviaPreferenceRuntime.js');
    assert.match(prefRuntime, /export function isTriviaScreenShakeEnabled/);
    assert.match(read('src/components/trivia/TriviaGame.jsx'), /isTriviaScreenShakeEnabled/);
    assert.match(read('src/components/trivia/StrategyTrivia.jsx'), /isTriviaScreenShakeEnabled/);

    const studyPage = read('pages/hub/trivia/study.js');
    assert.match(studyPage, /\/api\/trivia\/study-srs/);
    assert.match(studyPage, /\/api\/trivia\/study-leak-drill/);

    const modePage = read('pages/hub/trivia/\[mode\]\.js');
    assert.match(modePage, /\/api\/trivia\/daily-leaderboard/);
    assert.match(read('src/components/trivia/TriviaResult.jsx'), /\/hub\/trivia\/study\?filter=due/);
    assert.match(read('src/styles/worlds/trivia-console-tournaments.css'), /min-width:\s*0/);
});

test('WAVE I LAW 5: Server-backed leaderboard with sticky rank, playable offline SEO quizzes, OBS alias routes, group-quiz sitemap/shortcuts, and fixed admin telemetry panel', () => {
    const lb = read('pages/hub/trivia/leaderboard.js');
    assert.match(lb, /\/api\/trivia\/leaderboard/);
    assert.match(lb, /\/api\/trivia\/daily-leaderboard/);
    assert.match(lb, /data-sticky-your-rank/);

    const quizIndex = read('pages/hub/trivia/quiz/index.js');
    assert.match(quizIndex, /listCachedOfflineQuizSlugs/);
    assert.match(quizIndex, /data-offline-ready-badge/);

    const quizTopic = read('pages/hub/trivia/quiz/\[topic\]\.js');
    assert.match(quizTopic, /readOfflineQuizTopic/);
    assert.match(quizTopic, /data-quiz-offline-ready/);

    const embedQuiz = read('pages/embed/trivia-quiz/\[topic\]\.js');
    assert.match(embedQuiz, /1 PM Matinee/);
    assert.match(embedQuiz, /quizTopic=/);

    const obsOverlay = read('pages/embed/trivia-live/\[tournamentId\]\.js');
    assert.match(obsOverlay, /latest/);
    assert.match(obsOverlay, /matinee/);
    assert.match(obsOverlay, /nightly/);

    const groupQuiz = read('pages/hub/trivia/group-quiz.js');
    assert.match(groupQuiz, /TriviaKeyboardShortcutsModal/);
    assert.match(groupQuiz, /TriviaNetworkBanner/);
    assert.match(read('pages/sitemap.xml.js'), /\/hub\/trivia\/group-quiz/);
    assert.match(read('src/lib/seo/sitemapBuilders.mjs'), /\/hub\/trivia\/group-quiz/);

    const adminTelemetryPanel = read('src/components/trivia/admin/AdminTelemetryAndDigestPanel.jsx');
    assert.match(adminTelemetryPanel, /apply_empirical_difficulty/);
    assert.match(adminTelemetryPanel, /quarantine_question/);
    assert.match(adminTelemetryPanel, /overflowX:\s*'auto'/);
    assert.match(read('src/components/trivia/admin/AdminPreflightAndLinterPanel.jsx'), /1 PM MATINEE/);
});
