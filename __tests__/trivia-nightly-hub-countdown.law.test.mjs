/**
 * World Hub and Trivia lobby countdown to the next Nightly (2026-12-02).
 *  - One shared schedule read per page, however many countdowns mount.
 *  - The World Hub plate belongs to the Trivia card: it renders only while
 *    that card is centred, under the card, and reserves no layout.
 *  - Nothing shows when no event is upcoming or the schedule cannot be read.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
    formatNightlyClock,
    loadNightlySchedule,
    nightlyCountdownModel,
    nightlyServerOffsetMs,
    pickNextNightly,
    resetNightlyScheduleCache,
} from '../src/lib/trivia/nightlyScheduleClient.mjs';

const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
const ok = (payload) => ({ ok: true, json: async () => payload });
const SCHEDULE = {
    success: true,
    serverTime: '2026-12-03T01:47:30.000Z',
    instances: [
        { tournamentId: 'old', scheduleKind: 'public_nightly', state: 'settled', startsAt: '2026-12-02T02:00:00.000Z' },
        { tournamentId: 'canary', scheduleKind: 'canary', state: 'registration', startsAt: '2026-12-03T01:50:00.000Z' },
        { tournamentId: 'tonight', scheduleKind: 'public_nightly', state: 'registration', startsAt: '2026-12-03T02:00:00.000Z' },
    ],
};

test('two countdowns on one page share a single schedule request', async () => {
    resetNightlyScheduleCache();
    let calls = 0;
    const fetchImpl = async () => { calls += 1; return ok(SCHEDULE); };
    const [a, b] = await Promise.all([loadNightlySchedule({ fetchImpl }), loadNightlySchedule({ fetchImpl })]);
    assert.equal(calls, 1);
    assert.equal(a, b);
    await loadNightlySchedule({ fetchImpl });
    assert.equal(calls, 1, 'a fresh result is reused');
    await loadNightlySchedule({ fetchImpl, nowMs: Date.now() + 60_000 });
    assert.equal(calls, 2, 'a stale result is read again');
    await loadNightlySchedule({ fetchImpl, scope: 'viewer' });
    assert.equal(calls, 3, 'the signed-in read is kept apart from the anonymous one');
});

test('a refused or failed schedule shows nothing and is not cached', async () => {
    resetNightlyScheduleCache();
    let calls = 0;
    const refused = async () => { calls += 1; return { ok: false, json: async () => ({ success: false, error: 'tournaments_temporarily_unavailable' }) }; };
    assert.equal(await loadNightlySchedule({ fetchImpl: refused }), null);
    assert.equal(await loadNightlySchedule({ fetchImpl: async () => { calls += 1; throw new Error('offline'); } }), null);
    assert.equal(calls, 2, 'a failure is retried on the next mount, not remembered');
    assert.equal(pickNextNightly(null), null);
    assert.equal(nightlyCountdownModel(null, Date.now()), null);
});

test('the countdown follows the server clock and the public nightly only', () => {
    const event = pickNextNightly(SCHEDULE);
    assert.equal(event.tournamentId, 'tonight', 'settled and non-public instances are skipped');
    const receivedAt = Date.parse('2026-12-03T05:00:00.000Z'); // device clock hours ahead
    const offset = nightlyServerOffsetMs(SCHEDULE, receivedAt);
    const model = nightlyCountdownModel(event, receivedAt + offset);
    assert.deepEqual(model, { state: 'countdown', label: 'Nightly Trivia Starts In', seconds: 750, tournamentId: 'tonight' });
    assert.equal(formatNightlyClock(750), '12:30');
    assert.equal(formatNightlyClock(7198), '01:59:58');
    assert.equal(nightlyCountdownModel({ ...event, state: 'live' }, 0).label, 'Nightly Trivia Live Now');
    assert.equal(nightlyCountdownModel(event, Date.parse(event.startsAt) + 5000).state, 'starting');
});

test('the World Hub plate is tied to the centred Trivia card and reserves no layout', () => {
    const hub = read('src/world/WorldHub.tsx');
    assert.match(hub, /<NightlyHubCountdown active=\{centredCardId === 'trivia'\} \/>/);
    assert.match(hub, /onIndexChange=\{handleCarouselIndexChange\}/);
    assert.match(hub, /onActiveIndexChange=\{setCentredCardIndex\}/, 'the non-3D carousel reports its centred card too');
    const plate = read('src/components/trivia/NightlyHubCountdown.jsx');
    assert.match(plate, /useNextNightly\(\{ enabled: active \}\)/, 'no request until the Trivia card is centred');
    assert.match(plate, /if \(!active \|\| !countdown\) return null;/);
    assert.match(plate, /8 PM CT/);
    const css = read('src/components/trivia/NightlyHubCountdown.module.css');
    assert.match(css, /position: absolute;/);
    assert.match(css, /min-height: 44px;/);
    assert.doesNotMatch(css, /gradient|:hover/);
    // The hub home stays free of adverts: nothing new is mounted in pages/hub/index.js.
    assert.doesNotMatch(read('pages/hub/index.js'), /NightlyHubCountdown|NightlyCountdownBanner/);
});

test('the Trivia lobby banner reads the same shared schedule', () => {
    const banner = read('src/components/trivia/NightlyCountdownBanner.jsx');
    assert.match(banner, /loadNightlySchedule\(\{ fetchImpl: signedIn \? authedFetch : undefined, scope: signedIn \? 'viewer' : 'anon' \}\)/);
    assert.doesNotMatch(banner, /\/api\/trivia\/nightly\/schedule\?days=2', \{/, 'no private fetch of its own');
    assert.match(read('pages/hub/trivia/index.js'), /<NightlyCountdownBanner/);
});
