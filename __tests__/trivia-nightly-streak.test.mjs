/** Nightly attendance streak: a statistic from the player's own history, never a grant. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { chicagoDay, computeNightlyStreak } from '../src/lib/trivia/nightlyStreak.mjs';

const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
const entry = (localDate, extra = {}) => ({ localDate, state: 'settled', entryState: 'entered', ...extra });
const day = (localDate, entryOpen = true) => ({ localDate, entryOpen });

test('consecutive days count, ending today or yesterday', () => {
    const items = [entry('2026-12-02'), entry('2026-12-01'), entry('2026-11-30'), entry('2026-11-27')];
    assert.deepEqual(computeNightlyStreak(items, day('2026-12-02')), { days: 3, playedToday: true });
    assert.deepEqual(computeNightlyStreak(items, day('2026-12-03')), { days: 3, playedToday: false });
    assert.equal(computeNightlyStreak(items, day('2026-12-04')).days, 0, 'a missed day ends it');
    assert.equal(computeNightlyStreak([], day('2026-12-02')).days, 0);
    assert.equal(computeNightlyStreak(null, day('not-a-date')).days, 0);
});

test('a Matinee and a Nightly on one day are one day', () => {
    const items = [entry('2026-12-02'), entry('2026-12-02'), entry('2026-12-01')];
    assert.equal(computeNightlyStreak(items, day('2026-12-02')).days, 2);
});

test('the streak never asks for an entry that can no longer be made', () => {
    const items = [entry('2026-12-01'), entry('2026-11-30')];
    assert.equal(computeNightlyStreak(items, day('2026-12-02', true)).days, 2);
    assert.equal(computeNightlyStreak(items, day('2026-12-02', false)).days, 0, 'the 8 PM event has started without them');
    assert.equal(computeNightlyStreak([entry('2026-12-02'), ...items], day('2026-12-02', false)).days, 3);
});

test('a cancelled or refunded day neither counts nor breaks the streak', () => {
    const refunded = { state: 'cancelled', entryState: 'refunded' };
    assert.equal(computeNightlyStreak([entry('2026-12-02'), entry('2026-12-01', refunded), entry('2026-11-30')], day('2026-12-02')).days, 2);
    assert.equal(computeNightlyStreak([entry('2026-12-02', refunded)], day('2026-12-02')).days, 0);
    assert.equal(computeNightlyStreak([entry('2026-12-02', refunded), entry('2026-12-02')], day('2026-12-02')).days, 1,
        'one cancelled event does not void the other one');
    assert.equal(computeNightlyStreak([entry('2026-12-05', { state: 'registration' })], day('2026-12-02')).days, 0, 'an entry for a later day is not counted yet');
});

test('the Chicago day rolls at midnight Central and closes at the 8 PM start', () => {
    assert.deepEqual(chicagoDay(Date.parse('2026-12-03T01:59:59Z')), { localDate: '2026-12-02', entryOpen: true });
    assert.deepEqual(chicagoDay(Date.parse('2026-12-03T02:00:00Z')), { localDate: '2026-12-02', entryOpen: false });
    assert.deepEqual(chicagoDay(Date.parse('2026-12-03T06:00:00Z')), { localDate: '2026-12-03', entryOpen: true });
    assert.deepEqual(chicagoDay(Date.parse('2026-07-02T00:59:59Z')), { localDate: '2026-07-01', entryOpen: true }, 'daylight time');
});

test('the streak line is wired, reads only the history route, and promises no reward', () => {
    assert.match(read('pages/hub/trivia/tournaments.js'), /<NightlyAttendanceStreak\s+signedIn=\{signedIn\}/);
    const component = read('src/components/trivia/tournaments/NightlyAttendanceStreak.jsx');
    assert.match(component, /\/api\/trivia\/nightly\/history\?limit=100/);
    assert.doesNotMatch(component, /method: 'POST'|Free Entry|Of 7|Reward/);
});
