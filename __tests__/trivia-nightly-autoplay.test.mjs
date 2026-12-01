// Nightly Trivia: rounds start by themselves and round pushes are honored.
//
// Owner direction 2026-11-29 (Dan): "NIGHTLY TRIVIA DOESN'T WORK, IT SHOULD BE
// 100 DIAMONDS TO ENTER, USERS SHOULD GET A PUSH NOTIFICATION 3 MINUTES BEFORE
// THE EVENT STARTS ... AND IT NEVER ACTUALLY PLAYED OUT OR FINISHED" and
// "ALL WORLD HUB GAMES AND GUARANTEES LIKE THIS SHOULD COME FROM THE MINT FOR
// DIAMONDS ... DON'T LET LACK OF DIAMONDS BE AN ISSUE AGAIN".
//
// Evidence for the play-through bug (2026-11-28 event): the only human entrant
// kept the page open from 7:45 PM; at 8:00:09 PM the page auto-called the
// 'view' action for a seat that had never opened, got no_session, showed a
// dead-end retry, never called 'open', and the seat was recorded as a no-show.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
    msUntilRoundOpens,
    shouldAutoOpenRound,
} from '../src/components/trivia/tournaments/tournamentModel.mjs';
import { eventToTypeKey } from '../src/lib/push/push-prefs.js';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

const playing = { matchupId: 'm1', phase: 'playing', seat: { state: 'waiting' } };

test('a live round with no session opens automatically when the page is visible', () => {
    assert.equal(shouldAutoOpenRound({ current: playing, session: null, pending: '', pageVisible: true }), true);
    assert.equal(shouldAutoOpenRound({ current: { ...playing, seat: { state: 'playing' } }, session: null, pending: '' }), true,
        'a seat that opened on another device resumes through the same idempotent open');
});

test('auto-open never fires for a hidden tab, a busy page, a loaded session or a finished seat', () => {
    assert.equal(shouldAutoOpenRound({ current: playing, session: null, pending: '', pageVisible: false }), false);
    assert.equal(shouldAutoOpenRound({ current: playing, session: null, pending: 'answer' }), false);
    assert.equal(shouldAutoOpenRound({ current: playing, session: { status: 'open' }, pending: '' }), false);
    for (const state of ['finished', 'no_show', 'bye']) {
        assert.equal(shouldAutoOpenRound({ current: { ...playing, seat: { state } }, session: null, pending: '' }), false, state);
    }
    for (const phase of ['countdown', 'waiting_for_round', 'waiting_for_opponent', 'deciding']) {
        assert.equal(shouldAutoOpenRound({ current: { ...playing, phase }, session: null, pending: '' }), false, phase);
    }
    assert.equal(shouldAutoOpenRound({ current: null }), false);
});

test('the countdown wakes at the server opening time, never later and never parked forever', () => {
    const now = Date.parse('2026-11-30T02:05:05Z');
    assert.equal(msUntilRoundOpens('2026-11-30T02:06:05Z', now), 60_400);
    assert.equal(msUntilRoundOpens('2026-11-30T02:04:00Z', now), 0);
    assert.equal(msUntilRoundOpens('2026-12-30T02:04:00Z', now), 120_000);
    assert.equal(msUntilRoundOpens(null, now), null);
    assert.equal(msUntilRoundOpens('not a time', now), null);
});

test('the tournament page auto-opens with the server open action, not view', () => {
    const page = read('pages/hub/trivia/tournaments.js');
    assert.match(page, /shouldAutoOpenRound\(\{ current, session, pending, pageVisible \}\)/);
    assert.match(page, /openOrResume\('open', \{ auto: true \}\)/);
    assert.doesNotMatch(page, /void openOrResume\('view'\)/, 'auto resume must never call view for an unopened seat');
    assert.doesNotMatch(page, /Retry From Server/, 'the dead-end retry is gone');
    assert.match(page, /error\?\.code !== 'no_session'/, 'a view that finds no session falls through to open');
    assert.match(page, /msUntilRoundOpens\(countdownOpensAt, nowMs\)/);
    assert.match(page, /visibilitychange/);
});

test('My Run shows one clear play button and plain-English round status', () => {
    const sections = read('src/components/trivia/tournaments/TournamentSections.jsx');
    assert.doesNotMatch(sections, /Resume Open Round/);
    assert.match(sections, /Play Round \$\{exactDiamonds\(current\.roundNumber\)\} Now/);
    assert.match(sections, /Your Questions Open Automatically/);
});

test('round-live pushes honor the Tournament Starting preference', () => {
    assert.equal(eventToTypeKey('trivia_round_open'), 'tournament_starting');
    assert.equal(eventToTypeKey('trivia_nightly_reminder'), 'tournament_starting');
});

test('deleted accounts never appear on the public 1v1 leaderboard', () => {
    const route = read('pages/api/trivia/pvp/ratings.js');
    assert.match(route, /select\('id, display_name, username, is_horse, status'\)/);
    assert.match(route, /=== 'deleted'\) return false;/);
    assert.match(route, /if \(!profile\) return false;/);
});
