/** Nightly attendance streak: a statistic from the player's own history, never a grant. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { NIGHTLY_STREAK_GOAL, chicagoLocalDate, computeNightlyStreak } from '../src/lib/trivia/nightlyStreak.mjs';

const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
const night = (localDate, extra = {}) => ({ localDate, state: 'settled', entryState: 'entered', ...extra });

test('consecutive nights count, ending tonight or last night', () => {
    const items = [night('2026-12-02'), night('2026-12-01'), night('2026-11-30'), night('2026-11-27')];
    assert.deepEqual(computeNightlyStreak(items, '2026-12-02'), { nights: 3, playedToday: true, alive: true, goal: NIGHTLY_STREAK_GOAL });
    assert.equal(computeNightlyStreak(items, '2026-12-03').nights, 3, 'alive through tonight when last night was played');
    assert.equal(computeNightlyStreak(items, '2026-12-03').playedToday, false);
    assert.equal(computeNightlyStreak(items, '2026-12-04').nights, 0, 'a missed night ends it');
    assert.equal(computeNightlyStreak([], '2026-12-02').alive, false);
    assert.equal(computeNightlyStreak(items, 'not-a-date').nights, 0);
});

test('a cancelled or refunded night neither counts nor breaks the streak', () => {
    const items = [night('2026-12-02'), night('2026-12-01', { state: 'cancelled', entryState: 'refunded' }), night('2026-11-30')];
    assert.equal(computeNightlyStreak(items, '2026-12-02').nights, 2);
    assert.equal(computeNightlyStreak([night('2026-12-02', { entryState: 'refunded' })], '2026-12-02').nights, 0);
    assert.equal(computeNightlyStreak([night('2026-12-05')], '2026-12-02').nights, 0, 'future rows are ignored');
});

test('the Chicago date rolls at midnight Central, not at midnight UTC', () => {
    assert.equal(chicagoLocalDate(Date.parse('2026-12-03T04:30:00Z')), '2026-12-02');
    assert.equal(chicagoLocalDate(Date.parse('2026-12-03T06:30:00Z')), '2026-12-03');
});

test('the streak line is wired, reads only the history route, and promises no reward', () => {
    const page = read('pages/hub/trivia/tournaments.js');
    assert.match(page, /<NightlyAttendanceStreak\s+signedIn=\{signedIn\}/);
    const component = read('src/components/trivia/tournaments/NightlyAttendanceStreak.jsx');
    assert.match(component, /\/api\/trivia\/nightly\/history\?limit=30/);
    assert.match(component, /entered && eventLocalDate\s*\? \[\.\.\.items, \{ localDate: eventLocalDate/, 'a held entry for tonight counts at once');
    assert.doesNotMatch(component, /method: 'POST'|Free Entry|Of 7/i, 'no grant is implied before the ledger change exists');
});
