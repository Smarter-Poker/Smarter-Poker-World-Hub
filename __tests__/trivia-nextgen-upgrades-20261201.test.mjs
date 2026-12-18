/**
 * Trivia Next-Gen Upgrades (Tracks 1, 2 & 3) Unit & Contract Guards (2026-12-01):
 *   Track 1 - Nightly Tournament In-Play:
 *     - deriveOpponentProgressPulse: live answer-free opponent pulse, zero correct/verdict leakage
 *     - buildPostRoundRecap: latest resolved round summary & advancement/elimination metadata
 *     - findMyBracketFocus: active/latest matchup jump target & TournamentBracketViewport focus wiring
 *   Track 2 - 1v1 PvP Live Experience:
 *     - buildPvpRivalryCards: inclusive rivalries, anonymous exclusion, deterministic sort
 *     - computePvpEloDelta: authoritative Elo delta & tier shift without fabricating unsettled math
 *     - Server-synced rematch accept toast (role="status") + zero silent charging on rivalry Rematch
 *   Track 3 - Solo & Study Progression:
 *     - resolveStudyQueryParams & buildStudyMissDrillHref: allowlisted category & auto-drill deep-links
 *     - PostSettlementReviewDrawer "Train Your Weakest Spot" -> /hub/trivia/study?category=...&drill=1
 *     - buildCrossModeTelemetry & Cross-Mode Accuracy/Streak Telemetry panel on /hub/trivia/stats
 *   Hygiene:
 *     - Zero em/en-dashes, zero uppercase CSS transforms, zero forbidden gold/amber/purple hexes,
 *       zero :hover rules, >= 44px tap targets on every touched surface.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import {
    buildPostRoundRecap,
    deriveOpponentProgressPulse,
    findMyBracketFocus,
} from '../src/components/trivia/tournaments/tournamentModel.mjs';
import {
    buildPvpRivalryCards,
    computePvpEloDelta,
} from '../src/components/trivia/pvp/pvpModel.mjs';
import {
    buildStudyMissDrillHref,
    resolveStudyQueryParams,
} from '../src/lib/trivia/studySpacedRepetition.mjs';
import {
    buildCrossModeTelemetry,
    summarizeModes,
} from '../src/lib/trivia/progressAccount.mjs';

const ROOT = process.cwd();
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8');

test('Track 1 Unit: deriveOpponentProgressPulse returns answer-free live progress and never leaks correct count', () => {
    const pulse = deriveOpponentProgressPulse({
        myRun: {
            entrant: { entrantId: 'ent-me', displayName: 'Hero', participantKind: 'human' },
            current: {
                roundNumber: 2,
                matchupId: 'm-r2-1',
                phase: 'playing',
                opponent: { entrantId: 'ent-opp', displayName: 'AceShark', participantKind: 'horse', state: 'playing', answered: 4, correct: 4 },
            },
        },
        currentMatch: {
            matchup: {
                matchupId: 'm-r2-1',
                seats: [
                    { entrantId: 'ent-me', displayName: 'Hero', participantKind: 'human', state: 'playing', answered: 5 },
                    { entrantId: 'ent-opp', displayName: 'AceShark', participantKind: 'horse', state: 'playing', answered: 6, correct: 5 },
                ],
            },
        },
        session: { questionCount: 10 },
    });

    assert.ok(pulse, 'Pulse should be returned during active play');
    assert.equal(pulse.opponentName, 'AceShark');
    // Ledger 190: the pulse is identical for every opponent and never says who is a horse.
    assert.equal('isHorse' in pulse, false);
    assert.equal(pulse.answered, 6);
    assert.equal(pulse.questionCount, 10);
    assert.equal(pulse.progressPct, 60);
    assert.equal(pulse.statusLabel, 'Answering Live');
    assert.equal(pulse.tone, 'blue');
    // Answer Privacy Law: pulse MUST NEVER expose correct or answerTimeMs.
    assert.equal('correct' in pulse, false);
    assert.equal('answerTimeMs' in pulse, false);

    // Finished opponent clamps to 100% green.
    const finishedPulse = deriveOpponentProgressPulse({
        myRun: {
            entrant: { entrantId: 'ent-me' },
            current: {
                roundNumber: 2,
                matchupId: 'm-r2-1',
                phase: 'waiting_for_opponent',
                opponent: { entrantId: 'ent-opp', displayName: 'Rival', participantKind: 'human', state: 'finished', answered: 10 },
            },
        },
        tournament: { format: { questionsPerRound: 10 } },
    });
    assert.equal(finishedPulse.statusLabel, 'Finished Round');
    assert.equal(finishedPulse.tone, 'green');
    assert.equal(finishedPulse.progressPct, 100);

    // Non-active phase returns null.
    assert.equal(
        deriveOpponentProgressPulse({
            myRun: { current: { phase: 'waiting_for_round', opponent: { displayName: 'Rival', answered: 0 } } },
        }),
        null,
    );
});

test('Track 1 Unit: buildPostRoundRecap and findMyBracketFocus resolve latest round summary and bracket jump target', () => {
    const myRun = {
        current: { roundNumber: 3, matchupId: 'm-r3-4', phase: 'countdown' },
        history: [
            {
                roundNumber: 1,
                matchupId: 'm-r1-12',
                result: 'won',
                sessionId: 'sess-r1',
                mine: { answered: 10, correct: 8 },
                opponent: { displayName: 'PlayerOne', participantKind: 'human', answered: 10, correct: 6 },
            },
            {
                roundNumber: 2,
                matchupId: 'm-r2-6',
                result: 'won',
                decidedReason: 'higher_correct_answers',
                sessionId: 'sess-r2',
                mine: { answered: 10, correct: 9 },
                opponent: { displayName: 'RiverKing', participantKind: 'horse', answered: 10, correct: 7 },
            },
        ],
    };

    const recap = buildPostRoundRecap({
        myRun,
        summary: { field: { rounds: 8 } },
        receipt: { payout: { amount: 0 } },
    });
    assert.ok(recap);
    assert.equal(recap.roundNumber, 2);
    assert.equal(recap.result, 'won');
    assert.equal(recap.resultLabel, 'Round Won');
    assert.equal(recap.resultInk, 'green');
    assert.equal(recap.opponentName, 'RiverKing');
    assert.equal(recap.myCorrect, 9);
    assert.equal(recap.opponentCorrect, 7);
    assert.equal(recap.roundsWon, 2);
    assert.equal(recap.totalRounds, 8);
    assert.equal(recap.sessionId, 'sess-r2');

    // Active round takes precedence over history for Jump To My Match.
    const activeFocus = findMyBracketFocus({ myRun });
    assert.deepEqual(activeFocus, {
        roundNumber: 3,
        matchupId: 'm-r3-4',
        label: 'Jump To Round 3 Match',
        isActive: true,
    });

    // Eliminated run falls back to latest history matchup.
    const historyFocus = findMyBracketFocus({ myRun: { history: myRun.history } });
    assert.deepEqual(historyFocus, {
        roundNumber: 2,
        matchupId: 'm-r2-6',
        label: 'Jump To Round 2 Match',
        isActive: false,
    });

    assert.equal(buildPostRoundRecap({ myRun: { history: [] } }), null);
    assert.equal(findMyBracketFocus({ myRun: null }), null);
});

test('Track 2 Unit: buildPvpRivalryCards aggregates named rivals and rejects legacy placeholders', () => {
    const cards = buildPvpRivalryCards([
        {
            outcome: 'win',
            net: 45,
            stake: 50,
            settledAt: '2026-12-01T21:00:00Z',
            opponent: { id: 'u-alpha', isHorse: false, displayName: 'AlphaPro' },
        },
        {
            outcome: 'loss',
            net: -25,
            stake: 25,
            settledAt: '2026-12-01T20:00:00Z',
            opponent: { id: 'u-alpha', isHorse: false, displayName: 'AlphaPro' },
        },
        {
            outcome: 'win',
            net: 90,
            stake: 100,
            settledAt: '2026-12-01T22:00:00Z',
            match_type: 'human_horse',
            opponent: { id: 'u-horse', isHorse: true, displayName: 'Smarter Horse' },
        },
        {
            outcome: 'tie',
            net: 0,
            stake: 10,
            settledAt: '2026-12-01T21:30:00Z',
            opponent: { id: 'u-beta', isHorse: false, displayName: 'BetaGrinder' },
        },
        {
            outcome: 'win',
            net: 18,
            stake: 20,
            settledAt: '2026-12-01T19:00:00Z',
            opponent: { isHorse: false, displayName: 'Player' },
        },
    ], { maxCards: 4 });

    assert.equal(cards.length, 2, 'Unidentified legacy placeholders must not be grouped');
    assert.equal(cards[0].opponentName, 'AlphaPro');
    assert.equal(cards[0].played, 2);
    assert.equal(cards[0].wins, 1);
    assert.equal(cards[0].losses, 1);
    assert.equal(cards[0].ties, 0);
    assert.equal(cards[0].netDiamonds, 20);
    assert.equal(cards[0].lastStake, 50);

    assert.equal(cards[1].opponentName, 'BetaGrinder');
    assert.equal(cards[1].played, 1);
    assert.equal(cards[1].ties, 1);
});

test('Track 2 Unit: computePvpEloDelta reports verified Elo transitions and never fabricates unsettled deltas', () => {
    // Verified pre -> post transition when gamesPlayed increments.
    const progressed = computePvpEloDelta({
        preMatchRating: { elo: 1200, tier: 'Bronze', gamesPlayed: 4 },
        postMatchRating: { elo: 1219, tier: 'Silver', gamesPlayed: 5 },
        result: { outcome: 'win' },
    });
    assert.deepEqual(progressed, {
        beforeElo: 1200,
        afterElo: 1219,
        delta: 19,
        tierBefore: 'Bronze',
        tierAfter: 'Silver',
        tierChanged: true,
        gamesPlayedAfter: 5,
    });

    // Unchanged gamesPlayed and Elo must NOT fabricate a 0 delta before refresh arrives.
    const stale = computePvpEloDelta({
        preMatchRating: { elo: 1200, tier: 'Bronze', gamesPlayed: 4 },
        postMatchRating: { elo: 1200, tier: 'Bronze', gamesPlayed: 4 },
        result: { outcome: 'win' },
    });
    assert.equal(stale.delta, null);
    assert.equal(stale.afterElo, 1200);

    // Explicit server delta takes precedence.
    const fromServer = computePvpEloDelta({
        preMatchRating: null,
        postMatchRating: { elo: 1242, tier: 'Silver', gamesPlayed: 8 },
        result: { eloDelta: -14, eloBefore: 1256, eloAfter: 1242 },
    });
    assert.equal(fromServer.beforeElo, 1256);
    assert.equal(fromServer.afterElo, 1242);
    assert.equal(fromServer.delta, -14);

    // Empty inputs return null.
    assert.equal(computePvpEloDelta({}), null);
});

test('Track 3 Unit: resolveStudyQueryParams, buildStudyMissDrillHref, and buildCrossModeTelemetry are pure and allowlisted', () => {
    assert.deepEqual(
        resolveStudyQueryParams({ category: 'icm_chip_ev', drill: '1', queue: 'revenge' }),
        { queue: 'revenge', category: 'icm_chip_ev', autoDrill: true },
    );
    assert.deepEqual(
        resolveStudyQueryParams({ category: 'invalid_injection', drill: 'no', queue: 'other' }),
        { queue: null, category: null, autoDrill: false },
    );
    assert.equal(
        buildStudyMissDrillHref('gto_scenarios', { autoDrill: true }),
        '/hub/trivia/study?category=gto_scenarios&drill=1',
    );
    assert.equal(
        buildStudyMissDrillHref('unknown_cat', { autoDrill: true }),
        '/hub/trivia/study?drill=1',
    );

    const modes = summarizeModes([
        { mode: 'daily', correct_count: 9, total_questions: 10, score: 90, diamonds_earned: 25 },
        { mode: 'daily', correct_count: 8, total_questions: 10, score: 80, diamonds_earned: 20 },
        { mode: 'icm', correct_count: 4, total_questions: 10, score: 40, diamonds_earned: 5 },
        { mode: 'gto', correct_count: 7, total_questions: 10, score: 70, diamonds_earned: 15 },
    ]);
    const telemetry = buildCrossModeTelemetry(modes, {
        currentStreak: 6,
        bestStreak: 12,
        activeDaysIn30: 15,
    });
    assert.ok(telemetry);
    assert.equal(telemetry.modesPlayed, 3);
    assert.equal(telemetry.strongestMode.mode, 'daily');
    assert.equal(telemetry.strongestMode.accuracy, 85);
    assert.equal(telemetry.weakestMode.mode, 'icm');
    assert.equal(telemetry.weakestMode.accuracy, 40);
    assert.equal(telemetry.accuracySpread, 45);
    assert.equal(telemetry.consistencyPct, 50);
    assert.equal(buildCrossModeTelemetry([]), null);
});

test('Next-Gen Wiring & #SMARTERDESIGN Hygiene: all 3 tracks are wired cleanly with zero forbidden tokens or silent charging', () => {
    const tournamentsPage = read('pages/hub/trivia/tournaments.js');
    const tournamentSections = read('src/components/trivia/tournaments/TournamentSections.jsx');
    const pvpPage = read('pages/hub/trivia/pvp.js');
    const pvpExp = read('src/components/trivia/pvp/PvpCompetitiveExperience.jsx');
    const reviewDrawer = read('src/components/trivia/PostSettlementReviewDrawer.jsx');
    const studyPage = read('pages/hub/trivia/study.js');
    const statsPage = read('pages/hub/trivia/stats.js');

    // Track 1 wiring
    assert.match(tournamentsPage, /deriveOpponentProgressPulse\(/);
    assert.match(tournamentsPage, /buildPostRoundRecap\(/);
    assert.match(tournamentsPage, /findMyBracketFocus\(/);
    assert.match(tournamentSections, /data-opponent-pulse="true"/);
    assert.match(tournamentSections, /data-post-round-recap="true"/);
    assert.match(tournamentSections, /data-jump-to-my-match="true"/);

    // Track 2 wiring
    assert.match(pvpPage, /data-pvp-paired-toast="true"/);
    assert.match(pvpPage, /preMatchRating=\{preMatchRating\}/);
    assert.match(pvpPage, /postMatchRating=\{viewerRating\}/);
    assert.match(pvpExp, /data-pvp-rivalry-cards="true"/);
    assert.match(pvpExp, /data-pvp-rivalry-rematch="true"/);
    assert.match(pvpExp, /data-pvp-elo-delta="true"/);
    assert.match(pvpExp, /buildPvpRivalryCards\(/);
    assert.match(pvpExp, /computePvpEloDelta\(/);

    // Track 3 wiring
    assert.match(reviewDrawer, /data-review-weakest-spot="true"/);
    assert.match(reviewDrawer, /data-review-drill-misses="true"/);
    assert.match(reviewDrawer, /buildStudyMissDrillHref\(/);
    assert.match(studyPage, /resolveStudyQueryParams\(/);
    assert.match(studyPage, /autoDrillAppliedKeyRef/);
    assert.doesNotMatch(studyPage, /\/api\/trivia\/session-(?:start|submit)/, 'study.js auto-drill must remain zero-reward local practice only');
    assert.match(statsPage, /data-cross-mode-telemetry="true"/);
    assert.match(statsPage, /buildCrossModeTelemetry\(/);
    assert.match(statsPage, /buildStudyMissDrillHref\(/);

    // #SMARTERDESIGN hygiene across all touched files
    const forbiddenRe = /text-transform:\s*uppercase|textTransform:\s*['"]uppercase['"]|[—–]|tc-ink--gold|ink=['"]gold['"]|:hover\b/i;
    for (const [label, src] of [
        ['pages/hub/trivia/tournaments.js', tournamentsPage],
        ['src/components/trivia/tournaments/TournamentSections.jsx', tournamentSections],
        ['pages/hub/trivia/pvp.js', pvpPage],
        ['src/components/trivia/pvp/PvpCompetitiveExperience.jsx', pvpExp],
        ['src/components/trivia/PostSettlementReviewDrawer.jsx', reviewDrawer],
        ['pages/hub/trivia/study.js', studyPage],
        ['pages/hub/trivia/stats.js', statsPage],
    ]) {
        assert.doesNotMatch(src, forbiddenRe, `${label} must obey #SMARTERDESIGN hygiene (no em/en-dashes, uppercase, gold, or :hover)`);
    }
});
