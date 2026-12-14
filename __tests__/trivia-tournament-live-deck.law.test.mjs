/**
 * Nightly Trivia Tournament: owner laws of 2026-12-02.
 *
 *  1. No opponent, entrant, label or line of copy on a tournament surface is
 *     ever named "Horse" (Dan: "it can NEVER EVER say HORSE as any opponent or
 *     name").
 *  2. The phone layout is one screen: the live deck leads, the Event Ledger
 *     opens from it, and only the open view scrolls.
 *  3. Countdown clocks, answer feedback and the end-of-round recap exist and
 *     read server data only.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
    buildLiveDeckModel,
    buildRoundRecapModel,
    clockParts,
    participantLabel,
    shotClockFraction,
} from '../src/components/trivia/tournaments/tournamentModel.mjs';

const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
const stripComments = (text) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

const TOURNAMENT_SURFACES = [
    'pages/hub/trivia/tournaments.js',
    'src/components/trivia/tournaments/TournamentSections.jsx',
    'src/components/trivia/tournaments/TournamentLiveDeck.jsx',
    'src/components/trivia/NightlySpectatorBanner.jsx',
    'src/components/trivia/NightlyCountdownBanner.jsx',
    'src/components/trivia/NightlyReminderButton.jsx',
    'src/components/trivia/daily/NightlyInviteCard.jsx',
    'src/components/trivia/MonthlyChampionshipPanel.jsx',
];

test('no tournament surface prints the word Horse', () => {
    for (const rel of TOURNAMENT_SURFACES) {
        // Capitalised whole word only: identifiers such as isHorse and the
        // server enum value 'horse' are data, not copy.
        assert.doesNotMatch(stripComments(read(rel)), /\bHorses?\b/, `${rel} must not print "Horse"`);
    }
});

test('the tournament page summary and FAQ schema do not print the word Horse', async () => {
    const summaries = read('src/lib/seo/hubPageSummariesData.js');
    const start = summaries.indexOf("'trivia-tournaments': {");
    const block = summaries.slice(start, summaries.indexOf('\n  },', start));
    assert.ok(start > 0 && block.length > 100);
    assert.doesNotMatch(block, /horse/i);
    const schema = read('src/lib/seo/summarySchema.js');
    assert.doesNotMatch(schema, /Smarter Horse/i);
    assert.match(schema, /Is The Nightly Poker Trivia Bracket Always Full\?/);
});

test('an opponent shows under its own name and is never labelled Horse', () => {
    assert.equal(participantLabel({ displayName: 'RiverKing', participantKind: 'horse' }), 'RiverKing');
    assert.equal(participantLabel({ displayName: 'RiverKing', participantKind: 'human' }), 'RiverKing');
    for (const name of ['Smarter Horse', 'Horse 014', 'smarter horse', '']) {
        const label = participantLabel({ displayName: name, participantKind: 'horse' });
        assert.equal(label, 'House Player');
        assert.doesNotMatch(label, /horse/i);
    }
    assert.doesNotMatch(participantLabel({ displayName: 'Smarter Horse', participantKind: 'human' }, 'Opponent'), /horse/i);
});

test('clock tiles drop the hours under one hour and flag the last minute', () => {
    assert.deepEqual(clockParts(7198).units.map(u => u.text), ['01', '59', '58']);
    assert.deepEqual(clockParts(749).units.map(u => `${u.text} ${u.caption}`), ['12 Min', '29 Sec']);
    assert.equal(clockParts(749).urgent, false);
    assert.equal(clockParts(60).urgent, true);
    assert.deepEqual(clockParts(90000).units.map(u => u.key), ['days', 'hours', 'minutes']);
    assert.equal(clockParts(null).known, false);
    assert.equal(clockParts(-5).units.at(-1).text, '00');
    assert.equal(shotClockFraction(10, 20), 0.5);
    assert.equal(shotClockFraction(25, 20), 1);
    assert.equal(shotClockFraction(null, 20), 1);
});

const NOW = Date.parse('2026-12-03T01:47:30.000Z');
const TOURNAMENT = {
    tournamentId: 't1', state: 'registration', startsAt: '2026-12-03T02:00:00.000Z',
    registrationOpensAt: '2026-12-02T02:00:00.000Z', registrationClosesAt: '2026-12-03T02:00:00.000Z',
    entryFee: 100, bracketCapacity: 256, humansEntered: 31, horsesEntered: 118, humanSeatsRemaining: 100,
    prizePoolBasis: 'projected', projectedPrizePool: 23040, estimatedPrizePool: 2790, viewer: { entered: false },
};

test('the live deck picks the running clock and the single next action', () => {
    const open = buildLiveDeckModel({ tournament: TOURNAMENT, nowMs: NOW, signedIn: true });
    assert.equal(open.clock.label, 'Starts In');
    assert.equal(open.clock.seconds, 750);
    assert.equal(open.cta.kind, 'enter');
    assert.equal(open.cta.label, 'Enter For 100 Diamonds');
    assert.deepEqual(open.stats.map(s => s.label), ['Projected Prize Pool', 'Players', 'Entry']);
    assert.equal(open.stats[1].value, '149 / 256', 'every entrant counts as a player');

    assert.equal(buildLiveDeckModel({ tournament: TOURNAMENT, nowMs: NOW, signedIn: false }).cta.kind, 'sign-in');
    const free = buildLiveDeckModel({ tournament: { ...TOURNAMENT, viewer: { entered: false, firstNightlyFree: true } }, nowMs: NOW, signedIn: true });
    assert.equal(free.cta.label, 'Enter Free Tonight');

    const live = { ...TOURNAMENT, state: 'live', prizePoolBasis: 'actual', viewer: { entered: true } };
    const playing = buildLiveDeckModel({
        tournament: live,
        myRun: { entered: true, entrant: { seed: 7 }, current: { phase: 'playing', roundNumber: 2, deadlineAt: '2026-12-03T01:49:00.000Z' }, history: [] },
        nowMs: NOW,
        signedIn: true,
    });
    assert.equal(playing.cta.kind, 'play');
    assert.equal(playing.clock.label, 'Round 2 Closes In');
    assert.equal(playing.clock.seconds, 90);
    const countdown = buildLiveDeckModel({
        tournament: live,
        myRun: { entered: true, entrant: {}, current: { phase: 'countdown', roundNumber: 3, opensAt: '2026-12-03T01:48:00.000Z' }, history: [] },
        nowMs: NOW,
        signedIn: true,
    });
    assert.equal(countdown.clock.label, 'Round 3 Starts In');
    assert.equal(countdown.cta, null);
    assert.equal(buildLiveDeckModel({ tournament: null }), null);
    assert.doesNotMatch(JSON.stringify([open, playing, countdown]), /horse/i);
});

test('the round recap arranges the server result and never grades', () => {
    const won = buildRoundRecapModel({
        recap: {
            roundNumber: 1, matchupId: 'm1', result: 'won', resultLabel: 'Round Won', resultInk: 'green', opponentName: 'RiverKing',
            myAnswered: 10, myCorrect: 8, opponentCorrect: 6, decidedReason: 'more correct', sessionId: 's1', roundsWon: 1, totalRounds: 8, payout: 0,
        },
        myRun: { current: { phase: 'countdown', roundNumber: 2, opensAt: '2026-12-03T01:48:00.000Z' } },
    });
    assert.equal(won.pips.filter(p => p === 'correct').length, 8);
    assert.equal(won.pips.filter(p => p === 'missed').length, 2);
    assert.equal(won.nextRoundNumber, 2);
    assert.equal(won.nextOpensAt, '2026-12-03T01:48:00.000Z');
    assert.deepEqual(won.stats.map(s => `${s.label}: ${s.value}`), ['Accuracy: 80%', 'Rounds Cleared: 1 Of 8', 'Decision: More Correct Answers']);

    const lost = buildRoundRecapModel({
        recap: {
            roundNumber: 2, result: 'lost', resultLabel: 'Eliminated', resultInk: 'red', opponentName: 'AlicePro',
            myAnswered: 10, myCorrect: 7, opponentCorrect: 7, decidedReason: 'lower total answer ms', roundsWon: 1, totalRounds: 8, payout: 0,
        },
    });
    assert.equal(lost.nextRoundNumber, null);
    assert.equal(lost.tieBreakLabel, 'Tie-Break: Faster Total Answer Speed');
    assert.equal(lost.nextLabel, 'Your Run Ends Here. The Bracket Plays On.');

    const hidden = buildRoundRecapModel({ recap: { roundNumber: 1, result: 'resolved', resultLabel: 'Round Complete', resultInk: 'green', opponentName: 'X', myAnswered: 10, myCorrect: null, opponentCorrect: null, roundsWon: 0, totalRounds: 8, payout: 0 } });
    assert.deepEqual(hidden.pips, [], 'no verdict is shown before the server reveals one');
    assert.equal(hidden.hasScores, false);
    assert.equal(buildRoundRecapModel({ recap: null }), null);
});

test('the page wires the deck, the feedback stamp and the recap from server data only', () => {
    const page = read('pages/hub/trivia/tournaments.js');
    const sections = read('src/components/trivia/tournaments/TournamentSections.jsx');
    const deck = read('src/components/trivia/tournaments/TournamentLiveDeck.jsx');
    assert.match(page, /<TournamentCommandDeck/);
    assert.ok(page.indexOf('<TournamentCommandDeck') < page.indexOf('<div className="tt-console-grid"'), 'the deck leads the page');
    assert.match(page, /data-details-open=\{detailsOpen \? 'true' : 'false'\}/);
    // A verdict animation plays only when the server response carries the verdict.
    assert.match(page, /typeof payload\?\.wasCorrect === 'boolean' \? payload\.wasCorrect : null/);
    assert.doesNotMatch(page, /correctIndex|correct_index|correctDisplayIndex/, 'the page never holds an answer key');
    assert.match(page, /sp\.trivia\.nightly-recap-seen:/, 'the recap opens once per resolved round');
    assert.match(page, /<RoundRecapPanel/);
    assert.match(sections, /<ShotClockRing secondsLeft=\{secondsLeft\}/);
    assert.match(sections, /<AnswerFeedbackStamp feedback=\{feedback\} \/>/);
    assert.match(deck, /role="timer"/);
    assert.match(deck, /prefers-reduced-motion: reduce/);
});

test('the phone layout is one screen and honours reduced motion', () => {
    const css = read('src/styles/worlds/trivia-console-tournaments.css');
    assert.match(css, /@media \(max-width: 899px\) and \(min-height: 560px\) \{/);
    assert.match(css, /\.tt-console-grid\[data-details-open='false'\] \.tt-ledger \{\s*display: none;/);
    assert.match(css, /\.tt-console-grid > :is\(\.tt-run, \.tt-center, \.tt-ledger\) \{\s*flex: 1 1 auto;\s*min-height: 0;\s*overflow-y: auto;/, 'only the open view scrolls');
    assert.doesNotMatch(css, /position: sticky/, 'the tab strip is held by the frame, not by a sticky bar');
    assert.match(css, /prefers-reduced-motion: reduce\) \{\s*\.trivia-tournaments-page :is\(\.tt-deck__dot/);
    for (const frame of ['tt-digit-drop', 'tt-stamp-in', 'tt-option-correct', 'tt-option-wrong', 'tt-pip-pop', 'tt-badge-pop']) {
        assert.match(css, new RegExp(`@keyframes ${frame} \\{`), `${frame} animation exists`);
    }
    // The module class names differ between the dev and production bundlers.
    assert.doesNotMatch(css, /TriviaConsole_|TriviaConsole-module/);
});

test('phones show four views plus More, and every view stays in TOURNAMENT_TABS', async () => {
    const { TOURNAMENT_TABS } = await import('../src/components/trivia/tournaments/tournamentModel.mjs');
    assert.deepEqual(TOURNAMENT_TABS.map(tab => tab.id), ['run', 'bracket', 'field', 'results', 'championship', 'challenges', 'club-nights', 'receipt', 'history']);
    const sections = read('src/components/trivia/tournaments/TournamentSections.jsx');
    assert.match(sections, /const PRIMARY_TAB_IDS = new Set\(\['run', 'bracket', 'field', 'results'\]\);/);
    assert.match(sections, /data-tabs-more-toggle="true"[\s\S]{0,200}aria-expanded=\{moreOpen\}/);
    assert.match(sections, /activeSecondary \? `More: \$\{activeSecondary\.label\}` : 'More'/, 'a view under More is still named on the strip');
    assert.match(sections, /event\.key === 'Escape' && moreOpen/);
    const css = read('src/styles/worlds/trivia-console-tournaments.css');
    assert.match(css, /\.tt-tabs__more \{\s*display: contents;/, 'desktop shows every view inline');
    assert.match(css, /\.tt-tabs\[data-more-open='true'\] \.tt-tabs__more \{\s*display: flex;/);
});

test('the phone bracket is stacked cards with no minimum width', () => {
    const css = read('src/styles/worlds/trivia-console-tournaments.css');
    const phone = css.slice(css.indexOf('/* Bracket: each matchup is a card that fits a phone'));
    assert.match(phone, /\.tt-bracket-list \{\s*min-width: 0;/);
    assert.match(phone, /grid-template-areas:\s*'slot slot status'\s*'home versus away';/);
    assert.match(phone, /\.tt-matchup\[data-current-path='true'\] \{\s*box-shadow: inset 4px 0 0/, 'the player path stays marked');
    assert.match(read('src/components/trivia/tournaments/TournamentSections.jsx'), /data-jump-to-my-match="true"/);
});

test('the frame fits under the guest bar and above the seat dock, and short screens scroll', () => {
    const css = read('src/styles/worlds/trivia-console-tournaments.css');
    assert.match(css, /height: calc\(100dvh - var\(--active-world-footer-height, 61px\) - var\(--tt-frame-top, 0px\)\);/);
    assert.match(css, /padding-bottom: calc\(6px \+ var\(--tt-dock-clearance, 0px\)\);/);
    assert.match(css, /@media \(max-height: 559px\) \{/);
    const deck = read('src/components/trivia/tournaments/TournamentLiveDeck.jsx');
    assert.match(deck, /export function useTournamentFrameInsets\(rootRef\)/);
    assert.match(deck, /aside\[aria-label="Return To Your Poker Seat"\]/);
    const page = read('pages/hub/trivia/tournaments.js');
    assert.match(page, /useTournamentFrameInsets\(pageRootRef\);/);
    assert.match(page, /<div ref=\{pageRootRef\} className="smarterdesign trivia-console-standalone trivia-tournaments-page"/);
});

test('the question header carries the round clock, not a copy of the shot clock', () => {
    const page = read('pages/hub/trivia/tournaments.js');
    assert.match(page, /pill=\{roundSecondsLeft !== null \? `Round \$\{formatCountdown\(roundSecondsLeft\)\}` : 'Round Live'\}/);
    assert.doesNotMatch(page, /pill=\{Number\.isFinite\(questionSeconds\)/);
});

test('the race bar counts answered questions only and never a correct count', async () => {
    const { buildRaceBarModel } = await import('../src/components/trivia/tournaments/tournamentModel.mjs');
    const session = { questionCount: 10, questions: [{ state: 'answered' }, { state: 'timeout' }, { state: 'unanswered' }] };
    const race = buildRaceBarModel({ session, pulse: { opponentName: 'RiverKing', answered: 4, questionCount: 10, seatState: 'playing', correct: 4 } });
    assert.deepEqual(race.lanes.map(l => [l.key, l.answered, l.pct]), [['you', 2, 20], ['opponent', 4, 40]]);
    assert.equal(race.lead, 'opponent');
    assert.equal(race.statusLabel, 'Opponent Leads By 2');
    assert.doesNotMatch(JSON.stringify(race), /correct/i);
    assert.equal(buildRaceBarModel({ session, pulse: null }), null);
    assert.equal(buildRaceBarModel({ session, pulse: { answered: 99, questionCount: 10 } }).lanes[1].pct, 100);
    const sections = read('src/components/trivia/tournaments/TournamentSections.jsx');
    assert.match(sections, /<TournamentRaceBar session=\{session\} pulse=\{opponentPulse\} \/>/);
    assert.match(sections, /data-final-seconds=\{!race\.reading && Number\.isFinite\(secondsLeft\) && secondsLeft <= 5 && selected === null \? 'true' : undefined\}/);
});

test('the round-start splash only draws the server countdown and never holds a request', async () => {
    const { roundStartSplash } = await import('../src/components/trivia/tournaments/tournamentModel.mjs');
    const opensAt = '2026-12-03T02:05:00.000Z';
    const at = (ms) => Date.parse(opensAt) + ms;
    const current = { phase: 'countdown', roundNumber: 2, opensAt };
    assert.equal(roundStartSplash({ current, nowMs: at(-5000) }), null);
    assert.deepEqual(roundStartSplash({ current, nowMs: at(-2400) }), { kind: 'count', label: 'Round 2 Starts In', big: '3' });
    assert.equal(roundStartSplash({ current, nowMs: at(-400) }).big, '1');
    assert.equal(roundStartSplash({ current: { ...current, phase: 'playing' }, nowMs: at(900) }).big, 'Go');
    assert.equal(roundStartSplash({ current: { ...current, phase: 'playing' }, nowMs: at(4500) }), null, 'Go clears itself');
    assert.equal(roundStartSplash({ current: { ...current, phase: 'playing' }, nowMs: at(900), hasQuestion: true }), null, 'never over a question');
    assert.equal(roundStartSplash({ current: { ...current, phase: 'playing', seat: { answered: 3 } }, nowMs: at(900) }), null);
    assert.equal(roundStartSplash({ current: null, nowMs: at(0) }), null);
    const moments = read('src/components/trivia/tournaments/TournamentLiveMoments.jsx');
    const splash = moments.slice(moments.indexOf('export function RoundStartSplash'), moments.indexOf('function CountUpDiamonds'));
    assert.doesNotMatch(splash, /setTimeout|await|fetch|nightlyRequest|onOpen/, 'the splash is display only');
    assert.match(read('src/styles/worlds/trivia-console-tournaments.css'), /\.tt-splash \{[^}]*pointer-events: none;/);
});

test('the celebration shows the receipt amount only, once per event', async () => {
    const { buildCelebrationModel } = await import('../src/components/trivia/tournaments/tournamentModel.mjs');
    const tournament = { tournamentId: 't1', name: 'Tonight', humansEntered: 31, horsesEntered: 118 };
    const champ = buildCelebrationModel({ tournament, myRun: { entered: true, entrant: { status: 'champion' }, history: [{ result: 'won' }, { result: 'bye' }] }, receipt: { payout: { amount: 9216, rank: 1 } } });
    assert.equal(champ.kind, 'champion');
    assert.equal(champ.amount, 9216);
    assert.equal(champ.title, 'Champion');
    assert.deepEqual(champ.stats.map(s => s.value), ['1st', '2', '149']);
    const pending = buildCelebrationModel({ tournament, myRun: { entered: true, entrant: { status: 'champion' }, history: [] }, receipt: null });
    assert.equal(pending.amount, 0, 'no amount is invented before the receipt exists');
    const paid = buildCelebrationModel({ tournament, myRun: { entered: true, entrant: { status: 'eliminated' }, history: [] }, receipt: { payout: { amount: 1152, rank: 5 } } });
    assert.equal(paid.title, '5th Place');
    assert.equal(buildCelebrationModel({ tournament, myRun: { entered: true, entrant: { status: 'eliminated' }, history: [] }, receipt: null }), null);
    assert.equal(buildCelebrationModel({ tournament, myRun: { entered: false }, receipt: { payout: { amount: 5 } } }), null);
    const page = read('pages/hub/trivia/tournaments.js');
    assert.match(page, /sp\.trivia\.nightly-celebrated:/);
    assert.match(page, /<TournamentCelebration/);
    assert.match(read('src/components/trivia/tournaments/TournamentLiveMoments.jsx'), /role="dialog" aria-modal="true"/);
});

test('loading shows a deck-shaped skeleton and still announces itself', () => {
    const page = read('pages/hub/trivia/tournaments.js');
    assert.match(page, /<TournamentDeskSkeleton \/>/);
    const moments = read('src/components/trivia/tournaments/TournamentLiveMoments.jsx');
    assert.match(moments, /data-tournament-skeleton="true" role="status"/);
    assert.match(moments, /Opening Tournament Desk/);
    const css = read('src/styles/worlds/trivia-console-tournaments.css');
    for (const frame of ['tt-final-seconds', 'tt-splash-pop', 'tt-rain', 'tt-skeleton-breathe']) {
        assert.match(css, new RegExp(`@keyframes ${frame} \\{`));
    }
    assert.match(css, /\.tt-play\[data-final-seconds='true'\], \.tt-celebrate__card/, 'reduced motion covers the live moments');
});

// Round 2 (2026-12-03) fixes. Each law fails on the code before its fix.
test('desktop bracket, field and results controls do not inherit the console-width font', () => {
    // Root cause: .tc-word sets font-size max(14px, 2.6cqw); in the 1300px desktop
    // console that is about 34px, and only the ledger, My Run and the tab strip had
    // a desktop override. The open view (.tt-center) now has its own.
    const css = read('src/styles/worlds/trivia-console-tournaments.css');
    const desktop = css.slice(css.indexOf('@media (min-width: 900px) {'));
    assert.match(desktop, /\.trivia-tournaments-page \.tt-center \.tc-word \{\s*padding-inline: 14px;\s*font-size: 14px;/);
    const base = read('src/styles/worlds/trivia-console.css');
    assert.match(base, /\.tc-word \{[\s\S]*?font: 700 max\(14px, 2\.6cqw\)/, 'if the base stops scaling, this override can go');
});

test('short phones compact the deck so the tab strip stays on screen above the seat dock', () => {
    // Root cause: at 375x667 with the seat dock the frame lost 68px, the deck kept
    // its 322px and the tab strip fell below the frame edge.
    const css = read('src/styles/worlds/trivia-console-tournaments.css');
    const short = css.slice(css.indexOf('@media (max-width: 899px) and (min-height: 560px) and (max-height: 740px) {'));
    const block = short.slice(0, short.indexOf('\n}\n'));
    for (const rule of [/\.tt-deck \.tt-clock__digits \{\s*font-size: clamp\(26px, 8\.5vw, 36px\);/, /\.tt-deck__stat \{\s*gap: 1px;/, /\.tt-console-grid \{\s*min-height: 170px;/]) {
        assert.match(block, rule);
    }
    assert.match(css, /@media \(max-height: 559px\) \{[\s\S]*?header h1 \{\s*font-size: clamp\(16px, 3\.4vw, 20px\) !important;/, 'landscape heading stays on one or two lines');
});

test('the seat-dock clearance follows the dock when it appears late or grows', () => {
    const deck = read('src/components/trivia/tournaments/TournamentLiveDeck.jsx');
    const hook = deck.slice(deck.indexOf('export function useTournamentFrameInsets'), deck.indexOf('export function TournamentClock'));
    assert.match(hook, /new ResizeObserver\(\(\) => schedule\(\)\)/);
    assert.match(hook, /sizes\.observe\(dock\)/);
    assert.match(hook, /sizes\?\.disconnect\(\)/);
    assert.match(hook, /new MutationObserver\(schedule\)/, 'a dock that mounts later is still caught');
});

test('the celebration names the event with its time zone', async () => {
    const { buildCelebrationModel } = await import('../src/components/trivia/tournaments/tournamentModel.mjs');
    const model = buildCelebrationModel({
        tournament: { tournamentId: 't', name: 'Tonight at 8 - Trivia Nightly Dec 2, 2026', state: 'settled' },
        myRun: { entered: true, entrant: { status: 'champion', finalRank: 1 } },
        receipt: { payout: { amount: 9216 } },
        viewState: 'champion',
    });
    assert.equal(model.eyebrow, 'Tonight At 8 PM CT - Trivia Nightly Dec 2, 2026');
});

test('desktop is one screen: deck and My Run on the left, the open view on the right', () => {
    const css = read('src/styles/worlds/trivia-console-tournaments.css');
    const start = css.indexOf('@media (min-width: 900px) and (min-height: 620px) {');
    assert.ok(start > 0, 'the framed desktop layout exists');
    const frame = css.slice(start, css.indexOf('@media (min-width: 900px) and (min-height: 1000px)'));
    assert.match(frame, /height: calc\(100dvh - var\(--active-world-footer-height, 61px\) - var\(--tt-frame-top, 0px\)\);/);
    assert.match(frame, /\.tt-stage \{\s*display: grid;\s*flex: 1 1 auto;\s*grid-template-columns: minmax\(340px, 0\.82fr\) minmax\(0, 1\.18fr\);/);
    assert.match(frame, /\.tt-stage > \.tt-deck \{\s*grid-area: 1 \/ 1 \/ 3 \/ 2;/);
    assert.match(frame, /grid-area: 4 \/ 1 \/ 5 \/ 2;\s*min-height: 0;\s*overflow-y: auto;/, 'My Run scrolls inside the left column');
    assert.match(frame, /\.tt-stage :is\(\.tt-center, \.tt-ledger\) \{\s*grid-area: 2 \/ 2 \/ 5 \/ 3;\s*min-height: 0;\s*overflow-y: auto;/);
    assert.match(frame, /\.tt-stage > \[data-art\] \{\s*display: none;/, 'the intro art yields to the frame on ordinary screens');
    // Below desktop, and on short desktop windows, the stage dissolves and the older layouts apply.
    assert.match(css, /\.trivia-tournaments-page \.tt-stage \{\s*display: contents;\s*\}/);
    const page = read('pages/hub/trivia/tournaments.js');
    const stage = page.indexOf('<div className="tt-stage" data-tournament-stage="true">');
    assert.ok(stage > 0 && stage < page.indexOf('<TournamentCommandDeck') && page.indexOf('<TournamentCommandDeck') < page.indexOf('<div className="tt-console-grid"'));
});
