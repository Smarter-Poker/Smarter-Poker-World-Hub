/**
 * Nightly Trivia sweep laws, 2026-12-03 (Lane E). Each test pins one defect
 * found driving the tournament page and its promotional surfaces through every
 * state after the Dec 2-3 redesign.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { buildLiveDeckModel, deckEventDate, liveRoundClock } from '../src/components/trivia/tournaments/tournamentModel.mjs';

const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');

const CANCELLED = {
    tournamentId: 't1', state: 'cancelled', startsAt: '2026-12-04T02:00:00.000Z', localDate: '2026-12-03',
    humansEntered: 3, horsesEntered: 0, bracketCapacity: 256, entryFee: 100,
    prizePoolBasis: 'projected', projectedPrizePool: 23040, estimatedPrizePool: 270, viewer: { entered: true },
};

test('a cancelled event shows no prize pool and no seed, only what happened to the entry', () => {
    const pending = buildLiveDeckModel({ tournament: CANCELLED, myRun: { entered: true, entrant: { seed: 1 } }, nowMs: Date.parse('2026-12-04T03:00:00Z'), signedIn: true });
    assert.equal(pending.state, 'refund');
    assert.deepEqual(pending.stats.map(s => `${s.label}: ${s.value}`), ['Players: 3 / 256', 'Your Entry: Refund Pending']);
    const refunded = buildLiveDeckModel({ tournament: CANCELLED, myRun: { entered: true, entrant: { entryState: 'refunded' } } });
    assert.equal(refunded.stats.at(-1).value, 'Refunded');
    const outsider = buildLiveDeckModel({ tournament: { ...CANCELLED, viewer: { entered: false } }, myRun: null });
    assert.equal(outsider.stats.at(-1).value, 'None');
    for (const deck of [pending, refunded, outsider]) {
        assert.ok(!deck.stats.some(s => /Pool|Seed/.test(s.label)), 'no pool or seed on a cancelled event');
    }
});

test('a finished event is dated in Chicago, never as a raw ISO date', () => {
    const deck = buildLiveDeckModel({ tournament: CANCELLED, myRun: null });
    assert.equal(deck.whenLabel, 'Thu, Dec 3');
    assert.doesNotMatch(deck.whenLabel, /^\d{4}-\d{2}-\d{2}$/);
    // 02:00 UTC on Dec 4 is still Dec 3 in Chicago.
    assert.equal(deckEventDate({ startsAt: '2026-12-04T02:00:00Z' }), 'Thu, Dec 3');
    assert.equal(deckEventDate({}), '8:00 PM CT');
    assert.equal(deckEventDate({ localStartTime: '13:00' }), '1:00 PM CT', 'the fallback follows the event slot');
});

test('promotional Nightly links never viewport-prefetch the tournament page', () => {
    // The lobby banner's link is pinned in trivia-lobby-cold-budget.law.test.mjs.
    for (const rel of ['src/components/trivia/NightlyHubCountdown.jsx']) {
        const links = read(rel).match(/<Link\b[\s\S]*?>/g) || [];
        assert.ok(links.length > 0, rel);
        for (const link of links) assert.match(link, /prefetch=\{false\}/, rel);
    }
});

test('a viewer with no seat still sees the live round clock, read from summary.rounds', () => {
    const now = Date.parse('2026-12-04T02:03:00Z');
    const summary = {
        currentRound: 2,
        rounds: [
            { roundNumber: 1, status: 'closed', opensAt: '2026-12-04T02:00:00Z', deadlineAt: '2026-12-04T02:05:00Z' },
            { roundNumber: 2, status: 'open', opensAt: '2026-12-04T02:01:00Z', deadlineAt: '2026-12-04T02:04:30Z' },
            { roundNumber: 3, status: 'pending', opensAt: null, deadlineAt: null },
        ],
    };
    assert.deepEqual(liveRoundClock(summary, now), { seconds: 90, label: 'Round 2 Closes In', tone: 'blue' });
    const between = { currentRound: 2, rounds: [{ roundNumber: 2, status: 'closed' }, { roundNumber: 3, status: 'pending', opensAt: '2026-12-04T02:04:00Z' }] };
    assert.equal(liveRoundClock(between, now).label, 'Round 3 Starts In');
    assert.equal(liveRoundClock({}, now), null);
    const deck = buildLiveDeckModel({ tournament: { ...CANCELLED, state: 'live', viewer: { entered: false } }, summary, myRun: { entered: false }, nowMs: now });
    assert.equal(deck.clock.label, 'Round 2 Closes In');
    // The old code read summary.roundDeadline, which the server never sends.
    assert.doesNotMatch(read('src/components/trivia/tournaments/tournamentModel.mjs'), /summary\?\.roundDeadline/);
});

test('Trivia passes the image priority hint in the form React 18 renders', () => {
    // React 18.3 warns on camelCase fetchPriority and drops it, so the first
    // mode image lost its high-priority hint and the lobby logged a console error.
    const files = ['src/components/trivia/TriviaLobby.jsx', 'pages/hub/trivia/index.js', 'pages/hub/trivia/tournaments.js'];
    for (const rel of files) assert.doesNotMatch(read(rel), /\bfetchPriority=/, rel);
    assert.match(read('src/components/trivia/TriviaLobby.jsx'), /fetchpriority=\{priority \? 'high' : undefined\}/);
});
