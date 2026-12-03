/**
 * Nightly show-up tracking (2026-12-02): a read-only operator report of who
 * actually played, plus allow-listed client engagement events.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { buildNightlyShowUpReport } from '../src/lib/trivia/nightlyShowUpReport.mjs';
import {
    buildCompetitiveJourneyEvent,
    createCompetitiveJourneyTracker,
} from '../src/lib/trivia/competitiveJourneyAnalytics.mjs';

const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
const seat = (round, status, opened, answered, id = 't1') => ({ tournament_id: id, round_number: round, status, session_opened_at: opened ? '2026-12-03T02:01:00Z' : null, answered_count: answered });

test('the report counts humans who opened, answered, no-showed and dropped by round', () => {
    const [event] = buildNightlyShowUpReport({
        tournaments: [{ tournament_id: 't1', scheduled_local_date: '2026-12-02', start_time: '2026-12-03T02:00:00Z', lifecycle_state: 'settled', humans_entered: 6, horses_entered: 250 }],
        seats: [
            seat(1, 'finished', true, 10), seat(1, 'finished', true, 4), seat(1, 'no_show', false, 0), seat(1, 'finished', true, 0),
            seat(2, 'finished', true, 10), seat(2, 'no_show', false, 0),
            seat(1, 'finished', true, 10, 'other-event'),
        ],
    });
    assert.equal(event.entrants, 256);
    assert.equal(event.humans, 6);
    assert.equal(event.housePlayers, 250);
    assert.equal(event.roundOneSeated, 4);
    assert.equal(event.roundOneByes, 2, 'humans with a first-round bye have no Round 1 seat');
    assert.equal(event.openedRoundOne, 3);
    assert.equal(event.answeredAny, 2);
    assert.equal(event.roundOneNoShows, 1);
    assert.equal(event.showUpRate, 75);
    assert.equal(event.humanNoShowsAllRounds, 2);
    assert.deepEqual(event.byRound.map(r => [r.round, r.seated, r.opened, r.finished, r.noShows]), [[1, 4, 3, 3, 1], [2, 2, 1, 1, 1]]);
    const [empty] = buildNightlyShowUpReport({ tournaments: [{ tournament_id: 'x', humans_entered: 0, horses_entered: 256 }] });
    assert.equal(empty.showUpRate, null);
    assert.deepEqual(buildNightlyShowUpReport(), []);
});

test('the report route is operator-gated and read-only', () => {
    const route = read('pages/api/admin/trivia-nightly-showup.js');
    assert.match(route, /trivia_operator_context_v1/);
    assert.match(route, /normalizeOperatorContext\(contextData\)\.allowed/);
    assert.match(route, /req\.method !== 'GET'/);
    assert.doesNotMatch(route, /\.(insert|update|upsert|delete)\(/);
    const rpcs = [...route.matchAll(/\.rpc\('([a-z0-9_]+)'/g)].map(m => m[1]);
    assert.deepEqual(rpcs, ['trivia_operator_context_v1'], 'no engine function is called');
    assert.match(read('pages/admin/trivia-operations.js'), /<NightlyShowUpPanel \/>/);
});

test('engagement events are allow-listed, carry no identifiers and fire once per action', () => {
    const payload = buildCompetitiveJourneyEvent('nightly_tournament', 'engagement', { action: 'view_tab', tab: 'bracket', tournamentId: 'secret', userId: 'u1' });
    assert.deepEqual(Object.keys(payload.properties).filter(k => k !== 'ref').sort(), ['action', 'mode', 'stage', 'tab']);
    assert.equal(buildCompetitiveJourneyEvent('nightly_tournament', 'engagement', { action: 'view_tab', tab: 'not-a-tab' }).properties.tab, undefined);
    const sent = [];
    const tracker = createCompetitiveJourneyTracker({ captureEvent: (event, props) => { sent.push(props); } });
    tracker.track('nightly_tournament', 'engagement', { action: 'deck_enter' });
    tracker.track('nightly_tournament', 'engagement', { action: 'deck_enter' });
    tracker.track('nightly_tournament', 'engagement', { action: 'view_tab', tab: 'bracket' });
    tracker.track('nightly_tournament', 'engagement', { action: 'view_tab', tab: 'field' });
    tracker.track('nightly_tournament', 'engagement', { action: 'open_recap' });
    assert.deepEqual(sent.map(p => `${p.action}:${p.tab || ''}`), ['deck_enter:', 'view_tab:bracket', 'view_tab:field', 'open_recap:']);
    // The original stages still emit once per mount.
    tracker.track('nightly_tournament', 'intent', { action: 'enter' });
    tracker.track('nightly_tournament', 'intent', { action: 'open_play' });
    assert.equal(sent.filter(p => p.stage === 'intent').length, 1);
});

test('the tournament page emits the engagement events', () => {
    const page = read('pages/hub/trivia/tournaments.js');
    assert.match(page, /trackEngagement\('view_tab', \{ tab: activeTab \}\)/);
    assert.match(page, /trackEngagement\('open_recap'\)/);
    assert.match(page, /trackEngagement\('open_event_details'\)/);
    assert.match(page, /\{ enter: 'deck_enter', play: 'deck_play', 'sign-in': 'deck_sign_in' \}/);
});
