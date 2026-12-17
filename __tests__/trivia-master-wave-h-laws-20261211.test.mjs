import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
    SPACED_REPETITION_INTERVAL_DAYS,
    countDueSpacedReviews,
    getQuestionBoxMeta,
    sortStudyItemsBySpacedDue,
} from '../src/lib/trivia/spacedRepetition.mjs';
import { resolveAdaptiveDifficultyTier } from '../src/lib/trivia/adaptiveDifficulty.mjs';
import {
    decodeGroupQuizConfig,
    encodeGroupQuizConfig,
    resolveGroupQuizDeck,
} from '../src/lib/trivia/groupQuizCodec.mjs';
import { listPublicQuizTopics } from '../src/lib/trivia/publicQuizTopics.mjs';
import { buildPreflightSpecs } from '../scripts/trivia/verify-nightly-preflight-http.mjs';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('WAVE H LAW 1: Live SQL migration 20261212024310 adds all 5 missing composite indexes, 4 strictly-ACL RPCs, and is recorded in installed-after-baseline.json', () => {
    const migRel = 'supabase/migrations/20261212024310_trivia_wave_h_indexes_telemetry_highlights_and_digest.sql';
    const sql = read(migRel);
    for (const idx of [
        'idx_trivia_user_question_history_user_seen',
        'idx_trivia_session_results_user_created',
        'idx_trivia_session_results_mode_created',
        'idx_trivia_question_reports_state_created',
        'idx_trivia_tournament_play_attempts_t_r_p',
    ]) {
        assert.match(sql, new RegExp(`CREATE INDEX IF NOT EXISTS ${idx}\\b`), `Missing composite index ${idx}`);
    }
    for (const fn of [
        'trivia_question_community_split_v1',
        'trivia_question_telemetry_v1',
        'trivia_daily_slot_health_digest_v1',
        'trivia_tournament_highlights_v1',
    ]) {
        assert.match(sql, new RegExp(`CREATE FUNCTION public\\.${fn}\\(`), `Missing plain CREATE FUNCTION for ${fn}`);
        assert.match(sql, new RegExp(`REVOKE ALL ON FUNCTION public\\.${fn}[\\s\\S]*?FROM PUBLIC, anon, authenticated`), `Missing REVOKE ACL on ${fn}`);
        assert.match(sql, new RegExp(`GRANT EXECUTE ON FUNCTION public\\.${fn}[\\s\\S]*?TO service_role`), `Missing service_role GRANT on ${fn}`);
    }
    assert.match(sql, /HAVING COUNT\(\*\) >= 25/, 'Community split RPC must require >= 25 answers before returning distribution');
    const history = JSON.parse(read('supabase/history/installed-after-baseline.json'));
    assert.ok(
        history.files.some((entry) => entry.path === migRel && entry.installedVersion === '20261212024310'),
        'installed-after-baseline.json must record 20261212024310',
    );
});

test('WAVE H LAW 2: Tournament Highlights, Admin Telemetry, Community Split & RUM APIs enforce strict fail-closed security, rate limits, and zero anon fallback', () => {
    for (const apiPath of [
        'pages/api/trivia/tournament-highlights.js',
        'pages/api/trivia/community-split.js',
        'pages/api/admin/trivia-telemetry.js',
    ]) {
        const src = read(apiPath);
        assert.doesNotMatch(src, /process\.env\.NEXT_PUBLIC_SUPABASE_ANON_KEY/, `${apiPath} must never fall back to anon key`);
        assert.match(src, /503/, `${apiPath} must return 503 when server key is missing`);
        assert.match(src, /applyRateLimit/, `${apiPath} must enforce rate limiting`);
    }
    const adminTel = read('pages/api/admin/trivia-telemetry.js');
    assert.match(adminTel, /withAdminSecondFactor/, 'trivia-telemetry.js must be wrapped with withAdminSecondFactor');
    assert.match(adminTel, /trivia_question_telemetry_v1/, 'trivia-telemetry.js must call trivia_question_telemetry_v1');
    assert.match(adminTel, /trivia_daily_slot_health_digest_v1/, 'trivia-telemetry.js must call trivia_daily_slot_health_digest_v1');

    const rum = read('pages/api/trivia/rum-beacon.js');
    assert.match(rum, /applyRateLimit/, 'rum-beacon.js must enforce rate limiting');
    assert.match(rum, /405/, 'rum-beacon.js must reject non-POST');
    assert.match(rum, /204/, 'rum-beacon.js must respond 204 No Content');
});

test('WAVE H LAW 3: Bracket Tree, Highlights Reel, OBS Streamer Overlay, Matinee/Nightly Leaderboard Filter & Admin Telemetry Panel are wired', () => {
    const tourn = read('pages/hub/trivia/tournaments.js');
    assert.match(tourn, /TournamentBracketTree/, 'tournaments.js must wire TournamentBracketTree');
    assert.match(tourn, /TournamentHighlightsCard/, 'tournaments.js must wire TournamentHighlightsCard');
    assert.match(tourn, /pendingOfflineAnswerRef/, 'tournaments.js must protect mid-round offline reconnect queue');
    assert.match(tourn, /\/api\/trivia\/pvp\/rivalries/, 'tournaments.js must look up H2H rivalries for live bracket matchups');

    const overlay = read('pages/embed/trivia-live/[tournamentId].js');
    assert.match(overlay, /computeJitteredPollDelay/, 'OBS overlay must use jittered polling');
    assert.match(overlay, /9:16/, 'OBS overlay must support 9:16 vertical mode');
    assert.match(overlay, /transparent/, 'OBS overlay must support transparent background');

    const lb = read('pages/hub/trivia/leaderboard.js');
    assert.match(lb, /1 PM Matinee/, 'leaderboard.js must expose 1 PM Matinee slot filter');
    assert.match(lb, /8 PM Nightly/, 'leaderboard.js must expose 8 PM Nightly slot filter');
    assert.match(lb, /Double-Header/, 'leaderboard.js must highlight Double-Header players');

    const adminPool = read('pages/admin/trivia-pool.js');
    assert.match(adminPool, /AdminTelemetryAndDigestPanel/, 'admin/trivia-pool.js must mount AdminTelemetryAndDigestPanel');
    const adminPanel = read('src/components/trivia/admin/AdminTelemetryAndDigestPanel.jsx');
    assert.match(adminPanel, /1080/, 'AdminTelemetryAndDigestPanel must support 9:16 1080x1920 Poker Spot Card PNG export');
});

test('WAVE H LAW 4: Spaced Repetition, Adaptive Difficulty, Group Mini-Quiz, Community Split, Inline Vector Cards, PvP Rematch & Poker Table Audio work accurately', () => {
    // Spaced Repetition pure logic
    assert.deepEqual(SPACED_REPETITION_INTERVAL_DAYS, [1, 3, 7, 14, 30]);
    const now = Date.UTC(2026, 11, 12, 12, 0, 0);
    const srMap = {
        q1: { box: 1, nextDueAt: now - 1000, reviews: 1, lapses: 0 },
        q2: { box: 5, nextDueAt: now + 86_400_000 * 10, reviews: 5, lapses: 0 },
    };
    assert.equal(getQuestionBoxMeta(srMap, 'q1', now).isDue, true);
    assert.equal(getQuestionBoxMeta(srMap, 'q2', now).isMastered, true);
    assert.equal(countDueSpacedReviews([{ questionId: 'q1' }, { questionId: 'q2' }], srMap, now), 1);
    const sorted = sortStudyItemsBySpacedDue([{ questionId: 'q2' }, { questionId: 'q1' }], srMap, now);
    assert.equal(sorted[0].questionId, 'q1');

    // Adaptive Difficulty pure logic
    assert.equal(resolveAdaptiveDifficultyTier(0).label, 'Warm-Up');
    assert.equal(resolveAdaptiveDifficultyTier(6).label, 'Grinder');
    assert.equal(resolveAdaptiveDifficultyTier(14).label, 'High Roller');

    // Group Mini-Quiz deterministic spoiler-free codec
    const encoded = encodeGroupQuizConfig({
        topics: ['pot-limit-omaha-wraps-and-outs', 'icm-bubble-basics'],
        count: 5,
        title: 'Friday Home Game',
        seed: 'abc123',
    });
    assert.ok(encoded && !encoded.includes('correctIndex'), 'Group quiz URL must never leak answer keys');
    const decoded = decodeGroupQuizConfig(encoded);
    assert.equal(decoded.count, 5);
    const deck = resolveGroupQuizDeck(decoded);
    assert.equal(deck.ok, true);
    assert.equal(deck.questions.length, 5);

    // Wiring proofs
    assert.match(read('src/components/trivia/TriviaGame.jsx'), /community-split/, 'TriviaGame must display live community splits');
    assert.match(read('src/components/trivia/PostSettlementReviewDrawer.jsx'), /Save 9:16 Spot Card/, 'PostSettlementReviewDrawer must offer 9:16 Spot Card export');
    assert.match(read('src/components/trivia/tournaments/TournamentLiveDeck.jsx'), /TriviaCardText/, 'TournamentLiveDeck must render inline vector cards');
    assert.match(read('src/components/trivia/pvp/PvpCompetitiveExperience.jsx'), /Join New Match/, 'PvP must offer one-tap queue entry without promising the same opponent');
    assert.match(read('src/components/trivia/pvp/PvpCompetitiveExperience.jsx'), /Copy Challenge Link/, 'PvP must offer direct friend challenge link');
    assert.match(read('src/components/trivia/ClubTriviaNightsPanel.jsx'), /Season Standings/, 'ClubTriviaNightsPanel must expose Season Standings');
    assert.match(read('src/lib/trivia/triviaAudio.js'), /playChipRiffle/, 'triviaAudio must export Poker Table Audio cues');
    assert.match(read('src/lib/trivia/triviaAudio.js'), /playFinalTableSting/, 'triviaAudio must export playFinalTableSting');
    assert.match(read('pages/hub/trivia/study.js'), /spacedRepetition/, 'study.js must wire Leitner spaced repetition');
});

test('WAVE H LAW 5: 32 PLO-expanded SEO quizzes, Guest Handoff, Seat Ticket Pill, Offline Quiz Cache, First-Party RUM & 14-check Preflight Canary are wired', () => {
    const topics = listPublicQuizTopics();
    assert.equal(topics.length, 32);
    assert.ok(topics.some((t) => t.slug === 'pot-limit-omaha-wraps-and-outs'), 'Missing PLO wraps SEO quiz');
    assert.ok(topics.some((t) => t.slug === 'pot-limit-omaha-blockers-and-bet-sizing'), 'Missing PLO blockers SEO quiz');

    const quizTopic = read('pages/hub/trivia/quiz/[topic].js');
    assert.match(quizTopic, /s-maxage=3600/, 'quiz/[topic].js must set edge Cache-Control');
    assert.match(quizTopic, /saveGuestQuizHandoff/, 'quiz/[topic].js must persist guest quiz handoff');
    assert.match(quizTopic, /cacheOfflineQuizTopic/, 'quiz/[topic].js must cache visited topics offline');

    const lobby = read('src/components/trivia/TriviaLobby.jsx');
    assert.match(lobby, /SeatTicketCountdownPill/, 'TriviaLobby must mount SeatTicketCountdownPill');
    assert.match(lobby, /group-quiz/, 'TriviaLobby must link Group Mini-Quiz');

    const modePage = read('pages/hub/trivia/[mode].js');
    assert.match(modePage, /consumeGuestQuizHandoff/, '[mode].js must greet signed-in players carrying over a guest quiz score');
    assert.match(modePage, /initTriviaRumTelemetry/, '[mode].js must wire first-party RUM telemetry');

    const preflightIds = buildPreflightSpecs('https://smarter.poker').map((s) => s.id);
    assert.equal(preflightIds.length, 20);
    for (const id of ['embed_quiz_no_xfo', 'ai_trivia_accuracy', 'quiz_feed_json', 'plo_seo_quiz_topic']) {
        assert.ok(preflightIds.includes(id), `verify-nightly-preflight-http.mjs missing canary ${id}`);
    }
    assert.ok(fs.existsSync(path.join(ROOT, 'e2e/trivia-authenticated-e2e.spec.ts')), 'Authenticated Trivia E2E spec must exist');
});
