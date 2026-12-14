/**
 * Wave A Master Roadmap (Conversion, Payout Clarity, In-Round UX, Anti-Cheat Friction & Growth)
 * Permanent Unit & Source-Contract Guards (2026-12-01):
 *   1. buildNightlyPayoutLadder matches canonical PostgreSQL tournamentPrizes() exactly to the Diamond.
 *   2. buildBracketPathSummary & formatTieBreakReason accurately project round path, remaining field, and tie-break callouts.
 *   3. formatTournamentSupportReceipt & formatPvpSupportReceipt produce clean, secret-free support receipts.
 *   4. Study Bookmark helpers (toggleStudyBookmark / load / save) + buildSpoilerFreeShareGrid ("Beat My Score").
 *   5. GuestSampleQuizCard (3 verified poker questions, zero DB/Diamond writes) + NightlyCountdownBanner + Push Recovery Guide.
 *   6. Live Competitive Copy-Friction (userSelect: 'none'), 5s Shot-Clock Tension Cues, PvP Opponent Scouting Strip,
 *      and #SMARTERDESIGN hygiene across every touched file.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import {
    buildBracketPathSummary,
    buildNightlyPayoutLadder,
    formatTieBreakReason,
    formatTournamentSupportReceipt,
} from '../src/components/trivia/tournaments/tournamentModel.mjs';
import { formatPvpSupportReceipt } from '../src/components/trivia/pvp/pvpModel.mjs';
import {
    buildSpoilerFreeShareGrid,
    loadStudyBookmarks,
    saveStudyBookmarks,
    toggleStudyBookmark,
} from '../src/lib/trivia/studySpacedRepetition.mjs';

const ROOT = process.cwd();
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8');

test('Wave A Unit 1: buildNightlyPayoutLadder matches canonical PostgreSQL rules to the exact Diamond', () => {
    const ladder = buildNightlyPayoutLadder({
        rulesVersionId: 'tournament.nightly@2',
        prizePoolBasis: 'projected',
        projectedPrizePool: 23040,
        estimatedPrizePool: 0,
    });

    assert.ok(ladder);
    assert.equal(ladder.pool, 23040);
    assert.equal(ladder.basis, 'projected');
    assert.equal(ladder.paidPlaces, 8);
    assert.equal(ladder.tiers.length, 4);

    // Total distributed across all 8 ITM spots must equal exact pool (23,040).
    const sum = ladder.tiers.reduce((acc, tier) => acc + tier.eachAmount * tier.places, 0);
    assert.equal(sum, 23040, 'Payout ladder must sum to the exact prize pool with remainder to champion');
    assert.equal(ladder.tiers[0].label, '1st Place');
    assert.equal(ladder.tiers[0].eachAmount, 7374);
    assert.equal(ladder.tiers[1].label, '2nd Place');
    assert.equal(ladder.tiers[1].eachAmount, 4608);
    assert.equal(ladder.tiers[2].label, '3rd To 4th');
    assert.equal(ladder.tiers[2].eachAmount, 2649);
    assert.equal(ladder.tiers[3].label, '5th To 8th');
    assert.equal(ladder.tiers[3].eachAmount, 1440);

    // Zero or invalid pool returns null cleanly.
    assert.equal(buildNightlyPayoutLadder({ rulesVersionId: 'tournament.nightly@2', estimatedPrizePool: 0 }), null);
});

test('Wave A Unit 2: buildBracketPathSummary and formatTieBreakReason track Path To The Final and tie-breaks', () => {
    const path = buildBracketPathSummary({
        tournament: { state: 'live', bracketCapacity: 256 },
        summary: { field: { rounds: 8, bracketSize: 256 }, currentRound: 3 },
        myRun: {
            current: { roundNumber: 3, matchupId: 'm-3' },
            history: [
                { roundNumber: 1, result: 'won' },
                { roundNumber: 2, result: 'won' },
            ],
        },
    });
    assert.ok(path);
    assert.equal(path.totalRounds, 8);
    assert.equal(path.playersRemaining, 64);
    assert.equal(path.rounds[0].status, 'won');
    assert.equal(path.rounds[1].status, 'won');
    assert.equal(path.rounds[2].status, 'live');
    assert.equal(path.rounds[3].status, 'upcoming');

    const speedTie = formatTieBreakReason('lower_total_answer_ms');
    assert.equal(speedTie.isTieBreak, true);
    assert.match(speedTie.label, /Faster Total Answer Speed/);

    const scoreWin = formatTieBreakReason('more_correct');
    assert.equal(scoreWin.isTieBreak, false);
});

test('Wave A Unit 3: support receipt formatters output clean audit trails with zero secrets', () => {
    const tournText = formatTournamentSupportReceipt({
        tournament: { tournamentId: 't-123', name: 'Nightly Trivia', localDate: '2026-12-01' },
        myRun: { entrant: { rank: 2 } },
        receipt: {
            entry: { amount: 100, reference: 'ent_ref_1', journalId: 'j_1', fundingSource: 'player_wallet' },
            payout: { amount: 4608, reference: 'pay_ref_1' },
            settlement: { state: 'settled', settlementId: 'set_1', idempotencyKey: 'idem_1' },
        },
    });
    assert.match(tournText, /Tournament ID: t-123/);
    assert.match(tournText, /Final Rank: #2/);
    assert.match(tournText, /Payout: 4,608 Diamonds/);
    assert.match(tournText, /Settlement ID: set_1/);

    const pvpText = formatPvpSupportReceipt({
        match: { id: 'pvp-99', opponent: { isHorse: false, displayName: 'AceRival' } },
        result: {
            outcome: 'win',
            myCorrect: 16,
            opponentCorrect: 14,
            stake: 50,
            payout: 90,
            net: 40,
            stakeReference: 'pvp_stake_99',
            settlementReference: 'pvp_settle_99',
            settledAt: '2026-12-01T22:00:00Z',
            rulesVersion: 'pvp.standard@2',
        },
    });
    assert.match(pvpText, /Victory Vs AceRival/);
    assert.match(pvpText, /Match ID: pvp-99/);
    assert.match(pvpText, /Net: \+40 Diamonds/);
    assert.match(pvpText, /Settlement Reference: pvp_settle_99/);
});

test('Wave A Unit 4: Study bookmarks round-trip account-scoped and buildSpoilerFreeShareGrid builds Beat My Score grid', () => {
    const mem = new Map();
    const store = {
        getItem: (k) => (mem.has(k) ? mem.get(k) : null),
        setItem: (k, v) => { mem.set(k, String(v)); },
    };

    const sample = {
        questionId: 'q-icm-1',
        question: 'What Is ICM Bubble Factor?',
        options: ['A', 'B', 'C', 'D'],
        correctIndex: 1,
        category: 'icm_chip_ev',
        explanation: 'Ratio Of Equity Lost To Gained.',
    };
    const firstToggle = toggleStudyBookmark([], sample);
    assert.equal(firstToggle.saved, true);
    assert.equal(firstToggle.items.length, 1);
    assert.equal(saveStudyBookmarks('user-1', firstToggle.items, store), true);
    assert.equal(loadStudyBookmarks('user-1', store).length, 1);
    assert.equal(loadStudyBookmarks('user-2', store).length, 0, 'Bookmarks must remain strictly account-scoped');

    const secondToggle = toggleStudyBookmark(firstToggle.items, sample);
    assert.equal(secondToggle.saved, false);
    assert.equal(secondToggle.items.length, 0);

    const shareText = buildSpoilerFreeShareGrid({
        grid: 'CCWCSCCWCC',
        mode: 'daily',
        modeTitle: 'Daily Trivia',
        correct: 7,
        total: 10,
        streak: 5,
    });
    assert.match(shareText, /Smarter\.Poker Daily Trivia \| 7\/10 \| 5-Day Streak/);
    assert.match(shareText, /🟩🟩🟥🟩⬜/);
    assert.match(shareText, /Beat My Score: https:\/\/smarter\.poker\/hub\/trivia\/daily\?targetScore=7/);
});

test('Wave A Wiring & #SMARTERDESIGN Hygiene: all Wave A upgrades are wired cleanly with zero forbidden patterns', () => {
    const files = {
        tournamentSections: read('src/components/trivia/tournaments/TournamentSections.jsx'),
        tournamentsPage: read('pages/hub/trivia/tournaments.js'),
        reminderBtn: read('src/components/trivia/NightlyReminderButton.jsx'),
        countdownBanner: read('src/components/trivia/NightlyCountdownBanner.jsx'),
        guestHook: read('src/components/trivia/GuestSampleQuizCard.jsx'),
        hubIndex: read('pages/hub/trivia/index.js'),
        pvpExp: read('src/components/trivia/pvp/PvpCompetitiveExperience.jsx'),
        triviaResult: read('src/components/trivia/TriviaResult.jsx'),
        modePage: read('pages/hub/trivia/[mode].js'),
        reviewDrawer: read('src/components/trivia/PostSettlementReviewDrawer.jsx'),
        studyPage: read('pages/hub/trivia/study.js'),
    };

    // Nightly payout ladder, Path-to-Final, tie-break callout, receipt copy, copy-friction, 5s heartbeat
    assert.match(files.tournamentSections, /data-nightly-payout-ladder="true"/);
    assert.match(files.tournamentSections, /data-bracket-path-summary="true"/);
    assert.match(read('src/components/trivia/tournaments/TournamentLiveDeck.jsx'), /data-tie-break-callout="true"/);
    assert.match(files.tournamentSections, /data-copy-tournament-receipt="true"/);
    assert.match(files.tournamentSections, /data-copy-protected="true"/);
    const show = read('src/components/trivia/QuestionShow.jsx');
    assert.ok(show.includes("reading || left <= 0 || (race.external && mode !== 'tournaments')"));
    assert.ok(show.includes('sound.clockHeartbeatTick(left)'));
    assert.ok(files.tournamentSections.includes('!race.reading && <ShotClockRing'));
    assert.ok(files.tournamentSections.includes('seconds: shotClockSeconds'));
    assert.doesNotMatch(files.tournamentsPage, /clockHeartbeatTick/);
    assert.match(files.reminderBtn, /data-push-recovery-guide="true"/);

    // Hub countdown banner + Guest 3-Question playable hook (zero DB writes)
    assert.match(files.countdownBanner, /data-nightly-countdown-banner="true"/);
    assert.match(files.guestHook, /data-guest-sample-quiz="true"/);
    assert.doesNotMatch(files.guestHook, /supabase|fetch\(|authedFetch/, 'GuestSampleQuizCard must make zero network/DB writes');
    assert.match(files.hubIndex, /<NightlyCountdownBanner/);
    assert.match(files.hubIndex, /<GuestSampleQuizCard\b/);

    // 1v1 PvP scouting, receipt copy, copy-friction, 5s heartbeat
    assert.match(files.pvpExp, /data-pvp-opponent-scouting="true"/);
    assert.match(files.pvpExp, /data-copy-pvp-receipt="true"/);
    assert.match(files.pvpExp, /data-copy-protected="true"/);
    assert.match(files.pvpExp, /clockHeartbeatTick\(matchSeconds\)/);

    // Spoiler-free Daily share grid + Beat My Score target banner + Study bookmarking
    assert.match(files.triviaResult, /data-copy-share-grid="true"/);
    assert.match(files.modePage, /data-beat-score-banner="true"/);
    assert.match(files.reviewDrawer, /data-bookmark-question="true"/);
    assert.match(files.studyPage, /id: 'bookmarked', label: 'Bookmarked'/);
    assert.match(files.studyPage, /data-study-bookmark-toggle="true"/);

    // #SMARTERDESIGN hygiene on new/updated Wave A components
    const forbiddenRe = /text-transform:\s*uppercase|textTransform:\s*['"]uppercase['"]|[—–]|tc-ink--gold|ink=['"]gold['"]|:hover\b/i;
    for (const [name, src] of [
        ['NightlyCountdownBanner.jsx', files.countdownBanner],
        ['GuestSampleQuizCard.jsx', files.guestHook],
        ['NightlyReminderButton.jsx', files.reminderBtn],
        ['TournamentSections.jsx', files.tournamentSections],
        ['PvpCompetitiveExperience.jsx', files.pvpExp],
        ['PostSettlementReviewDrawer.jsx', files.reviewDrawer],
        ['study.js', files.studyPage],
    ]) {
        assert.doesNotMatch(src, forbiddenRe, `${name} must obey #SMARTERDESIGN hygiene`);
    }
});
