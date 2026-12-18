import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { PUBLIC_QUIZ_TOPICS } from '../src/lib/trivia/publicQuizTopics.mjs';
import { lintTriviaQuestionBatch } from '../src/lib/trivia/questionQualityLinter.mjs';
import { evaluatePokerQuestionTruth, extractHeroHand } from '../src/lib/trivia/pokerHandTruthEvaluator.mjs';
import { validateQuestion } from '../src/lib/triviaValidator.js';
import { nightlyCountdownModel } from '../src/lib/trivia/nightlyScheduleClient.mjs';
import {
    nextNightlyAfter,
    nightlyInviteFromSchedule,
    buildTournamentHistoryStats,
} from '../src/components/trivia/tournaments/tournamentModel.mjs';
import { TRIVIA_LOBBY_EXTRA_MODE_IDS } from '../src/config/triviaLobbyPresentation.mjs';
import { STREAK_SHIELD } from '../src/config/triviaStreakSystem.js';
import { AUDIO_INTENSITY_GAINS } from '../src/lib/trivia/triviaAudio.js';
import { HAPTIC_INTENSITY_SCALES } from '../src/lib/trivia/triviaHaptics.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');

function readRepoFile(relPath) {
    return fs.readFileSync(path.join(REPO_ROOT, relPath), 'utf8');
}

test('DEEP AUDIT 2026-12-11 LAW 1: 100% of static SEO quizzes (160 Qs), /api/ai/trivia, and seed scripts pass strict accuracy, balance & poker truth gates', () => {
    const topicList = Array.isArray(PUBLIC_QUIZ_TOPICS) ? PUBLIC_QUIZ_TOPICS : Object.values(PUBLIC_QUIZ_TOPICS);
    const allQuestions = topicList.flatMap((topic) =>
        topic.questions.map((q) => ({
            ...q,
            category: topic.category,
            difficulty: q.difficulty || 'medium',
            topicSlug: topic.slug,
        })),
    );
    assert.equal(topicList.length, 32);
    assert.equal(allQuestions.length, 160);

    const lint = lintTriviaQuestionBatch(allQuestions);
    assert.equal(lint.errorCount, 0, `SEO quiz linter errors: ${JSON.stringify(lint.results.filter((r) => r.errors.length))}`);
    assert.equal(lint.warningCount, 0, `SEO quiz linter warnings: ${JSON.stringify(lint.results.filter((r) => r.warnings.length))}`);
    assert.deepEqual(lint.batchWarnings, [], `Unexpected batch warnings: ${JSON.stringify(lint.batchWarnings)}`);
    assert.equal(lint.intraBatchDuplicateCount, 0);
    assert.ok(lint.longestCorrectRate <= 0.38, `Expected longestCorrectRate <= 0.38, got ${lint.longestCorrectRate}`);

    for (const q of allQuestions) {
        for (const opt of q.options) {
            assert.ok(String(opt).length <= 95, `Option exceeds 95 chars in ${q.id}: ${opt}`);
        }
        const truth = evaluatePokerQuestionTruth({
            question: q.question || q.prompt,
            options: q.options,
            correct_index: q.correctIndex,
            explanation: q.explanation,
            category: q.category,
        });
        assert.equal(truth.valid, true, `Poker truth defects in ${q.id}: ${JSON.stringify(truth.defects)}`);
        assert.equal(truth.defects.length, 0, `Poker truth defects in ${q.id}: ${JSON.stringify(truth.defects)}`);
    }

    // Specific fixed SEO questions stay clean
    const byId = new Map(allQuestions.map((q) => [q.id, q]));
    assert.doesNotMatch(byId.get('blk-q5').question || byId.get('blk-q5').prompt, /J♦\s*T♦/);
    assert.doesNotMatch(byId.get('br-q1').explanation, /variance squared/i);
    assert.doesNotMatch(byId.get('bbd-q5').options.join(' '), /offsuit pairs/i);
    assert.doesNotMatch(byId.get('deep-q4').question || byId.get('deep-q4').prompt, /9♠\s*5♠\s*2♣/);

    // Public AI & features endpoints no longer carry broken hand math or contradictory free/timer claims
    const aiApi = readRepoFile('pages/api/ai/trivia.js');
    assert.doesNotMatch(aiApi, /AdKd[\s\S]{0,80}QhJh2c/i);
    assert.doesNotMatch(aiApi, /100% Free Forever/i);
    assert.doesNotMatch(aiApi, /60-Second Blitz/i);
    const featPage = readRepoFile('pages/features/poker-trivia.js');
    assert.doesNotMatch(featPage, /100% Free Forever/i);

    // Seed scripts no longer crash on undefined requireHook
    const bootStr = readRepoFile('scripts/bootstrap-strategy-trivia.js');
    const seedMissing = readRepoFile('scripts/seed_missing_trivia.js');
    assert.doesNotMatch(bootStr, /\brequireHook\s*\(/);
    assert.doesNotMatch(seedMissing, /\brequireHook\s*\(/);
    assert.match(seedMissing, /Kristen Foxen/);
});

test('DEEP AUDIT 2026-12-11 LAW 2: Poker truth evaluator, triviaValidator, linter & admin curate approval gate enforce all hardened checks', () => {
    // 1. Board-before-hero extraction & made-hand-called-bluff detection
    const heroExtract = extractHeroHand('On a 9♥ 8♦ 7♣ 2♠ 2♥ board, holding J♦ T♦ is a strong river bluff candidate.');
    const heroCards = heroExtract?.cards || [];
    assert.equal(heroCards.length, 2, `extractHeroHand must find Jd Td after holding, got ${JSON.stringify(heroExtract)}`);
    assert.deepEqual(heroCards.map((c) => String(c.code || c).toLowerCase()).sort(), ['jd', 'td']);

    const bluffTruth = evaluatePokerQuestionTruth({
        question: 'On a 9♥ 8♦ 7♣ 2♠ 2♥ board, holding J♦ T♦ is a strong river bluff candidate because of blockers?',
        options: ['Blocks straights', 'Blocks sets', 'Blocks flush', 'Blocks top pair'],
        correct_index: 0,
        explanation: 'J♦ T♦ is a great river bluff candidate blocking JT straights.',
        category: 'gto_scenarios',
    });
    assert.equal(bluffTruth.valid, false);
    assert.ok(bluffTruth.defects.some((e) => /MADE_HAND_CALLED_BLUFF/.test(e)), `Expected MADE_HAND_CALLED_BLUFF, got ${JSON.stringify(bluffTruth.defects)}`);

    // 2. triviaValidator catches satellite impossible count & BTN facing SB open-shove
    const satRes = validateQuestion({
        question: 'Nine players remain in a satellite awarding ten identical seats. You hold AA in the BB facing a shove. What should you do?',
        options: ['Fold', 'Call', 'Min-raise', 'Check'],
        correct_index: 0,
        explanation: 'Preserve chips on the satellite bubble.',
        category: 'mtt_situations',
    });
    assert.equal(satRes.valid, false);
    assert.ok(satRes.errors.some((e) => /LOGIC-06/.test(e)), `Expected LOGIC-06 satellite error, got ${JSON.stringify(satRes.errors)}`);

    const posRes = validateQuestion({
        question: 'You hold Ks Kd on the BTN with 30 BB effective and the SB shoves for 12 BB first in. What is the best play?',
        options: ['Call', 'Fold', 'Limp', 'Check'],
        correct_index: 0,
        explanation: 'Snap call with kings.',
        category: 'icm_chip_ev',
    });
    assert.equal(posRes.valid, false);
    assert.ok(posRes.errors.some((e) => /LOGIC-09/.test(e)), `Expected LOGIC-09 shove position error, got ${JSON.stringify(posRes.errors)}`);

    // 3. Linter accepts 2-option solved spots & catches intra-batch duplicates and parenthetical leaks
    const twoOptLint = lintTriviaQuestionBatch([
        {
            question: 'Tournament chip-EV spot: 9 BB BTN with Q8s. Jam all-in or fold?',
            options: ['Jam all-in', 'Fold'],
            correctIndex: 0,
            explanation: 'Solved chip-EV push/fold chart jams Q8s from the button at 9 BB.',
        },
        {
            question: 'Tournament chip-EV spot: 9 BB BTN with Q8s. Jam all-in or fold?',
            options: ['Jam all-in', 'Fold'],
            correctIndex: 0,
            explanation: 'Solved chip-EV push/fold chart jams Q8s from the button at 9 BB.',
        },
    ]);
    assert.equal(twoOptLint.results[0].errors.length, 0, 'Valid 2-option question must have 0 errors');
    assert.ok(twoOptLint.intraBatchDuplicateCount >= 1, 'Intra-batch duplicate must be flagged by default');

    // 4. Admin pool curate POST approve enforces server-side validation in bounded 50-ID chunks
    const curateSrc = readRepoFile('pages/api/admin/trivia-pool-curate.js');
    assert.match(curateSrc, /APPROVAL_FETCH_CHUNK_SIZE\s*=\s*50/);
    assert.match(curateSrc, /approval_validation_failed/);
    assert.match(curateSrc, /auditTriviaQuestionStructure/);
    assert.match(curateSrc, /validateQuestion/);
});

test('DEEP AUDIT 2026-12-11 LAW 3: 1 PM Matinee reminders/preflight, live Realtime broadcasts, and md5-pinned SQL hardening migration', () => {
    const dispatcher = readRepoFile('scripts/openclaw-cron-dispatcher.py');
    assert.match(dispatcher, /\(12,\s*40,\s*59\)/, '1 PM CT Matinee reminder window must be registered');
    assert.match(dispatcher, /\(19,\s*40,\s*59\)/, '8 PM CT Nightly reminder window must be registered');
    assert.match(dispatcher, /TRIVIA_NIGHTLY_PREFLIGHT_HOURS_CT\s*=\s*\(12,\s*19\)/, 'Both 12 PM and 7 PM CT preflight hours must be registered');
    assert.match(dispatcher, /'lifecycle_state':\s*'in\.\(held,live,settling,settled\)'/, 'Realtime transition broadcast query must filter active/recent lifecycle states');

    const migRel = 'supabase/migrations/20261211232629_trivia_nightly_matinee_hardening_and_noshow_round_scope.sql';
    const migSql = readRepoFile(migRel);
    assert.match(migSql, /a\.round_number\s*=\s*x\.round_number/, 'No-show review must scope attempts to matching round_number');
    assert.match(migSql, /Trivia Matinee Starts In 3 Minutes/);
    assert.match(migSql, /Trivia Matinee/);
    assert.match(migSql, /'seatTicket'/);
    assert.match(migSql, /'seatTicketExpiresAt'/);
    assert.match(migSql, /NEW\.user_id/);

    const lineage = JSON.parse(readRepoFile('supabase/history/installed-after-baseline.json'));
    const entry = lineage.files.find((f) => f.path === migRel);
    assert.ok(entry, 'Installed migration must be recorded in installed-after-baseline.json');
    assert.equal(entry.installedVersion, '20261211232629');
});

test('DEEP AUDIT 2026-12-11 LAW 4: Nightly & 1 PM Matinee UI, slot parity, retry, forfeit guard, page-aware Jump To Match, and career stats', () => {
    // Runtime checks for Matinee vs Nightly slot awareness
    const matineeEvent = {
        tournamentId: '11111111-1111-4111-8111-111111111111',
        name: 'Trivia Matinee 1 PM CT - Dec 12, 2026',
        scheduleKind: 'public_nightly',
        localDate: '2026-12-12',
        localStartTime: '13:00',
        startsAt: '2026-12-12T19:00:00Z',
        registrationClosesAt: '2026-12-12T19:00:00Z',
        state: 'registration',
        scheduleKey: 'matinee:America/Chicago:2026-12-12',
    };
    const nightlyEvent = {
        tournamentId: '22222222-2222-4222-8222-222222222222',
        name: 'Tonight at 8 - Trivia Nightly Dec 12, 2026',
        scheduleKind: 'public_nightly',
        localDate: '2026-12-12',
        localStartTime: '20:00',
        startsAt: '2026-12-13T02:00:00Z',
        registrationClosesAt: '2026-12-13T02:00:00Z',
        state: 'registration',
        scheduleKey: 'nightly:America/Chicago:2026-12-12',
    };
    const nowMs = Date.parse('2026-12-12T16:00:00Z');
    const cd = nightlyCountdownModel(matineeEvent, nowMs);
    assert.equal(cd.slotTimeLabel, '1 PM CT');
    assert.match(cd.label, /Trivia Matinee/);

    const next = nextNightlyAfter([matineeEvent, nightlyEvent], {
        tournamentId: '00000000-0000-4000-8000-000000000000',
        startsAt: '2026-12-11T19:00:00Z',
    });
    assert.ok(next, 'nextNightlyAfter must resolve the next scheduled slot');
    assert.equal(next.clockLabel, '1:00 PM CT');
    assert.equal(next.reminderClockLabel, '12:57 PM CT');

    const invite = nightlyInviteFromSchedule({ instances: [matineeEvent, nightlyEvent] }, nowMs, { includeAllSlots: true });
    assert.equal(invite.isMatinee, true);
    assert.equal(invite.startTimeLabel, '1 PM CT');

    const stats = buildTournamentHistoryStats([
        { finalRank: 1, payout: 12000, roundsPlayed: 8 },
        { finalRank: 12, payout: 0, roundsPlayed: 4 },
    ]);
    assert.equal(stats.tournamentsPlayed, 2);
    assert.equal(stats.bestFinish, 1);
    assert.equal(stats.totalDiamondsWon, 12000);
    assert.equal(stats.itmPct, 50);

    // Source contracts on tournaments.js & TournamentSections.jsx
    const tourneyPage = readRepoFile('pages/hub/trivia/tournaments.js');
    assert.match(tourneyPage, /delete\s+nextQuery\.event/, 'Event switcher must strip ?event param');
    assert.match(tourneyPage, /!\(err instanceof TournamentApiError\)/, 'Answer retry loop must retry native network TypeError drops');
    assert.match(tourneyPage, /findBracketPageOffset/, 'Jump To My Match must be Round 1 page-offset aware');
    assert.match(tourneyPage, /BEGIN:VALARM/, 'Downloaded .ics reminder must include 3-minute VALARM');
    assert.doesNotMatch(tourneyPage, /Enter Before 7:55 PM CT/, 'Walkthrough must not claim wrong 7:55 PM cutoff');

    const sections = readRepoFile('src/components/trivia/tournaments/TournamentSections.jsx');
    assert.match(sections, /confirmFinish/, 'Finish Round must require 2-step confirmation when unanswered questions remain');
    assert.match(sections, /Daily Seat Ticket, Paid By The Trivia Treasury/, 'Receipt must label Daily Seat Ticket entries accurately');
    assert.match(sections, /slot=matinee/, 'Calendar ICS link must support Matinee slot');

    const reminderBtn = readRepoFile('src/components/trivia/NightlyReminderButton.jsx');
    assert.match(reminderBtn, /12:57 PM CT/, 'NightlyReminderButton must support 12:57 PM CT Matinee reminder label');
});

test('DEEP AUDIT 2026-12-11 LAW 5: Lobby discovery, live gameplay a11y CSS, real audio/haptic intensity, Club Nights live UX & universal reporting', () => {
    assert.ok(TRIVIA_LOBBY_EXTRA_MODE_IDS.includes('arcade'));
    assert.ok(TRIVIA_LOBBY_EXTRA_MODE_IDS.includes('mixed'));
    assert.equal(STREAK_SHIELD.cost, 25);
    assert.equal(STREAK_SHIELD.maxOwned, 5);
    assert.equal(STREAK_SHIELD.implemented, true);
    assert.ok(AUDIO_INTENSITY_GAINS.low < AUDIO_INTENSITY_GAINS.medium && AUDIO_INTENSITY_GAINS.medium < AUDIO_INTENSITY_GAINS.high);
    assert.ok(HAPTIC_INTENSITY_SCALES.low < HAPTIC_INTENSITY_SCALES.medium && HAPTIC_INTENSITY_SCALES.medium < HAPTIC_INTENSITY_SCALES.high);

    const lobby = readRepoFile('src/components/trivia/TriviaLobby.jsx');
    assert.match(lobby, /lobby-pvp-recovery-card/, 'Active PvP recovery must render on the main lobby');
    assert.match(lobby, /data-lobby-extra-modes="true"/, 'Mixed and Quick Stakes must be discoverable on the main lobby');
    assert.match(lobby, /href="\/auth\/login\?redirect=\/hub\/trivia"/, 'Signed-out Sign In metric must link to login');

    const css = readRepoFile('src/styles/worlds/trivia-console.css');
    assert.match(css, /html\[data-trivia-high-contrast='true'\]/, 'High contrast must apply to live trivia gameplay');
    assert.match(css, /html\[data-trivia-larger-text='true'\]/, 'Larger text must apply to live trivia gameplay');

    for (const rel of ['pages/hub/trivia/endless.js', 'pages/hub/trivia/survival-game.js', 'pages/hub/trivia/mixed.js']) {
        const src = readRepoFile(rel);
        assert.doesNotMatch(src, /\balert\s*\(/, `${rel} must not use blocking window.alert()`);
        assert.match(src, /isTriviaAutoAdvanceEnabled/, `${rel} must honor autoAdvanceOnCorrect`);
    }

    const modePage = readRepoFile('pages/hub/trivia/[mode].js');
    assert.match(modePage, /playerName=\{/);
    assert.match(modePage, /arcadeTicketCount=\{/);

    const resultComp = readRepoFile('src/components/trivia/TriviaResult.jsx');
    // 'Free For VIP' since 2026-12-17: 'Free VIP' read as a free VIP offer (VIP is only ever bought).
    assert.match(resultComp, /Play Again \(Free For VIP\)/);
    assert.match(resultComp, /Play Again \(Free Ticket\)/);

    const strategy = readRepoFile('src/components/trivia/StrategyTrivia.jsx');
    assert.match(strategy, /PostSettlementReviewDrawer/);
    assert.match(strategy, /ShareResultCardModal/);

    for (const rel of [
        'src/components/trivia/PostSettlementReviewDrawer.jsx',
        'src/components/trivia/pvp/PvpCompetitiveExperience.jsx',
        'src/components/trivia/ClubTriviaNightsPanel.jsx',
        'pages/hub/trivia/study.js',
    ]) {
        assert.match(readRepoFile(rel), /ReportQuestionButton/, `${rel} must mount ReportQuestionButton`);
    }

    const clubPanel = readRepoFile('src/components/trivia/ClubTriviaNightsPanel.jsx');
    assert.match(clubPanel, /computeJitteredPollDelay/);
    assert.match(clubPanel, /useTriviaKeyboardControls/);
    assert.match(clubPanel, /data-club-elapsed-timer="true"/);

    const settingsPage = readRepoFile('pages/hub/trivia/settings.js');
    assert.match(settingsPage, /NightlyReminderButton/);
});
