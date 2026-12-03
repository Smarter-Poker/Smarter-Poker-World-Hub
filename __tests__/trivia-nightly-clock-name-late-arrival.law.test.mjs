/**
 * Nightly Trivia Tournament, Lane B laws (2026-12-02):
 *  1. The page clock is anchored to the server, measured on the monotonic
 *     clock, latency-aware for display, and the automatic time-out skip can
 *     never fire ahead of the server.
 *  2. Every surface shows the event name with its time zone (8 PM CT).
 *  3. A player who arrives after registration closed is told so plainly and
 *     offered Watch Live plus a one-tap reminder for the next event.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
    MAX_LATENCY_COMPENSATION_MS,
    buildClockAnchor,
    chooseClockAnchor,
    conservativeNowMs,
    displayNowMs,
} from '../src/lib/trivia/nightlyClock.mjs';
import { nightlyDisplayName } from '../src/lib/trivia/nightlyDisplayName.mjs';
import { projectNightlyDto } from '../src/lib/trivia/nightlyTournamentPolicy.mjs';
import { nextNightlyAfter, secondsUntil } from '../src/components/trivia/tournaments/tournamentModel.mjs';

const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
const SERVER = '2026-12-04T02:00:10.000Z';
const SERVER_MS = Date.parse(SERVER);

test('a wrong or jumping device clock cannot move a deadline', () => {
    // Monotonic readings only: nothing here ever sees Date.now().
    const anchor = buildClockAnchor({ serverTime: SERVER, startedAt: 5_000, receivedAt: 5_200 });
    assert.equal(anchor.serverMs, SERVER_MS);
    assert.equal(anchor.latencyMs, 100);
    assert.equal(conservativeNowMs(anchor, 8_200), SERVER_MS + 3_000);
    assert.equal(displayNowMs(anchor, 8_200), SERVER_MS + 3_100);
    // A monotonic reading can never be earlier; a defensive clamp keeps time from running backwards.
    assert.equal(conservativeNowMs(anchor, 1_000), SERVER_MS);
    const page = read('pages/hub/trivia/tournaments.js');
    assert.doesNotMatch(page, /serverNowMs\(/, 'the page no longer measures elapsed time on the device wall clock');
    assert.match(page, /const startedAt = monotonicNow\(\);/);
    assert.match(read('src/lib/trivia/nightlyClock.mjs'), /performance\.now\(\)/);
});

test('slow connections: the countdown is latency-aware and the auto-skip never beats the server', () => {
    const slow = buildClockAnchor({ serverTime: SERVER, startedAt: 0, receivedAt: 1_800 });
    assert.equal(slow.latencyMs, MAX_LATENCY_COMPENSATION_MS, 'compensation is capped');
    const deadline = new Date(SERVER_MS + 20_000).toISOString();
    for (const elapsed of [0, 5_000, 19_000, 19_300, 20_000, 20_700]) {
        const now = 1_800 + elapsed;
        assert.ok(conservativeNowMs(slow, now) <= displayNowMs(slow, now));
        // The true server clock is somewhere between the two estimates (downlink 0..1800 ms),
        // so the conservative clock is never ahead of it.
        assert.ok(conservativeNowMs(slow, now) <= SERVER_MS + elapsed + 1_800);
    }
    // At 19.3 s elapsed the display already reads zero, the conservative clock does not.
    assert.equal(secondsUntil(deadline, displayNowMs(slow, 1_800 + 19_300)), 0);
    assert.equal(secondsUntil(deadline, conservativeNowMs(slow, 1_800 + 19_300)), 1);
    const page = read('pages/hub/trivia/tournaments.js');
    assert.match(page, /const timeoutSeconds = useMemo\(\(\) => secondsUntil\(activeQuestion\?\.deadlineAt, timeoutNowMs\)/);
    assert.match(page, /if \(!activeQuestion\?\.id \|\| timeoutSeconds !== 0 \|\| pending/,
        'the automatic skip waits for the clock that can only run behind the server');
    assert.doesNotMatch(page, /if \(!activeQuestion\?\.id \|\| questionSeconds !== 0/);
});

test('the better anchor is kept, and a stale one is always replaced', () => {
    const fast = buildClockAnchor({ serverTime: SERVER, startedAt: 0, receivedAt: 80 });
    const slow = buildClockAnchor({ serverTime: SERVER, startedAt: 1_000, receivedAt: 3_000 });
    assert.equal(chooseClockAnchor(fast, slow), fast);
    assert.equal(chooseClockAnchor(null, slow), slow);
    assert.equal(chooseClockAnchor(fast, null), fast);
    const later = buildClockAnchor({ serverTime: SERVER, startedAt: 30_000, receivedAt: 32_000 });
    assert.equal(chooseClockAnchor(fast, later), later);
    assert.equal(buildClockAnchor({ serverTime: 'nope', startedAt: 0, receivedAt: 1 }), null);
    assert.equal(displayNowMs(null, 5, 1234), 1234);
});

test('the event name always carries its time zone, without editing stored rows', () => {
    assert.equal(nightlyDisplayName('Tonight at 8 - Trivia Nightly Dec 3, 2026'), 'Tonight At 8 PM CT - Trivia Nightly Dec 3, 2026');
    assert.equal(nightlyDisplayName('Tonight At 8 PM CT - Trivia Nightly Dec 12, 2026'), 'Tonight At 8 PM CT - Trivia Nightly Dec 12, 2026');
    assert.equal(nightlyDisplayName('Trivia Nightly canary oct8-launch-zero-70'), 'Trivia Nightly canary oct8-launch-zero-70');
    assert.equal(nightlyDisplayName(null), 'Nightly Trivia Tournament');
    const schedule = projectNightlyDto('schedule', { success: true, instances: [{ tournamentId: 't', name: 'Tonight at 8 - Trivia Nightly Dec 3, 2026' }] });
    assert.equal(schedule.instances[0].name, 'Tonight At 8 PM CT - Trivia Nightly Dec 3, 2026');
    const history = projectNightlyDto('history', { success: true, total: 1, items: [{ tournamentId: 't', name: 'Tonight at 8 - Trivia Nightly Dec 1, 2026' }] });
    assert.equal(history.items[0].name, 'Tonight At 8 PM CT - Trivia Nightly Dec 1, 2026');
    assert.match(read('pages/hub/trivia/tournaments.js'), /const title = nightlyDisplayName\(tournament\?\.name\);/);
    assert.match(read('pages/hub/trivia/leaderboard.js'), /nightlyDisplayName\(tournament\.name\)/);
});

test('a late arrival is told registration closed and offered the next event', () => {
    const instances = [
        { tournamentId: 'tonight', scheduleKind: 'public_nightly', state: 'live', startsAt: '2026-12-04T02:00:00.000Z' },
        { tournamentId: 'after', scheduleKind: 'public_nightly', state: 'scheduled', startsAt: '2026-12-06T02:00:00.000Z' },
        { tournamentId: 'next', scheduleKind: 'public_nightly', state: 'registration', startsAt: '2026-12-05T02:00:00.000Z' },
        { tournamentId: 'canary', scheduleKind: 'canary', state: 'registration', startsAt: '2026-12-04T05:00:00.000Z' },
        { tournamentId: 'old', scheduleKind: 'public_nightly', state: 'settled', startsAt: '2026-12-03T02:00:00.000Z' },
    ];
    const next = nextNightlyAfter(instances, { tournamentId: 'tonight', startsAt: '2026-12-04T02:00:00.000Z' });
    assert.equal(next.tournamentId, 'next');
    assert.equal(next.label, 'Friday, Dec 4 At 8:00 PM CT');
    assert.equal(nextNightlyAfter([], {}), null);
    const page = read('pages/hub/trivia/tournaments.js');
    assert.match(page, /viewState === 'closed' && !myRun\?\.entered && !tournament\.viewer\?\.entered \? \(\s*<NightlyLateArrivalCard/);
    const card = read('src/components/trivia/tournaments/NightlyLateArrivalCard.jsx');
    assert.match(card, /Registration Closed At 8:00 PM CT/);
    assert.match(card, /Watch Live Bracket/);
    assert.match(card, /<NightlyReminderButton\s+tournamentId=\{next\.tournamentId\}/);
    assert.doesNotMatch(card, /\bHorses?\b/);
});
